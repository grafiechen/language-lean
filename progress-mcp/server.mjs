import pg from "pg";
import { createRemoteJWKSet } from "jose";
import { z } from "zod";
import { createService } from "./service.mjs";

/** No listener or database connection until explicitly enabled. */
if (process.env.LL_MCP_ENABLED !== "true") {
  console.info("Progress MCP disabled");
  process.exit(0);
}
function env(key) {
  const value = process.env["LL_MCP_" + key]?.trim();
  if (!value) throw Error("Missing LL_MCP_" + key);
  return value;
}
function https(key) {
  const value = new URL(env(key));
  if (
    value.protocol !== "https:" ||
    value.username ||
    value.password ||
    value.hash ||
    value.search
  )
    throw Error("Invalid " + key);
  return value;
}
const resource = https("RESOURCE");
if (resource.pathname !== "/mcp") throw Error("Expected /mcp");
const owner = z.uuid().parse(env("USER"));
https("ISSUER");
const keys = createRemoteJWKSet(https("JWKS"));
const endpoint = https("INTROSPECTION");
const credentials = Buffer.from(
  env("INTROSPECT_ID") + ":" + env("INTROSPECT_SECRET"),
).toString("base64");
const pool = new pg.Pool({
  connectionString: env("DATABASE_URL"),
  max: 2,
  connectionTimeoutMillis: 3000,
  statement_timeout: 4000,
  options: "-c default_transaction_read_only=on",
});
pool.on("error", () => console.error("Progress database unavailable"));
const app = createService({
  resource: resource.href,
  issuer: env("ISSUER"),
  subject: env("SUBJECT"),
  client: env("CLIENT_ID"),
  keys,
  async active(token) {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Basic " + credentials },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(4000),
      redirect: "error",
    });
    return r.ok && (await r.json()).active === true;
  },
  async read() {
    const result = await pool.query(
      "select payload from public.ll_progress_source where user_id=$1",
      [owner],
    );
    if (result.rowCount !== 1) throw Error();
    return JSON.parse(result.rows[0].payload);
  },
});
app.listen(8791, "127.0.0.1");
