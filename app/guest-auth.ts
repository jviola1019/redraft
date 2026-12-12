// Guest identity for the Cloudflare Workers build. There is no ChatGPT
// gateway in front of that build, so caller-supplied oai-authenticated-*
// headers must never be trusted there. Each browser instead gets a random
// 256-bit id in an HttpOnly cookie; the id is the bearer credential for that
// browser's saved drafts.
const GUEST_COOKIE = "redraft_guest";
const GUEST_ID = /^[0-9a-f]{64}$/;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 400;

function newGuestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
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
  return `guest:${id}`;
}
