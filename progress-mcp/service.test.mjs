import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createService, summarize } from "./service.mjs";
const now = Date.now(),
  at = new Date(now).toISOString();
const review = {
  mode: "reading",
  rating: 3,
  wordId: "a",
  reviewedAt: at,
  after: { due: at },
  response: "sensitive",
};
const data = {
  schemaVersion: "mobile-1",
  items: [
    {
      id: "a",
      kind: "word",
      word: "sensitive",
      reading: "きょか",
      hasReading: true,
    },
  ],
  undos: [{ target: "second" }],
  reviews: [
    { ...review, eventId: "first" },
    { ...review, eventId: "second", rating: 1 },
  ],
};
test("only aggregates, removed ratings and disabled modes omitted", () => {
  const result = summarize(
    data,
    new Date(now + 32400000).toISOString().slice(0, 10),
    now,
  );
  assert.equal(result.progress.events, 1);
  assert.equal(result.due.byMode.reading, 1);
  assert.equal(result.progress.byMode.reading.again, 0);
  assert(!JSON.stringify(result).includes("sensitive"));
});
test("MCP HTTP authorization, discovery, scope isolation, revocation and read-only tools", async (t) => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  let active = true,
    reads = 0;
  const config = {
    resource: "https://resource.example/mcp",
    issuer: "https://issuer.example/",
    client: "client",
    keys: publicKey,
    subject: "external-id",
    active: async () => active,
    read: async () => {
      reads++;
      return data;
    },
  };
  const server = createService(config).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const url = new URL("http://127.0.0.1:" + server.address().port + "/mcp");
  function sign(extra = {}) {
    return new SignJWT({
      iss: config.issuer,
      sub: config.subject,
      client_id: config.client,
      scope: "progress.read",
      aud: config.resource,
      exp: Math.floor(Date.now() / 1000) + 120,
      ...extra,
    })
      .setIssuedAt()
      .setProtectedHeader({ alg: "RS256", typ: "at+jwt" })
      .sign(privateKey);
  }
  const post = (token, extra = {}) =>
    fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer " + token, ...extra },
    });
  const no = await post("");
  assert.equal(no.status, 401);
  assert.match(no.headers.get("www-authenticate"), /oauth-protected-resource/);
  for (const claims of [
    { sub: "other" },
    { aud: "wrong" },
    { iss: "wrong" },
    { scope: "write" },
    { client_id: "other" },
    { exp: 1 },
  ])
    assert.equal((await post(await sign(claims))).status, 401);
  const token = await sign();
  assert.equal((await post(token, { cookie: "session=example" })).status, 403);
  assert.equal(
    (await post(token, { origin: "https://example.org" })).status,
    403,
  );
  assert.equal(reads, 0);
  for (const [scope, name] of [
    ["progress.read", "daily_progress"],
    ["due.read", "due_now"],
  ]) {
    const client = new Client({ name: "local-test", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: {
          headers: { Authorization: "Bearer " + (await sign({ scope })) },
        },
      }),
    );
    assert.deepEqual(
      (await client.listTools()).tools.map((x) => x.name),
      [name],
    );
    const result = await client.callTool({ name, arguments: {} });
    assert(!result.isError);
    assert(!JSON.stringify(result).includes("sensitive"));
    await client.close();
  }
  assert.equal(reads, 2);
  active = false;
  assert.equal((await post(token)).status, 401);
});
