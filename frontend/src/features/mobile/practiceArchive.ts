import type { AccountScope } from "../../core/reviews";
import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import { active, eligible, modes, type Study } from "./study";

export type PracticeEntry = {
  accountKey: string;
  eventId: string;
  at: string;
  title: string;
  kind: "manual" | "ai" | "scene";
  content: string;
  parent?: string;
  version?: number;
  favorite?: boolean;
  archived?: boolean;
};
/** 收藏和归档只修改标记，防止其他窗口已删除的场景被旧页重新创建。 */
export function togglePractice(
  db: LearningDatabase,
  scope: AccountScope,
  id: string,
  flag: "favorite" | "archived",
) {
  return db.transaction("rw", db.practiceArchive, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    const key: [string, string] = [accountKey(scope), id];
    const entry = await db.practiceArchive.get(key);
    if (!entry) throw Error("记录已删除");
    await db.practiceArchive.update(key, { [flag]: !entry[flag] });
  });
}

/** 只提取最近仍未掌握的词句和模式，不带答题原文、备注和身份。 */
export function weakTopic(s: Study) {
  const items = new Map(s.items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const r of active(s).reverse()) {
    const key = r.mode + ":" + r.wordId;
    if (seen.has(key)) continue;
    seen.add(key);
    const i = items.get(r.wordId);
    if (r.rating > 2 || !i || !eligible(i, r.mode) || i.word.length > 120)
      continue;
    const row = modes[r.mode] + " · " + i.word;
    if ([...lines, row].join("\n").length > 450) continue;
    lines.push(row);
    if (lines.length === 5) break;
  }
  return lines.length ? "请围绕以下薄弱项出题：\n" + lines.join("\n") : "";
}
/** 个人练习记录仅由当前账号在本机读写。 */
export function storePractice(
  db: LearningDatabase,
  scope: AccountScope,
  entry: Omit<PracticeEntry, "accountKey">,
) {
  return db.transaction("rw", db.practiceArchive, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    await db.practiceArchive.put({ ...entry, accountKey: accountKey(scope) });
  });
}
export async function savedPractice(db: LearningDatabase, scope: AccountScope) {
  await requireLiveCache(db, scope);
  return db.practiceArchive
    .where("accountKey")
    .equals(accountKey(scope))
    .reverse()
    .sortBy("at");
}
export function removePractice(
  db: LearningDatabase,
  scope: AccountScope,
  id: string,
) {
  return db.transaction("rw", db.practiceArchive, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    await db.practiceArchive.delete([accountKey(scope), id]);
  });
}
