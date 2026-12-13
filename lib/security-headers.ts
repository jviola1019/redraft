// Browser security headers for the public Cloudflare Worker (guest mode).
//
// frame-ancestors / X-Frame-Options stop other sites from framing the game and
// tricking players into clicks (clickjacking). HSTS keeps returning visitors on
// HTTPS, which the __Host- guest cookie also requires. These are set without
// overriding anything a route already chose.
export const PUBLIC_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
});

export function withPublicSecurityHeaders(response: Response): Response {
  // Responses from fetch handlers can have immutable headers; copy first.
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
}
