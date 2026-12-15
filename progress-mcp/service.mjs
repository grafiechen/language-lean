import express from "express";
import { jwtVerify } from "jose";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const modes = [
  "meaning",
  "reading",
  "listening",
  "recall",
  "translate",
  "compose",
  "audio",
  "shadow",
  "puzzle",
];
const day = (ms) => new Date(ms + 32400000).toISOString().slice(0, 10);
const scopes = ["progress.read", "due.read"];

/** Only fixed labels and counts leave the service. Never return a snapshot or arbitrary JSON fields. */
export function summarize(s, date, now = Date.now()) {
  if (s?.schemaVersion !== "mobile-1") throw Error("No compatible snapshot");
  const undone = new Set(s.undos.map((u) => u.target));
  const active = s.reviews.filter(
    (r) =>
      !undone.has(r.eventId) &&
      modes.includes(r.mode) &&
      [1, 2, 3, 4].includes(r.rating) &&
      Number.isFinite(Date.parse(r.reviewedAt)),
  );
  const latest = new Map(),
    today = [];
  for (const r of active) {
    const key = r.mode + ":" + r.wordId;
    if (
      !latest.has(key) ||
      Date.parse(latest.get(key).reviewedAt) <= Date.parse(r.reviewedAt)
    )
      latest.set(key, r);
    if (day(Date.parse(r.reviewedAt)) === date) today.push(r);
  }
  const progress = {
    date,
    timezone: "Asia/Tokyo",
    source: "synchronized-self-ratings",
    events: today.length,
    uniqueItems: new Set(today.map((r) => r.wordId)).size,
    byMode: {},
  };
  const due = {
    asOf: new Date(now).toISOString(),
    source: "synchronized-snapshot",
    byMode: {},
  };
  for (const [i, mode] of modes.entries()) {
    const rows = today.filter((r) => r.mode === mode);
    progress.byMode[mode] = {
      events: rows.length,
      again: rows.filter((r) => r.rating === 1).length,
      hard: rows.filter((r) => r.rating === 2).length,
      good: rows.filter((r) => r.rating === 3).length,
      easy: rows.filter((r) => r.rating === 4).length,
    };
    due.byMode[mode] = s.items.filter(
      (t) =>
        !t.archived &&
        t.kind === (i < 4 ? "word" : "sentence") &&
        !t.disabledModes?.includes(mode) &&
        (mode !== "reading" || t.hasReading === true) &&
        Date.parse(latest.get(mode + ":" + t.id)?.after?.due) <= now,
    ).length;
  }
  return { progress, due };
}

/** Bind one external OAuth subject and client to one preconfigured local account. */
export async function authorize(token, config) {
  const { payload } = await jwtVerify(token, config.keys, {
    algorithms: ["RS256"],
    typ: "at+jwt",
    issuer: config.issuer,
    audience: config.resource,
    subject: config.subject,
    requiredClaims: ["exp", "iat", "client_id", "scope"],
    maxTokenAge: "15m",
  });
  if (
    payload.client_id !== config.client ||
    payload.exp - payload.iat > 900 ||
    typeof payload.scope !== "string"
  )
    throw Error("Invalid claims");
  const grants = scopes.filter((s) => payload.scope.split(" ").includes(s));
  if (!grants.length || !(await config.active(token))) throw Error("Inactive");
  return grants;
}

function toolsFor(grants, read) {
  const server = new McpServer({
    name: "language-learn-progress",
    version: "1.0.0",
  });
  for (const scope of grants) {
    const history = scope === "progress.read";
    server.registerTool(
      history ? "daily_progress" : "due_now",
      {
        description: history
          ? "读取东京时间最近 31 天中某一天已同步的有效自评数量，不推断正确率。"
          : "按模式读取目前已同步的到期卡数量，不含新词。",
        inputSchema: z.strictObject(
          history ? { date: z.iso.date().optional() } : {},
        ),
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          openWorldHint: false,
        },
        _meta: { securitySchemes: [{ type: "oauth2", scopes: [scope] }] },
      },
      async (args) => {
        try {
          const now = Date.now(),
            date = args.date ?? day(now);
          if (date > day(now) || date < day(now - 30 * 86400000)) throw Error();
          const data = summarize(await read(), date, now);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(history ? data.progress : data.due),
              },
            ],
          };
        } catch {
          return {
            isError: true,
            content: [
              { type: "text", text: "请检查日期范围、账号状态和同步情况。" },
            ],
          };
        }
      },
    );
  }
  return server;
}

/** Stateless transport. No browser session, writes, free-form SQL or account arguments. */
export function createService(config) {
  const app = express();
  app.disable("x-powered-by");
  const metadata = "/.well-known/oauth-protected-resource/mcp";
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.headers.origin || req.headers.cookie) return res.sendStatus(403);
    next();
  });
  app.get([metadata, "/.well-known/oauth-protected-resource"], (_, res) =>
    res.json({
      resource: config.resource,
      authorization_servers: [config.issuer],
      scopes_supported: scopes,
      bearer_methods_supported: ["header"],
    }),
  );
  let start = 0,
    count = 0;
  app.post(
    "/mcp",
    async (req, res, next) => {
      const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
      try {
        if (!token) throw Error();
        if (Date.now() - start > 60000) {
          start = Date.now();
          count = 0;
        }
        if (++count > 60) return res.sendStatus(429);
        res.locals.grants = await authorize(token, config);
        next();
      } catch {
        res.set(
          "WWW-Authenticate",
          'Bearer resource_metadata="' +
            new URL(metadata, config.resource).href +
            '"',
        );
        res.sendStatus(401);
      }
    },
    express.json({ limit: "8kb" }),
    async (req, res) => {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      const server = toolsFor(res.locals.grants, config.read);
      res.once("close", () => {
        void server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    },
  );
  app.all("/mcp", (_, res) => res.set("Allow", "POST").sendStatus(405));
  app.use((_err, _req, res, _next) => {
    if (!res.headersSent) res.sendStatus(400);
  });
  return app;
}
