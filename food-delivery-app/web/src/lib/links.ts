// Slate's static hosting ignores redirect rules, so dynamic paths like /restaurant/123
// return the host's 404 when opened directly. Shareable links therefore use a query
// string on a route that exists as a real folder (dist/restaurant/, dist/track/).
// The /restaurant/:id and /orders/:id routes still work for in-app navigation.
export const restaurantPath = (id: string | number | null | undefined) => `/restaurant?id=${encodeURIComponent(String(id ?? ""))}`;
export const orderPath = (id: string | number | null | undefined) => `/track?id=${encodeURIComponent(String(id ?? ""))}`;
