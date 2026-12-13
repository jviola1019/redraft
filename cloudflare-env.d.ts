declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** "guest" (public Worker) or "chatgpt" (Sites gateway). Anything else is refused. */
    REDRAFT_AUTH_MODE?: string;
  }
}
