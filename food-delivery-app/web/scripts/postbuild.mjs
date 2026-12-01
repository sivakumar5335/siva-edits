// Re-creates the Slate config after every build (clean builds delete dist/).
// Slate framework="static" ignores public/_redirects, so the SPA fallback lives here.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
if (!existsSync(dist)) {
  console.error('postbuild: dist/ not found — run vite build first');
  process.exit(1);
}
const dir = join(dist, '.catalyst');
mkdirSync(dir, { recursive: true });
const toml = `framework = "static"
deployment_name = "default"

[[redirects]]
from = "/app/*"
to = "/"
status = 200

[[redirects]]
from = "/*"
to = "/index.html"
status = 200
`;
writeFileSync(join(dir, 'slate-config.toml'), toml);
console.log('postbuild: wrote dist/.catalyst/slate-config.toml');

// Fallback for hosts that ignore the redirect rules above: serve the SPA shell
// from 404.html and from a folder for every static route, so deep links still boot the app.
import { readFileSync } from 'node:fs';
const shell = readFileSync(join(dist, 'index.html'), 'utf8');
writeFileSync(join(dist, '404.html'), shell);
for (const r of ['login', 'signup', 'forgot-password', 'search', 'checkout', 'orders', 'favourites', 'account', 'app', 'restaurant', 'track']) {
  mkdirSync(join(dist, r), { recursive: true });
  writeFileSync(join(dist, r, 'index.html'), shell);
}
console.log('postbuild: wrote 404.html and route shells');
