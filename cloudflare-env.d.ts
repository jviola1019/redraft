declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    REDRAFT_AUTH_MODE?: string;
  }
}
