/**
 * Cloudflare Pages Functions catch-all entry point.
 * Passes static asset requests in `public/` straight to Cloudflare CDN (`context.next()`),
 * and routes dynamic SSR pages, AI endpoints, and JSON APIs through `handleRequest`.
 */

import { handleRequest } from "../src/router.js";

const STATIC_EXT_RE = /\.(css|js|svg|png|jpe?g|webp|ico|woff2?|map)$/i;

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (STATIC_EXT_RE.test(url.pathname)) {
    return context.next();
  }
  return handleRequest(context.request, context.env);
}
