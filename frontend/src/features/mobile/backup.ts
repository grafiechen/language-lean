import { z } from "zod";
import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import type { AccountScope } from "../../core/reviews";
import { parsePlan } from "./daily";
import { restore, type Study } from "./study";
import { save } from "./store";

const text = z.string(),
  id = z.uuid(),
  date = z.iso.datetime();
const line = z.object({
  word: text,
  reading: text,
  meaning: text,
  notes: text,
  segmentation: text.optional(),
});
const archive = z
  .object({
    eventId: id,
    at: date,
    title: text,
    content: text,
    kind: z.enum(["manual", "scene", "ai"]),
    parent: id.optional(),
    version: z.int().positive().optional(),
    favorite: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .refine((row) => {
    try {
      const v = JSON.parse(row.content);
      if (row.kind === "manual")
        return z
          .object({ prompt: text, correction: text, reading: text })
          .safeParse(v).success;
      if (row.kind === "scene")
        return z
          .object({
            topic: text,
            turns: z.array(text),
            lines: z.array(line),
            assessment: z.array(text).optional(),
          })
          .safeParse(v).success;
      return z
        .array(
          z.object({
            topic: text,
            result: z.object({
              content: z.object({
                questions: z.array(text).optional(),
                natural: text.optional(),
                explanation: text.optional(),
              }),
            }),
          }),
        )
        .safeParse(v).success;
    } catch {
      return false;
    }
  });
const extras = z.object({
  archive: z.array(archive),
  plans: z.array(
    z.object({ date: z.iso.date(), plan: z.unknown() }).transform((row) => {
      const plan = parsePlan(JSON.stringify(row.plan), row.date);
      if (plan.date !== row.date) throw Error("计划日期不一致");
      return { date: row.date, plan };
    }),
  ),
  prefs: z.object({ source: text, sentences: z.record(id, text) }).optional(),
  episodes: z.array(
    z.object({
      eventId: id,
      created: date,
      at: date.optional(),
      title: text,
      source: text,
      level: text,
      transcript: text,
    }),
  ),
  listening: z.array(
    z.object({
      eventId: id,
      episode: id,
      at: date,
      position: z.number(),
      speed: z.number(),
      note: text,
      start: z.number(),
      end: z.number(),
      type: z.enum([
        "play",
        "first",
        "replay",
        "understanding",
        "segment",
        "shadow",
        "transcript",
      ]),
    }),
  ),
});
export type LocalExtras = z.infer<typeof extras>;

/** 同一个账号只收集文字记录，媒体、会话凭据和其他账号的数据不参与备份。 */
function tables(db: LearningDatabase) {
  return [
    db.mobile,
    db.syncMeta,
    db.practiceArchive,
    db.mobilePlans,
    db.examplePreferences,
    db.episodes,
    db.listening,
  ];
}
async function collect(db: LearningDatabase, scope: AccountScope) {
  await requireLiveCache(db, scope);
  const k = accountKey(scope);
  return extras.parse({
    archive: await db.practiceArchive.where("accountKey").equals(k).toArray(),
    plans: await db.mobilePlans.where("accountKey").equals(k).toArray(),
    prefs: await db.examplePreferences.get(k),
    episodes: await db.episodes.where("accountKey").equals(k).toArray(),
    listening: await db.listening.where("accountKey").equals(k).toArray(),
  });
}
/** 校验意外损坏。摘要不代替登录鉴权。 */
async function digest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function buildBackup(
  db: LearningDatabase,
  scope: AccountScope,
  study: Study,
  revision: number,
) {
  const { local, draft } = await db.transaction("r", tables(db), async () => {
    const row = await db.mobile.get(accountKey(scope));
    if ((row?.revision ?? 0) !== revision)
      throw Error("其他页面已更新学习记录，请刷新后重新备份");
    return { local: await collect(db, scope), draft: row?.answerDraft };
  });
  const snapshot = restore(study);
  if (draft && snapshot.session?.queue[0] === draft.itemId)
    snapshot.session.paused = draft;
  if (new Blob([JSON.stringify(snapshot)]).size > 20 * 1024 * 1024)
    throw Error("学习快照超过同步上限，请按区间导出报告");
  const body = {
    ...snapshot,
    bundleVersion: "local-1",
    ownerHash: await digest(accountKey(scope)),
    local,
  };
  const result = { ...body, checksum: await digest(body) };
  if (new Blob([JSON.stringify(result)]).size > 100 * 1024 * 1024)
    throw Error("备份超过 100 MB，无法在本机完整恢复");
  return result;
}
export async function unpackBackup(
  scope: AccountScope,
  value: Record<string, unknown>,
) {
  const { checksum, ...body } = value;
  if (body.bundleVersion !== "local-1")
    throw Error("备份版本不受支持，请迁移后再导入");
  if (typeof checksum !== "string" || checksum !== (await digest(body)))
    throw Error("备份校验失败，请使用未修改的原文件");
  if (body.ownerHash !== (await digest(accountKey(scope))))
    throw Error("备份属于其他账号或站点");
  const study = restore(body);
  if (new Blob([JSON.stringify(study)]).size > 20 * 1024 * 1024)
    throw Error("学习快照超过同步上限");
  const local = extras.parse(body.local);
  const episodes = new Set(local.episodes.map((e) => e.eventId));
  if (local.listening.some((e) => !episodes.has(e.episode)))
    throw Error("精听记录缺少对应节目");
  return { study, local };
}
/** 相同编号且内容不一致时保留本机数据，并在预览列出数量。 */
function compare(current: LocalExtras, incoming: LocalExtras) {
  let duplicates = 0,
    conflicts = 0;
  function added<T extends { eventId?: string; date?: string }>(
    rows: T[],
    next: T[],
  ) {
    const index = new Map(rows.map((r) => [r.eventId ?? r.date, r]));
    const ids = new Set<string>();
    return next.filter((r) => {
      const key = (r.eventId ?? r.date)!;
      if (ids.has(key)) throw Error("备份含重复记录编号");
      ids.add(key);
      const prev = index.get(key);
      if (!prev) return true;
      if (JSON.stringify(prev) === JSON.stringify(r)) duplicates++;
      else conflicts++;
      return false;
    });
  }
  const archive = added(current.archive, incoming.archive),
    plans = added(current.plans, incoming.plans),
    episodes = added(current.episodes, incoming.episodes),
    listening = added(current.listening, incoming.listening);
  const prefs = incoming.prefs;
  if (
    prefs &&
    current.prefs &&
    JSON.stringify(prefs) !== JSON.stringify(current.prefs)
  )
    conflicts++;
  const merged =
    prefs && current.prefs
      ? {
          source: current.prefs.source,
          sentences: { ...prefs.sentences, ...current.prefs.sentences },
        }
      : prefs;
  return {
    archive,
    plans,
    episodes,
    listening,
    prefs: merged,
    duplicates,
    conflicts,
  };
}
export function inspectExtras(
  db: LearningDatabase,
  scope: AccountScope,
  incoming: LocalExtras,
) {
  return db.transaction("r", tables(db), async () =>
    compare(await collect(db, scope), incoming),
  );
}
/** 重读当前状态并原子合并。不同标签页修改过预览结果时整笔回滚。 */
export async function restoreBundle(
  db: LearningDatabase,
  scope: AccountScope,
  revision: number,
  study: Study,
  incoming: LocalExtras,
  preview: Awaited<ReturnType<typeof inspectExtras>>,
) {
  return db.transaction("rw", tables(db), async () => {
    const current = await collect(db, scope);
    const changes = compare(current, incoming);
    if (JSON.stringify(changes) !== JSON.stringify(preview))
      throw Error("本机资料已变化，请重新预览");
    const key = accountKey(scope);
    await save(db, scope, revision, study);
    await db.practiceArchive.bulkAdd(
      changes.archive.map((r) => ({ ...r, accountKey: key })),
    );
    await db.mobilePlans.bulkAdd(
      changes.plans.map((r) => ({ ...r, accountKey: key })),
    );
    await db.episodes.bulkAdd(
      changes.episodes.map((r) => ({ ...r, accountKey: key })),
    );
    await db.listening.bulkAdd(
      changes.listening.map((r) => ({ ...r, accountKey: key })),
    );
    if (changes.prefs)
      await db.examplePreferences.put({ ...changes.prefs, accountKey: key });
  });
}
