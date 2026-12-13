// Guest identity for the Cloudflare Workers build. There is no ChatGPT
// gateway in front of that build, so caller-supplied oai-authenticated-*
// headers must never be trusted there. Each browser instead gets a random
// 256-bit id in an HttpOnly cookie; the id is the bearer credential for that
// browser's saved drafts.
//
// The __Host- prefix makes the browser refuse the cookie unless it is Secure,
// has Path=/ and no Domain, so a sibling subdomain cannot plant or overwrite it.
export const GUEST_COOKIE = "__Host-redraft_guest";
const GUEST_ID = /^[0-9a-f]{64}$/;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 400;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function newGuestId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

// The cookie value is a bearer secret, so the database stores only its
// SHA-256. A database export, backup or analytics query then cannot be
// replayed as a cookie to take over a guest's drafts. Plain SHA-256 is enough
// because the input is 256 random bits, not a guessable password.
export async function guestOwnerFor(id: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  return `guest:${toHex(new Uint8Array(digest))}`;
}

export async function getGuestOwner(): Promise<string> {
  // Loaded lazily so the Sites build and Node test harnesses never touch it.
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  let id = jar.get(GUEST_COOKIE)?.value;
  if (!id || !GUEST_ID.test(id)) {
    id = newGuestId();
    jar.set(GUEST_COOKIE, id, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: MAX_AGE_SECONDS,
    });
  }
  return guestOwnerFor(id);
}
