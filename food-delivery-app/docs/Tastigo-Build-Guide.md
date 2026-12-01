# Tastigo — Build Guide & Architecture

**A food-delivery demo built entirely on Catalyst by Zoho, with Claude and the Catalyst connector**

| Item | Value |
|---|---|
| Live website | https://tastigo-web-zxobughw.onslate.com |
| API base URL | https://mcptest-873386669.development.catalystserverless.com/server/api |
| Catalyst org | Demo User — `873386669` (US data centre) |
| Catalyst project | MCPTest — `27245000000285006`, Development environment |
| Local folder | `~/Documents/GitHub/siva-edits/siva-edits/food-delivery-app` |
| Built on | 30 Nov 2026 |

---

## Contents

1. What was built
2. Architecture at a glance
3. Step 0 — Connecting Claude to Catalyst (the Zoho MCP server)
4. The build, step by step
5. Catalyst resources created
6. Data model (Data Store)
7. Backend — the `api` function
8. API reference
9. Frontend — the Slate app
10. End-to-end flows
11. External services and packages
12. Deploying and operating
13. Problems found and how they were solved
14. What was tested
15. Differences from the spec
16. Extending the app

---

## 1. What was built

Tastigo is a food-delivery web app, similar to Swiggy, built from a written spec (`SPEC.md`). Users can:

- Set a delivery location by search, GPS or a pin on the map
- Browse nearby restaurants as a list or on a map, with filters and sorting
- Open a menu and add items to a cart (one restaurant at a time)
- Check out with a coupon, a tip and a simulated payment
- Watch a simulated delivery partner ride to them on a live map
- Cancel within 40 seconds, review after delivery, save addresses and favourites

All of it runs on four Catalyst services:

| Catalyst service | What it does in Tastigo |
|---|---|
| **Slate** | Hosts the React website |
| **Functions** (Advanced I/O, Node 20) | One REST API function called `api` |
| **Data Store** | 11 relational tables, queried with ZCQL |
| **Authentication** | Embedded sign-in, sign-up and forgot-password |

Maps, address search and routing come from free **OpenStreetMap** services, not Catalyst. Payment and delivery are simulated.

---

## 2. Architecture at a glance

```
                ┌──────────────────────────────┐
  Browser  ───► │  Slate: React website        │  tastigo-web-zxobughw.onslate.com
                │  (Leaflet map, Catalyst SDK) │
                └──────┬───────────────┬───────┘
                       │ HTTPS + token │ sign-in / sign-up
                       ▼               ▼
        ┌──────────────────────┐   ┌──────────────────────┐
        │ Function: api        │   │ Catalyst             │
        │ Advanced I/O, Node 20│──►│ Authentication       │
        └──────┬───────┬───────┘   └──────────────────────┘
               │ ZCQL  │ HTTP
               ▼       ▼
   ┌────────────────┐ ┌───────────────────────────────────┐
   │ Data Store     │ │ OpenStreetMap: Nominatim (search),│
   │ 11 tables      │ │ OSRM (routes), Overpass (places)  │
   └────────────────┘ └───────────────────────────────────┘
```

Key ideas:

- **The server is the source of truth.** The browser sends only IDs and quantities. Every price, fee, coupon and total is recalculated by the function.
- **Identity comes from Catalyst.** The function asks Catalyst who the user is. It never trusts a user ID sent by the browser.
- **Order progress is calculated, not scheduled.** Status and rider position are worked out from the time since the order was placed. No background jobs.
- **Every external service has a fallback.** If OSRM, Nominatim or Overpass fail, the app keeps working.

---

## 3. Step 0 — Connecting Claude to Catalyst (the Zoho MCP server)

Before any building, Claude needed access to the Catalyst account. This works through **MCP (Model Context Protocol)**: Zoho runs an **MCP server** that exposes Catalyst's management actions as "tools", and Claude connects to it as an **MCP client** through a **connector**.

```
Claude (MCP client)  ──connector──►  Zoho MCP server  ──►  Catalyst account
   claude.ai / Desktop               (catalyst.zohomcp.com    (projects, tables,
                                      or your own server)      auth, functions…)
```

This section covers the full setup: what was done before this chat (by Zoho, your Claude admin and you), and what happened in the chat.

### 3.1 Two kinds of Catalyst MCP server

Zoho offers two ways to give an AI client access to Catalyst:

| | **Catalyst Dynamic MCP Server** | **Catalyst Custom MCP Server** |
|---|---|---|
| Who sets it up | Zoho (ready-made) | You, in the Zoho MCP console (mcp.zoho.com) |
| URL | One shared URL: `https://catalyst.zohomcp.com/mcp/message` | Your own: `https://<server-name>-<id>.zohomcp.com/mcp/<API-KEY>/message` |
| Tools | All 100+ Catalyst tools. Claude discovers only the ones it needs for each task. | Only the tools you pick |
| Tool setup in the console | None | Required |
| Sign-in | Zoho OAuth when you connect | The API key is part of the URL, plus Zoho OAuth |
| Best for | General Catalyst work, like this build | Locking an AI client down to a small, known set of actions |

**Which one this build used:** the **Catalyst by Zoho** connector from Claude's connector directory. It uses the Dynamic approach: its five meta-tools (`listProducts → getFeatures → listTools → getSchema → executeTool`) load the right Catalyst tool on demand from 24 groups and 192 tools.

Your organisation's other Zoho connectors (Zoho Mail MCP, Books, Workdrive, Desk) are **custom connectors**. Each points at a Custom MCP server URL that someone created in the Zoho MCP console.

### 3.2 Path A — Catalyst by Zoho from Claude's connector directory (used here)

This is the quickest route. Catalyst by Zoho is a listed connector in Claude's directory ("Build, deploy and host apps").

**Admin (Team or Enterprise Owner):**

1. Open **Organization settings → Connectors** in Claude.
2. Find **Catalyst by Zoho** in the directory and add it for the organisation.

Adding it only makes the connector *available*. It doesn't give anyone access to Catalyst.

**Each user:**

1. Open **Customize → Connectors** (or click **Connect** on a connector card in a chat).
2. Find **Catalyst by Zoho** and click **Connect**.
3. Sign in with the Zoho account that owns the Catalyst projects, then approve the permissions (OAuth).
4. The connector shows as connected. Its tools are now available in chats.

On individual Pro or Max plans there's no admin step. The user adds the connector from the directory themselves.

### 3.3 Path B — Your own Zoho MCP server with Catalyst tools (custom connector)

Use this to pick exactly which Catalyst tools an AI client can use, or to combine Catalyst with other Zoho apps on one server.

