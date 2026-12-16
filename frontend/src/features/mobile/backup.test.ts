import "fake-indexeddb/auto";
import { it, expect, afterEach } from "vitest";
import { accountKey, LearningDatabase } from "../../platform/web/database";
import {
  buildBackup,
  inspectExtras,
  restoreBundle,
  unpackBackup,
} from "./backup";
import { begin, fresh } from "./study";
import { exerciseItems, verbs } from "./courses";
import { save, saveAnswer } from "./store";

const scope = { serverId: "site", userId: "owner" },
  key = accountKey(scope);
const databases: LearningDatabase[] = [];
function device() {
  const db = new LearningDatabase(crypto.randomUUID());
  databases.push(db);
  return db;
}
afterEach(async () => {
  for (const d of databases.splice(0)) await d.delete();
});
it("备份带回尚未提交的回答，不制造历史评分", async () => {
  const db = device(),
    s = fresh(),
    items = exerciseItems(s, "动词", [verbs[0]!]);
  begin(s, "recall", items);
  await save(db, scope, 0, s);
  await saveAnswer(db, scope, 1, s.session!.id, {
    itemId: items[0]!.id,
    original: items[0]!.word,
    response: "いき",
    shown: false,
    errorType: "",
    picked: [],
    hints: 0,
    elapsed: 42,
    preview: false,
    prepared: false,
  });
  const saved = await unpackBackup(
    scope,
    JSON.parse(JSON.stringify(await buildBackup(db, scope, s, 1))),
  );
  expect(saved.study.session?.paused?.response).toBe("いき");
  expect(saved.study.reviews).toHaveLength(0);
  expect(s.session?.paused).toBeUndefined();
});

async function fixture() {
  const db = device(),
    s = fresh(),
    at = new Date().toISOString();
  await save(db, scope, 0, s);
  const episode = crypto.randomUUID();
  await db.episodes.add({
    eventId: episode,
    created: at,
    transcript: "雨です",
    source: "",
    title: "EP",
    level: "",
    accountKey: key,
  });
  await db.episodeMedia.add({
    eventId: episode,
    accountKey: key,
    mime: "audio/wav",
    bytes: new ArrayBuffer(10),
  });
  await db.listening.add({
    accountKey: key,
    eventId: crypto.randomUUID(),
    at,
    episode,
    type: "first",
    position: 1,
    speed: 1,
    note: "雨",
    start: 0,
    end: 1,
  });
  await db.practiceArchive.add({
    accountKey: key,
    eventId: crypto.randomUUID(),
    at,
    title: "天气",
    kind: "manual",
    content: JSON.stringify({
      prompt: "下雨",
      correction: "雨です",
      reading: "あめです",
    }),
  });
  await db.examplePreferences.put({
    accountKey: key,
    source: "system",
    sentences: { [crypto.randomUUID()]: "雨です" },
  });
  const date = "2025-01-03";
  await db.mobilePlans.put({
    accountKey: key,
    date,
    plan: {
      date,
      timezone: "Asia/Tokyo",
      schemaVersion: "daily-plan-1",
      tasks: [{ slot: "morning", mode: "reading", target: 7 }],
    },
  });
  await db.practiceArchive.add({
    accountKey: "another",
    eventId: crypto.randomUUID(),
    at,
    title: "private",
    kind: "manual",
    content: "do not export",
  });
  return JSON.parse(JSON.stringify(await buildBackup(db, scope, s, 1)));
}
it("同账号换机带回历史计划和文字，排除音频和其他账号，二次导入去重", async () => {
  const bundle = await fixture();
  expect(JSON.stringify(bundle)).not.toMatch(/private|audio\/wav|accountKey/);
  const { study, local } = await unpackBackup(scope, bundle);
  const db = device(),
    preview = await inspectExtras(db, scope, local);
  await restoreBundle(db, scope, 0, study, local, preview);
  expect(await db.listening.count()).toBe(1);
  expect(await db.episodes.count()).toBe(1);
  expect(await db.episodeMedia.count()).toBe(0);
  expect((await db.examplePreferences.get(key))?.source).toBe("system");
  const second = await inspectExtras(db, scope, local);
  expect(second.duplicates).toBe(4);
  await restoreBundle(db, scope, 1, study, local, second);
  expect(await db.practiceArchive.count()).toBe(1);
  expect(await db.mobilePlans.count()).toBe(1);
});
it("拒绝异账号和改动过的文件", async () => {
  const bundle = await fixture();
  await expect(
    unpackBackup({ ...scope, userId: "other" }, bundle),
  ).rejects.toThrow("账号");
  bundle.speed = 0.8;
  await expect(unpackBackup(scope, bundle)).rejects.toThrow("校验");
});
it("遇到其他标签的改动或媒体文字表写入失败，不能部分还原", async () => {
  const db = device();
  const { study, local } = await unpackBackup(scope, await fixture());
  const preview = await inspectExtras(db, scope, local);
  await db.practiceArchive.add({
    ...local.archive[0]!,
    accountKey: key,
    title: "保留本机",
  });
  await expect(
    restoreBundle(db, scope, 0, study, local, preview),
  ).rejects.toThrow("重新预览");
  const refreshed = await inspectExtras(db, scope, local);
  expect(refreshed.conflicts).toBe(1);
  db.listening.hook("creating", () => {
    throw Error("写入失败");
  });
  await expect(
    restoreBundle(db, scope, 0, study, local, refreshed),
  ).rejects.toThrow();
  expect(await db.mobile.count()).toBe(0);
  expect(await db.episodes.count()).toBe(0);
  expect((await db.practiceArchive.toArray())[0]?.title).toBe("保留本机");
});