**Step 1 — Create the server in the Zoho MCP console**

1. Go to **mcp.zoho.com** (use the console for your Zoho data centre) and sign in with your Zoho account.
2. Click **Create MCP Server**.
3. Give it a name (for example `tastigo-catalyst`) and click **Create**.

Zoho also offers **pre-configured servers**: ready-made templates with predefined tools for common jobs.

**Step 2 — Add Catalyst tools**

1. In the server's **Tools** section, click **Add Tools**.
2. Search for **Catalyst by Zoho**.
3. Select the tools you need. For a build like this: Projects, Datastore (create table, create column, rows), ZCQL, Authentication, CORS domains, Slate (read), Functions (read, env vars).
4. Click **Add Now**.
5. To add tools from another Zoho app (CRM, Mail…) to the same server, click **Add More Tools** and repeat.

Add only the tools the server needs. Fewer tools means less for the AI to choose from and less that can go wrong.

**Step 3 — Set authorisation (optional)**

In the server's **Connection** section, you can choose how clients authorise.

**Step 4 — Copy the server URL**

1. Click **Connect** in the console's side panel.
2. Copy the **MCP Server URL**.

⚠️ **Treat this URL like a password.** It contains an API key. Don't put it in public repositories, shared documents or screenshots.

### 3.4 Adding a custom connector to Claude

**On a Team or Enterprise plan, an Owner adds it for the organisation:**

1. Go to **Organization settings → Connectors**.
2. Click **Add**, then **Custom** (choose **Web** if asked for the type).
3. Enter a name (for example "Catalyst — Tastigo") and paste the MCP Server URL exactly as Zoho gives it, including the `/message` path.
4. Review the authentication settings Claude detects. Keep options marked *Detected* unless Zoho's docs say otherwise. **Advanced settings** lets you add an OAuth Client ID and Secret if your server needs them.
5. Click **Add**.

Only Owners (and Primary Owners) can add custom connectors on Team plans. On Enterprise, people whose custom role includes managing the organisation's libraries can too. Other members ask an Owner.

**Then each member connects with their own Zoho account:**

1. Go to **Customize → Connectors**.
2. Find the connector with the **Custom** label.
3. Click **Connect**, then **Allow** on Zoho's sign-in screen.
4. Each person only gets access to what their own Zoho account can reach.

**On individual Pro or Max plans:** Customize → Connectors → **+** → **Add custom connector** → name + URL → **Add** → **Connect**. Free plans are limited to one custom connector.

**Notes:**

- Claude connects to the MCP server **from Anthropic's cloud**, not from your computer. The server must be reachable on the internet (Zoho's is).
- Custom connectors aren't reviewed by Anthropic. Only add servers you trust.
- If tools change on the Zoho side, use the connector's **… → Refresh tools list**.
- To remove one: Owners use Organization settings → Connectors; individuals use Customize → Connectors.

### 3.5 What your organisation had before this chat

When the chat started, Claude listed the organisation's connectors:

| Connector | Type | Added by admin | Connected for you (before) |
|---|---|---|---|
| Catalyst by Zoho | Directory (Dynamic Catalyst MCP) | Yes | No |
| Zoho Mail MCP | Custom (Zoho MCP server URL) | Yes | No |
| Zoho Books MCP | Custom | Yes | No |
| Zoho Workdrive MCP | Custom | Yes | No |
| Zoho-Desk-MCP | Custom | Yes | No |

The admin steps (§3.2 and §3.4) were already done. Only the user step was missing for each.

### 3.6 What happened in this chat

1. Claude showed a **Connect** card for Catalyst by Zoho.
2. You clicked **Connect** and signed in with your Zoho account (`user2@demo5.dreamtusk.com`).
3. Claude re-checked: status `connected`, tools available in the chat.
4. Claude ran two read-only tools to prove it worked:
   - `CatalystbyZoho_List_All_Organizations` → org "Demo User", ID `873386669`
   - `CatalystbyZoho_List_All_Projects` → Polls, Project-Rainfall, and later **MCPTest**

### 3.7 How the connector's tools work

The Dynamic server exposes five "meta-tools". Every Catalyst action goes through the same five-step discovery:

| Step | Tool | Purpose |
|---|---|---|
| 1 | `ZohoMCP_listProducts` | Find the service name → `CatalystbyZoho` |
| 2 | `ZohoMCP_getFeatures` | List feature groups → 24 groups, 192 tools |
| 3 | `ZohoMCP_listTools` | List tools in chosen groups (e.g. Datastore, Authentication) |
| 4 | `ZohoMCP_getSchema` | Get the exact input format of the tools to be used |
| 5 | `ZohoMCP_executeTool` | Run the tool |

The 24 feature groups include Authentication, Slate, API Gateway, Stratus, QuickML, Datastore, Cache, JobScheduling, Mail, Functions, Projects, ZCQL, AppSail and Logs.

Every call carries the org (`Catalyst-org: 873386669`), the environment (`Development`) and usually the project ID.

### 3.8 What the connector can and cannot do

| Can do (used in this build) | Cannot do |
|---|---|
| Create tables and columns | Create a project (done in the console) |
| Add Authorized Domains (CORS, iframe) | Upload or deploy function code |
| Enable authentication, public sign-up | Deploy a Slate app |
| Read Slate apps and deployments | Call a function with custom paths or headers |
| Run ZCQL queries, read and write rows | |
| Set function environment variables | |

Because of the right-hand column, code deployments were done with the **Catalyst CLI** on your Mac.

### 3.9 Catalyst plugin skills

Zoho also publishes a **Catalyst AI plugin**: the Dynamic MCP server plus a set of **skills** (instruction packs with Catalyst know-how). This session had those skills (`catalyst-slate`, `catalyst-functions`, `catalyst-basics`, `catalyst-datastore` and others). They were used to confirm:

- the `catalyst-config.json` format for an Advanced I/O function
- that Slate needs an absolute source path in `catalyst.json`
- that functions are public by default (Security Rules `authentication: optional`)
- the `catalyst init --org … -p … -ni` command

In **Claude Code** (the terminal tool), the same plugin is installed with:

```
/plugin marketplace add catalystbyzoho/claude-plugin
/plugin install catalyst-by-zoho@catalyst-by-zoho
```

### 3.10 Using the same Zoho MCP server in other tools

The same server URL works in any MCP client. Only the config format changes.

**Antigravity** — `mcp_config.json` (what you were already using):

```json
{
  "mcpServers": {
    "ZohoMCP": {
      "serverUrl": "https://catalyst.zohomcp.com/mcp/message"
    }
  }
}
```

**VS Code** (GitHub Copilot in **Agent** mode) — `.vscode/mcp.json`, or run **MCP: Add Server** → HTTP. The Zoho console's Connect page also has an **Add to VS Code** button.

```json
{
  "servers": {
    "ZohoMCP": {
      "type": "http",
      "url": "https://catalyst.zohomcp.com/mcp/message"
    }
  }
}
```

Differences from Antigravity: `mcpServers` → `servers`, `serverUrl` → `url`, and add `"type": "http"`. For a Custom server, use your own URL from §3.3 instead.

**Other clients** (Cursor, Windsurf, ChatGPT…) — the console's **Connect** page shows the setup for each, including a JSON snippet for any other MCP client.

**Keeping keys safe:** if the URL contains an API key, add `.vscode/mcp.json` (and `mcp_config.json` if it's in a project folder) to `.gitignore`.

---

## 4. The build, step by step

| # | Step | Who / tool | Result |
|---|---|---|---|
| 1 | User created project **MCPTest** in the Catalyst console | User | Project `27245000000285006` |
| 2 | Checked project was empty (tables, functions, Slate, domains, auth) | Connector | All empty — safe to build |
| 3 | Checked network access | Claude | Neither Claude's workspace nor the Mac sandbox could reach Zoho → CLI deploys must run on the user's Mac |
| 4 | Created 11 tables (GLOBAL scope) | Connector `Create_Table` | Table IDs in §5 |
| 5 | Created all columns, one batched call per table | Connector `Create_Column` | Types, defaults, unique keys, search indexes |
| 6 | Added `localhost:5174` to Authorized Domains | Connector `Create_CORS_Domain` | CORS and iframe on |
| 7 | Enabled **embedded** authentication | Connector `Enable_Authentication` | `embedded_auth: true` |
| 8 | Enabled **public sign-up** | Connector `Update_Authentication_Configuration` | `public_signup: true` |
| 9 | Built backend and frontend **in parallel** | Two helper agents in separate folders | Backend: 28 tests pass. Frontend: zero TypeScript errors |
| 10 | Linked the local folder to MCPTest | User ran `catalyst init` | `.catalystrc` created (needed `catalyst.json` to exist first) |
| 11 | Copied the code into the user's folder and re-ran tests | Claude via the device bridge | 28/28 pass on the Mac copy |
| 12 | Deployed the API | User: `catalyst deploy --only functions:api -ni` | Function URL live |
| 13 | Checked `/api/health` | Claude | `{"service":"tastigo-api",…}` |
| 14 | Loaded sample data | User: `curl -X POST …/admin/seed` with `X-Seed-Token` | 20 restaurants, 55 categories, 204 items, 4 coupons |
| 15 | Deployed the website | User: `catalyst deploy --only slate -ni` | `tastigo-web-zxobughw.onslate.com` |
| 16 | Read the Slate domain and added it to Authorized Domains | Connector `Get_Deployment`, `Create_CORS_Domain` | CORS and iframe on |
| 17 | Tested API endpoints after seeding | Claude | Restaurants, menu, search, cuisines, geo all correct; emoji decoded |
| 18 | Cleared `SEED_TOKEN` and redeployed the API | Claude edited config; user deployed | Seed returns `SEED_DISABLED` |
| 19 | Found deep links returning Slate's 404 | Browser test | Slate ignored `_redirects` and `slate-config.toml` redirects |
| 20 | Added `404.html`, route folders and `?id=` links; redeployed twice | Claude + user | All deep links work |
| 21 | Final browser pass, desktop and phone | Claude in the built-in browser | All checklist items pass (§14) |

---

## 5. Catalyst resources created

### 5.1 Project and environment

| Item | Value |
|---|---|
| Org | `873386669` |
| Project | MCPTest, `27245000000285006` |
| Environment | Development (`env_id 27245000000285023`) |
| Project domain | `mcptest-873386669.development.catalystserverless.com` |

### 5.2 Data Store tables

| Table | Table ID |
|---|---|
| users | 27245000000286001 |
| restaurants | 27245000000287001 |
| menu_categories | 27245000000288001 |
| menu_items | 27245000000289001 |
| addresses | 27245000000289360 |
| cart_items | 27245000000288360 |
| coupons | 27245000000290001 |
| orders | 27245000000291001 |
| order_items | 27245000000287360 |
| reviews | 27245000000285030 |
| favourites | 27245000000292001 |

### 5.3 Function

| Item | Value |
|---|---|
| Name | `api` |
| Type | Advanced I/O |
| Stack | Node 20 |
| URL | `…/server/api/` |
| Env vars | `ADMIN_EMAILS` (empty), `SEED_TOKEN` (now empty), `MAX_DELIVERY_KM=12`, `FREE_DELIVERY_ABOVE_PAISE=49900`, `PLATFORM_FEE_PAISE=600` |

### 5.4 Slate app

| Item | Value |
|---|---|
| App | `tastigo-web` (ID `4841000000005001`) |
| Deployment | `default` (ID `4841000000005003`) |
| Framework | static (built locally, `web/dist` uploaded) |
| Domain | `https://tastigo-web-zxobughw.onslate.com` |

### 5.5 Authentication and domains

| Setting | Value |
|---|---|
| Embedded auth | On |
| Public sign-up | On |
| Hosted / third-party auth | Off |
| Authorized Domains | `localhost:5174`, `tastigo-web-zxobughw.onslate.com` — both with CORS and iframe |

---

## 6. Data model (Data Store)

Rules applied to every table:

- **IDs** are Catalyst `ROWID`s. Foreign keys (`*_id`) are `bigint` and are kept as **strings** in code, because JavaScript numbers lose precision above 2⁵³.
- **Money** is stored as whole **paise** (₹289 → `28900`), never decimals.
- **Flags** are `int` columns holding 0 or 1. Data Store returns them as strings, so they're read with a `flag()` helper.
- **Emoji** are stored as code points (`u:1f35b`) because the Data Store turns emoji into `?`.

| Table | Main columns |
|---|---|
| **users** | catalyst_user_id (unique), name, email, phone, role (`customer` / `admin`) |
| **restaurants** | name, slug (unique), cuisines (`,A,B,C,`), emoji, color, rating, rating_count, delivery_min, cost_for_two, lat, lng, area, address, is_veg, is_open (default 1), offer_text, promoted |
| **menu_categories** | restaurant_id (indexed), name, sort |
| **menu_items** | restaurant_id (indexed), category_id, name, description, emoji, price, is_veg, bestseller, in_stock (default 1), sort |
| **addresses** | user_id (indexed), label, line1, landmark, lat, lng, is_default |
| **cart_items** | user_id (indexed), restaurant_id, item_id, qty |
| **coupons** | code (unique), description, kind (`percent` / `flat`), value, min_order, max_discount, active (default 1) |
| **orders** | user_id (indexed), restaurant_id, order_no, idem_key, status, items_total, delivery_fee, taxes, discount, tip, total, coupon_code, payment_method, payment_status, address_text, dest_lat, dest_lng, instructions, placed_at, prep_sec, travel_sec, distance_m, rider_name, rider_phone, route_json (text), delivered_at, cancelled_at |
| **order_items** | order_id (indexed), item_id, name, price, qty, is_veg — a snapshot taken at order time |
| **reviews** | order_id, restaurant_id, user_id (all indexed), user_name, rating (1–5), comment |
| **favourites** | user_id (indexed), restaurant_id |

Note: the Data Store capped `double` columns at **4 decimal places** (about 11 m), so coordinates are stored at that precision.

---

## 7. Backend — the `api` function

### 7.1 Folder layout

```
functions/api/
  index.js                Advanced I/O entry point
  catalyst-config.json    name, stack node20, type advancedio, env vars
  package.json            only dependency: zcatalyst-sdk-node 2.5.1
  lib/
    router.js     regex router with :params, 404/405, rate limiter
    http.js       body reader, response envelope, ApiError, CORS rule
    auth.js       resolveUser, requireUser, requireAdmin
    db.js         ZCQL helpers, batching, escaping, ID validation
    validate.js   str / intField / oneOf checks, emoji stripping
    serialize.js  emoji encode/decode, cuisines, row → JSON
    pricing.js    delivery fee, coupons, taxes, totals
    orderflow.js  simulated order timeline and rider position
    geo.js        haversine, bearing, along, Nominatim, OSRM
    places.js     auto-populate restaurants for new areas
  routes/
    restaurants.js  cart.js  account.js  geo.js  orders.js  admin.js
  seed/catalog.js   12 menu templates, 12 areas, 20 restaurants, 4 coupons
  test/             logic.test.js (22 tests), router.test.js (6 tests)
```

About 3,300 lines of JavaScript, CommonJS, no build step.

### 7.2 Request lifecycle

Every request goes through `index.js`:

1. **OPTIONS** → reply `204` immediately.
2. **Normalise the path.** Catalyst may pass `/restaurants` or `/server/api/restaurants`. Both become `/api/restaurants`.
3. **Match a route** in the router. No path match → `404 NOT_FOUND`. Path matches but method doesn't → `405 METHOD_NOT_ALLOWED`.
4. **Rate limit** per IP if the route has a `rate` setting → `429 RATE_LIMITED` when exceeded.
5. **Read the body** (max 6 MB). Invalid JSON → `400 INVALID_JSON`.
6. **Build `ctx`** = `{ req, res, params, query, body, app, db, origin }`. `app` (Catalyst SDK, admin scope) and `db` are created only when first used, so health checks need no Catalyst headers.
7. **Run the handler**, then send `{ success: true, data, meta? }`.
8. **On error**, send `{ success: false, error: { code, message, details } }`. Unknown errors are logged briefly and returned as a generic `500 INTERNAL`.

**CORS rule:** the function never sets CORS headers when deployed, because Catalyst's gateway adds them for Authorized Domains and duplicates break browsers. It only adds them when `LOCAL_CORS=1` and the origin is localhost.

### 7.3 Authentication (`lib/auth.js`)

```
Browser ──Authorization: <token>──► Catalyst gateway ──► function
                                                          │
                       catalyst.initialize(req)  (user scope)
                       .userManagement().getCurrentUser()
                                                          │
                          throws? → signed out            ▼
                          ok → find/create row in users (cached 60 s)
```

- The function **never reads the Authorization header itself**. The SDK does.
- A Tastigo `users` row is created on first sign-in, keyed by `catalyst_user_id`.
- A user is **admin** if their role is `admin`, their Catalyst role name contains "administrator", or their email is in `ADMIN_EMAILS`.
- `requireUser` → `401 UNAUTHENTICATED`. `requireAdmin` → `403 FORBIDDEN`.
- All Data Store work uses **admin scope**. The function enforces ownership itself, for example by checking that an order's `user_id` matches the caller.

### 7.4 Database helper (`lib/db.js`)

Wraps ZCQL and the Data Store SDK and hides its quirks:

| Helper | What it handles |
|---|---|
| `select(table, sql)` | Unwraps ZCQL's `{ table: {…} }` row wrapping |
| `one()`, `count()` | Single row; `COUNT(ROWID)` read from the first value of the first row |
| `selectAll()` | Pages past ZCQL's **300-row limit** with `LIMIT offset, count` |
| `byIds()` | Fetches by ID list in chunks of 100 |
| `insert/insertMany/update/updateMany/remove` | Batches of **200 rows** (the SDK limit) |
| `q(v)` | Escapes strings by doubling single quotes |
| ID check | Every ID must match `/^\d{1,20}$/` before use |
| LIKE | Uses `*` as the wildcard, e.g. `name LIKE '*biryani*'` |

### 7.5 Validation and serialisation

- `validate.js`: required / min / max / pattern checks, and strips emoji from user input (the Data Store can't store them).
- `serialize.js`: converts emoji to and from `u:` code points (🍛 ↔ `u:1f35b`, 🌶️ ↔ `u:1f336-fe0f`), turns `,A,B,C,` into `["A","B","C"]`, converts string numbers and flags back to real types.

### 7.6 Pricing (`lib/pricing.js`)

| Charge | Rule |
|---|---|
| Delivery fee | Free if items ≥ ₹499. Otherwise ₹25 + ₹8 for each km beyond the first 2 km (rounded up). |
| Platform fee | ₹6 |
| Coupon | Must be active and meet `min_order`. Percent: `floor(items × value%)`, capped at `max_discount`. Flat: `value`. Never more than the item total. |
| Taxes | `round((items − discount) × 5% + (delivery + platform) × 18%)` |
| Tip | Clamped to ₹0–₹1,000 |
| **Total** | items + delivery + platform + taxes − discount + tip |

**Worked example (checked live):** Ghee Roast Dosa ₹129 + South Indian Meals ₹189 + Filter Coffee ₹49, 3.4 km away, WELCOME50, ₹30 tip.

| Line | Calculation | Amount |
|---|---|---|
| Items | 129 + 189 + 49 | ₹367.00 |
| Delivery | 25 + ⌈3.4 − 2⌉ × 8 = 25 + 16 | ₹41.00 |
| Platform | | ₹6.00 |
| Coupon | 50% of 367 = 183.5 → capped at 100 | −₹100.00 |
| Taxes | (367 − 100) × 5% + (41 + 6) × 18% = 13.35 + 8.46 | ₹21.81 |
| Tip | | ₹30.00 |
| **To pay** | | **₹365.81** |

### 7.7 Order simulation (`lib/orderflow.js`)

The order's state is a **pure function of time since `placed_at`**:

```
0 s ──── 8 s ──────── 40 s ─────────── prep_sec ─────── prep_sec + travel_sec
placed   confirmed    preparing         out_for_delivery  delivered
└─ free cancellation ─┘
```

- `prep_sec = 40 + 60 + min(40, delivery_min / 2)`
- `travel_sec = distance_m / 11`, clamped to 60–240 s
- `cancelled` comes from the stored status.

`liveState(order, now)` returns the status, label, elapsed and remaining seconds, ETA, `can_cancel`, the cancel window, five steps (each with done / current / time), the rider and the route.

**Rider position:**

| Stage | Rider |
|---|---|
| placed / confirmed | Waiting about 700 m from the restaurant (+0.0045°, −0.0045°) |
| preparing | Moving in a straight line to the restaurant |
| out_for_delivery | On the road route at `along(route, fraction of travel time)` |
| delivered | At the customer's address |

The rider's name is picked deterministically from a list of eight (e.g. "Ravi T"), with a fake +91 9xxxxxxxxx number.

**Lazy persistence:** nothing updates the order in the background. When `GET /orders/:id` sees that the calculated status differs from the stored one, it saves the new status (and `delivered_at`).

### 7.8 Geo (`lib/geo.js`)

| Function | Purpose |
|---|---|
| `haversine()` | Distance in km between two points |
| `bearing()` | Compass direction, for the rider's heading |
| `inIndia()` | Box check: lat 6–37.5, lng 67–98 |
| Nominatim search | `countrycodes=in`, ±0.4° box around the user, limit 6, custom User-Agent, cached 10 min |
| Nominatim reverse | Builds a short label from road, suburb and city, cached 1 h. Falls back to "Dropped pin". |
| OSRM route | `router.project-osrm.org/route/v1/driving/…?overview=full&geometries=geojson`, 4.5 s timeout, downsampled to 70 points. Falls back to a straight line with distance = haversine × 1.3. |
| `encodeRoute()` / `decodeRoute()` | `lat,lng;lat,lng;…` text for `route_json` |
| `along(points, frac)` | Point and heading at a fraction of the route's length |

### 7.9 Auto-populating new areas (`lib/places.js`)

When someone searches a location outside the seeded area and fewer than 6 restaurants are within 4 km:

1. A **5-minute lock** per 0.01° cell stops this running twice.
2. Search **Nominatim** for "restaurant" and "cafe" (±0.03°, 1.1 s apart). If fewer than 8 results, also query **Overpass** within 2,500 m. Keep at most 18.
3. Match each place to one of 12 **menu templates** by keywords (biryani, pizza, dosa…).
4. Derive rating (3.6–4.7), prep time, cost, offer and veg-only status from an **FNV hash of the slug**, so the same shop always gets the same values.
5. If still fewer than 6, add **generated shops** ("Dosa Corner", "Burger Lab"…) 0.4–2.2 km away.
6. Insert restaurants, categories and items. Prices vary ±10% per shop.

**Added safeguard:** if 6 or more *seeded* restaurants are within 12 km, discovery is skipped, so the Chennai demo never fills up with extra shops.

### 7.10 Caching and rate limits

| What | Cache |
|---|---|
| Signed-in user row | 60 s |
| Restaurant list per 0.01° cell | 30 s (cleared after a review) |
| Nominatim search / reverse | 10 min / 1 h |

All caches live in the function's memory, so they're best-effort and reset when Catalyst starts a new instance.

Rate limits per IP per minute include: order placement 10, reviews 10, seed 5, geo 40, cart quote 120.

### 7.11 Seed data (`seed/catalog.js`)

- 12 menu templates: biryani, southindian, northindian, pizza, burger, chinese, desserts, sweets, healthy, rolls, seafood, cafe
- 12 Chennai areas (T. Nagar, Adyar, Anna Nagar…)
- 20 restaurants, each with a location jittered ±0.006° by an FNV hash of its name
- 4 coupons: WELCOME50, FLAT75, PARTY20, TREAT30
- 14 generated-shop names for top-ups

`POST /api/admin/seed` loads it once (timing-safe check of `X-Seed-Token`; `409` if already seeded; `403 SEED_DISABLED` when the token is empty).

### 7.12 Tests

`npm test` runs `node --test test/*.test.js` — **28 tests**:

- Bill maths, coupons, free-delivery threshold
- Order timeline transitions, cancel window, rider position
- Haversine and `along()`
- Router: OPTIONS, health, 404, 405 (with fake requests, no Catalyst needed)

---

## 8. API reference

Base: `https://mcptest-873386669.development.catalystserverless.com/server/api`

| Method & path | Auth | What it does |
|---|---|---|
| GET `/api`, `/api/health` | – | `{service:'tastigo-api', time}` |
| GET `/api/restaurants?lat&lng&cuisine&veg&rating&fast&offers&maxcost&q&sort` | optional | Nearby, deliverable restaurants with distance, ETA, `favourite`. Sorts: relevance, rating, time, cost_low, cost_high. |
| GET `/api/restaurants/:id?lat&lng` | optional | Restaurant + menu by category + 10 latest reviews |
| GET `/api/cuisines?lat&lng` | – | Cuisine counts near you |
| GET `/api/search?q&lat&lng` | – | Top 20 restaurants + top 30 dishes (q ≥ 2 chars) |
| POST `/api/cart/quote` | – | Re-prices a cart: lines, bill, coupons with hints, problems |
| GET / PUT `/api/cart` | user | Server copy of the cart |
| GET / PATCH `/api/me` | GET optional | Current user; update name and phone |
| GET / POST `/api/addresses` | user | List / add (max 10; first becomes default) |
| PATCH / DELETE `/api/addresses/:id` | user | Edit / delete (promotes a new default) |
| GET `/api/favourites` | user | Favourite restaurants |
| POST `/api/favourites/:id/toggle` | user | Add or remove a favourite |
| GET `/api/geo/search?q&lat&lng` | – | Address search (Nominatim proxy) |
| GET `/api/geo/reverse?lat&lng` | – | Coordinates → place name |
| POST `/api/orders` | user | Place an order (idempotent via `X-Idempotency-Key`) |
| GET `/api/orders` | user | 50 most recent orders |
| GET `/api/orders/:id` | owner | Order with live state |
| POST `/api/orders/:id/cancel` | owner | Cancel while placed / confirmed |
| POST `/api/orders/:id/review` | owner | Rate 1–5 after delivery, once |
| POST `/api/admin/seed` | seed token | Load sample data once (now disabled) |
| PATCH `/api/admin/items/:id/stock` | admin | Toggle an item's stock |

**Response format**

```json
{ "success": true,  "data": { … }, "meta": { … } }
{ "success": false, "error": { "code": "NOT_SERVICEABLE", "message": "…", "details": null } }
```

**Main error codes:** `UNAUTHENTICATED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `METHOD_NOT_ALLOWED` 405 · `VALIDATION`, `INVALID_JSON`, `INVALID_COUPON` 400 · `RESTAURANT_CLOSED`, `NOT_SERVICEABLE`, `CART_PROBLEMS`, `CANCEL_WINDOW_CLOSED`, `ALREADY_REVIEWED`, `ALREADY_SEEDED`, `LIMIT_REACHED` 409 · `RATE_LIMITED` 429 · `INTERNAL` 500

---

## 9. Frontend — the Slate app

### 9.1 Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · react-router-dom v7 · lucide-react icons · Leaflet · Nunito font · Catalyst Web SDK 4.6.1

### 9.2 Folder layout

```
web/
  index.html            loads Nunito, the Catalyst Web SDK and /__catalyst/sdk/init.js
  .env.production       VITE_API_BASE = the function URL
  vite.config.ts        port 5174, base "/"
  scripts/postbuild.mjs writes Slate config, 404.html and route shells
  public/               client-package.json, _redirects, favicon.svg
  src/
    main.tsx, App.tsx, index.css
    lib/       api.ts  catalyst.ts  types.ts  format.ts  hooks.ts  links.ts
    state/     app.tsx
    components/ Header.tsx  LocationModal.tsx  MapView.tsx  AddressEditor.tsx  ui.tsx
    pages/     Home  Restaurant  Search  Checkout  Orders  OrderTrack
               Favourites  Account  Auth  (…Page.tsx)
```

About 5,500 lines of TypeScript. Each page is a separate chunk loaded on demand. Main bundle: 463 kB (144 kB gzipped).

### 9.3 API client (`lib/api.ts`)

- Base URL from `VITE_API_BASE` (or `/server/api` if unset).
- Adds `Authorization: <token>` (no "Bearer") from `catalyst.auth.generateAuthToken()`, but only after `isUserAuthenticated` succeeds. The token is cached for about 50 minutes.
- `credentials: 'omit'` for cross-domain calls (Slate → function), `'include'` for same-origin.
- Retries **GET** requests twice with growing delays on network errors and 5xx. **Never** retries POST / PUT / PATCH / DELETE.
- Throws a typed `ApiError`. Network failures show: "Network error — please check your connection and try again."

### 9.4 Catalyst wrapper (`lib/catalyst.ts`)

| Function | Wraps |
|---|---|
| `waitForSdk()` | Polls up to 6 s for the SDK to load |
| `currentCatalystUser()` | Session check |
| `authToken()` | `generateAuthToken()` with caching |
| `mountSignIn(id, redirect)` | Embedded sign-in iframe |
| `mountForgotPassword(id)` | Forgot-password widget |
| `mountChangePassword(id)` | Change-password widget |
| `signUp({first_name, last_name, email_id, platform_type:'web', redirect_url})` | Sign-up |
| `signOut()` | Sign-out |

### 9.5 Global state (`state/app.tsx`)

| State | Details |
|---|---|
| `user`, `authReady` | On load: check the Catalyst session, then `GET /me` |
| `loc {lat, lng, label}` | Saved in `localStorage` as `tg_loc` |
| `locOpen` | Location modal open / closed |
| `cart` | `{restaurantId, restaurantName, lines[]}`, saved as `tg_cart` |

Cart rules:

- **One restaurant at a time.** `addItem` returns `'conflict'` for an item from another restaurant, unless `replace` is true. The check reads the current cart from a **ref before** calling `setCart`.
- Quantity capped at 20; 0 removes the line.
- Signed-in users: the cart syncs to `PUT /cart` 800 ms after the last change. On sign-in with an empty local cart, it's restored from `GET /cart`.
- Sign-out clears the cart.

### 9.6 Routes

| Path | Page |
|---|---|
| `/` | Home: cuisines, filters, restaurant list or map |
| `/restaurant?id=…` (and `/restaurant/:id` in-app) | Menu |
| `/search?q=` | Restaurant and dish search |
| `/checkout` | Address, payment, coupons, tip, bill |
| `/orders` | Order history |
| `/track?id=…` (and `/orders/:id` in-app) | Live tracking |
| `/favourites`, `/account` | Favourites; profile, password, addresses |
| `/login`, `/signup`, `/forgot-password` | Auth pages |
| `/app`, `/app/*` | Redirect to `/` |
| anything else | "Page not found" |

Shareable links use `?id=` because Slate can't route unknown paths to the app (§13).

### 9.7 Components

| Component | What it does |
|---|---|
| **Header** | Sticky header: logo, location button, search box, Favourites, Orders, Sign in / user menu, Cart with count and total. Also the footer. |
| **LocationModal** | "Where should we deliver?" — search (450 ms debounce, ≥ 3 chars), "Use my current location", saved addresses, 240 px map with draggable pin. Opens automatically on first visit, but never on `/login`, `/signup` or `/forgot-password`. Becomes a bottom sheet on phones. |
| **MapView** | Leaflet wrapper: emoji pins in white circles, blue "you" dot, orange rider pin, route line. Markers are kept by ID and only moved with `setLatLng`. Refits only when asked. |
| **AddressEditor** | Add/edit address: search, map pin, flat, landmark, Home/Work/Other, default toggle |
| **ui** | Restaurant card, buttons, chips, skeletons, empty states, modals, veg dot, rating badge |

### 9.8 Design

- Colours: ink `#282c3f`, brand orange `#fc8019`, brand-dark `#e46c09`, veg `#0f8a65`, non-veg `#e43b4f`, success `#60b246`, danger `#d43b3b`, and more as `@theme` tokens in `index.css`.
- Classes: `.container-x`, `.btn-primary`, `.btn-green`, `.btn-outline`, `.input`, `.chip` / `.chip-on`, `.skeleton`, `.card`.
- Accessibility: aria labels on icon buttons, `aria-pressed` on chips, `role="dialog"` on modals, visible focus rings, a "Skip to content" link.
- Every page sets `document.title` to "X | Tastigo".

### 9.9 The post-build script

`npm run build` = `tsc -b && vite build && node scripts/postbuild.mjs`. The script writes:

1. `dist/.catalyst/slate-config.toml` — framework `static`, deployment `default`, SPA redirect rules (kept as the spec asked, though Slate ignored them)
2. `dist/404.html` — a copy of the app shell
3. `dist/<route>/index.html` for login, signup, forgot-password, search, checkout, orders, favourites, account, app, restaurant and track — so each of those paths loads the app

---

## 10. End-to-end flows

### 10.1 First visit and setting a location

1. The browser loads `index.html` from Slate, then the Catalyst SDK and the app.
2. No saved location → the location modal opens and can't be dismissed.
3. The user types "Adyar" → `GET /geo/search` → the function asks Nominatim (or returns a cached result).
4. The user picks a result and confirms → saved as `tg_loc`.
5. Home calls `GET /restaurants?lat&lng` and `GET /cuisines`.

### 10.2 Browsing restaurants

1. The function fetches restaurants in a ±0.16° box (cached 30 s), then runs the "new area" check (§7.9).
2. For each: distance, `eta_min = prep + ⌈km × 3.5⌉`, deliverable if ≤ 12 km.
3. Filters and sorting are applied on the server. The page shows cards or map pins.

### 10.3 Menu and cart

1. `GET /restaurants/:id` returns the menu by category, reviews and favourite status.
2. **ADD** → `addItem`. Same restaurant → the line is added and the floating "VIEW CART" bar updates.
3. Different restaurant → "Items already in cart" dialog (No / Yes, start afresh).
4. Signed in → the cart syncs to the server after 800 ms.

### 10.4 Checkout and the bill

1. The checkout page sends `POST /cart/quote` with `{restaurant_id, items:[{item_id, qty}], lat, lng, coupon, tip}`.
2. The function re-reads every item and price from the Data Store and reports problems (not found, out of stock).
3. It returns the bill, every coupon with "applicable" or a hint ("Add items worth ₹32 more to use FLAT75"), and whether the restaurant is open and deliverable.
4. Any change to items, address, coupon or tip triggers a new quote. The browser never adds up money itself.

### 10.5 Sign-up and log-in

```
/signup form ─► catalyst.auth.signUp() ─► Catalyst creates the user
                                          and emails a link
          user clicks link ─► Zoho-hosted "Create password" page
                              (shows the project name "MCPTest")
                    confirm ─► back to redirect_url (the Slate site)

/login ─► Catalyst sign-in iframe ─► session ─► app calls GET /me
                                               ─► function finds or creates a users row
```

The app never sees passwords. The "Create password", sign-in and forgot-password screens belong to Catalyst.

### 10.6 Placing an order

1. The browser sends `POST /orders` with an `X-Idempotency-Key` that stays the same for this checkout.
2. The function checks the user, payment method (cod, upi, card, wallet) and address (line1 ≥ 4 chars, inside India).
3. If this key was already used → returns the existing order (no duplicate).
4. Re-quotes the cart. Closed, not deliverable or problems → `409`. Bad coupon → `400`.
5. Fetches the OSRM route. Calculates `prep_sec` and `travel_sec`.
6. Creates order number `TG` + base-36 time + 4 hex characters (e.g. `TGMX2VLMSBE1B6`).
7. Payment status: `paid` for online methods, `pay_on_delivery` for cash.
8. Saves the order and an `order_items` snapshot, clears the server cart, returns `201`.
9. The browser clears its cart and opens the tracking page.

### 10.7 Live tracking

1. The page calls `GET /orders/:id` **every 3 seconds** while the order is live.
2. The function calculates the stage, countdown and rider position from the clock, and saves status changes.
3. The page ticks the countdown every second between calls.
4. The rider pin slides to each new position with a 2.8 s CSS transition, so it moves smoothly.
5. The map only re-zooms when the stage changes.

### 10.8 Cancel, review and reorder

- **Cancel** — only while placed or confirmed (first 40 s). Payment becomes `refunded` (online) or `cancelled` (cash). Enforced on the server.
- **Review** — only after delivery, once per order. Updates the restaurant's average rating and count, and clears the list cache.
- **Reorder** — refills the cart with the same items and opens checkout.

### 10.9 Addresses and favourites

- Up to 10 addresses. The first is the default, and only one can be default. Deleting the default promotes another. Coordinates must be inside India.
- Favourites toggle with `POST /favourites/:id/toggle`. Restaurant cards and pages show the heart state.

---

## 11. External services and packages

### 11.1 External services

| Service | Used for | Called from |
|---|---|---|
| OpenStreetMap tiles | Map images | Browser (Leaflet) |
| Nominatim | Address search and reverse lookup | Function (proxied) |
| OSRM | Driving routes | Function |
| Overpass | Finding real restaurants in new areas | Function |
| Zoho CDN | Catalyst Web SDK | Browser |
| Google Fonts | Nunito | Browser |

### 11.2 Packages

| Side | Package | Purpose |
|---|---|---|
| Backend | `zcatalyst-sdk-node` 2.5.1 | Data Store, ZCQL, user management — the **only** backend dependency |
| Frontend | `react`, `react-dom` 19 | UI |
| Frontend | `react-router-dom` 7 | Routing |
| Frontend | `leaflet` 1.9 | Maps — the only location package |
| Frontend | `lucide-react` | Icons |
| Dev | `vite`, `typescript`, `tailwindcss` 4, `@tailwindcss/vite`, `@vitejs/plugin-react`, type packages | Build tooling |

All location maths (distance, heading, position along a route, route encoding) is hand-written in `lib/geo.js` (~60 lines) instead of using a library like Turf.js.

---

## 12. Deploying and operating

### 12.1 First-time setup on a new machine

```bash
npm install -g zcatalyst-cli
catalyst login
cd food-delivery-app
catalyst init --org 873386669 -p 27245000000285006 -ni
```

`catalyst init -ni` only writes `.catalystrc` if `catalyst.json` already exists in the folder.

`catalyst.json`:

```json
{
  "functions": { "targets": ["api"], "ignore": [], "source": "functions" },
  "slate": [{ "name": "tastigo-web",
              "source": "/Users/sivakumark/Documents/GitHub/siva-edits/siva-edits/food-delivery-app/web/dist" }]
}
```

### 12.2 Changing the backend

```bash
cd functions/api
npm test                                   # all 28 must pass
cd ../..
catalyst deploy --only functions:api -ni
```

Environment variables come from `catalyst-config.json`. A deploy **overwrites** any set in the console, so change them in the file.

### 12.3 Changing the frontend

```bash
cd web
npm install          # first time only
npm run build        # also runs postbuild.mjs
cd ..
catalyst deploy --only slate -ni
```

Browsers that visited before may need a refresh to get the new version.

### 12.4 Re-seeding

1. Put a new random value in `SEED_TOKEN` in `catalyst-config.json` and deploy the function.
2. Empty the tables with ZCQL `DELETE FROM <table> WHERE ROWID > 0` ("Truncate table" in the console is slow).
3. `curl -X POST -H "X-Seed-Token: <token>" <API>/admin/seed`
4. Clear `SEED_TOKEN` and deploy again.

Always seed **before** calling `/restaurants`, `/cuisines` or `/search` on an empty database. Otherwise the new-area logic inserts real OpenStreetMap shops.

### 12.5 Using a custom domain

`tastigo-web` is the app name, `zxobughw` is a random suffix Slate adds, `onslate.com` is Slate's shared domain. To use your own domain: Catalyst console → Slate → tastigo-web → custom domain → add the DNS records Slate gives you. SSL is free. Then add the new domain to **Authorized Domains** with CORS and iframe on, or API calls and sign-in will be blocked.

---

## 13. Problems found and how they were solved

| Problem | Cause | Fix |
|---|---|---|
| Spec assumed `.catalystserverless.in` | Account is on the US data centre | Used `.com` everywhere |
| Claude couldn't run `catalyst deploy` | No network route to Zoho from Claude's environments; the connector can't upload code | User ran deploy commands on the Mac; Claude did everything else |
| `catalyst init -ni` wrote nothing | It needs `catalyst.json` to exist | Wrote `catalyst.json` first, then ran `init --force` |
| Seeding couldn't use the connector | The function-execute tools can't set the path or the `X-Seed-Token` header | User ran `curl` |
| Deep links (`/login`, `/restaurant/123`) showed Slate's 404 | Static Slate ignored both `_redirects` and `slate-config.toml` redirects | `404.html` + `index.html` in a folder per route + `?id=` links for restaurant and tracking pages |
| Emoji turn into `?` | Data Store can't store 4-byte characters | Stored as `u:` code points, decoded on the way out |
| ZCQL returns ≤ 300 rows, wraps rows, returns strings | Platform behaviour | `db.js` helpers page, unwrap and convert |
| Duplicate CORS headers break browsers | Gateway already adds them | Function never sets CORS when deployed |
| Expression-bodied `useEffect` crashed on Slate | Spec gotcha | Every effect uses a block body (checked by grep) |
| Rider animation restarting | Re-setting the marker icon | Only `setLatLng` |
| `node --test test/` fails on Node 22 | Folder argument | `node --test test/*.test.js` |

All 23 gotchas in §6 of the spec were handled.

---

## 14. What was tested

| Check | Result |
|---|---|
| Unit tests | 28 / 28 pass (in Claude's workspace and on the Mac copy) |
| `/api/health` | OK |
| Seed | 20 restaurants, 55 categories, 204 items, 4 coupons |
| Seed after lock-down | `SEED_DISABLED` |
| `/restaurants` near T. Nagar | 19 restaurants with distance and ETA |
| `/restaurants/:id` | Menu with 3 categories, correct prices and bestsellers |
| `/search?q=biryani` | 2 restaurants, 8 dishes |
| `/cuisines`, `/geo/search` | Correct |
| Set location (search "Adyar") | Works |
| List and map view | Both work |
| Open menu, add 3 items | Cart ₹367 |
| Item from a second restaurant | "Items already in cart" dialog |
| Coupon + tip | ₹440.81 → ₹365.81, matches hand calculation |
| Direct `/login`, `/signup`, `/checkout`, `/restaurant?id=…` | Load the app |
| Phone size (375 px) | Home, login, signup look right |
| Emoji | Correct everywhere checked |

**Not tested by Claude** (left to the user): signing in, placing orders, live tracking, cancelling, reviews, saved addresses and favourites.

---

## 15. Differences from the spec

1. Domains end in `.com` (US data centre).
2. Restaurant and tracking share links are `/restaurant?id=…` and `/track?id=…`; route-shell folders and `404.html` were added (Slate limitation).
3. Coordinates stored at 4 decimal places (Data Store limit).
4. Seeded Chennai areas skip OpenStreetMap discovery.
5. Requests without a location centre on Chennai.
6. Test command is `node --test test/*.test.js`.
7. Two "…" texts in the spec were written out as full sentences.
8. Small additions: empty carts have no fees, orders accept a saved `address_id`, 413 for bodies over 6 MB, Search tabs, a "Skip to content" link.
9. Newer Vite, TypeScript and lucide-react versions (some icon names changed).
10. Deployments ran from the user's Mac.

---

## 16. Extending the app

| Goal | Approach on Catalyst |
|---|---|
| Real rider tracking | Rider app posts GPS to a new endpoint; store it in **Catalyst Cache**; `GET /orders/:id` returns it |
| Real restaurant updates | Restaurant dashboard changes order status in the Data Store |
| Timeouts (e.g. auto-cancel) | **Job Scheduling** |
| Events between services | **Signals** |
| Real payments | Payment provider + webhook into the `api` function |
| Admin dashboard | New Slate pages using the existing admin role |
| Move to production | Promote to the Production environment; add the production Slate domain to Authorized Domains; ZAID differs between environments |
| Custom domain | §12.5 |
| Clean up | Delete the `.tmp_archive` folder left in the project from copying files |

---

## Appendix — References for the MCP setup

- Catalyst MCP server types: https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/overview/
- Catalyst Custom MCP server (create, add tools, get URL): https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/connect-catalyst-mcp/connect-custom-mcp/
- Catalyst Dynamic / Global MCP with Claude: https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/connect-catalyst-mcp/global-mcp/connect-global-mcp-claude/
- Catalyst AI plugin (Claude Code): https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-plugin/install-catalyst-ai-plugin/
- Zoho MCP implementation guide: https://help.zoho.com/portal/en/kb/mcp/implementation-guide/articles/zoho-mcp-implementation-guide
- Claude custom connectors (remote MCP): https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- Catalyst by Zoho in Claude's connector directory: https://claude.com/connectors/catalyst-by-zoho
- Zoho CRM MCP in VS Code (mcp.json example): https://www.zoho.com/crm/developer/docs/mcp/setup/vscode.html
