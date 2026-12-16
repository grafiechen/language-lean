import "fake-indexeddb/auto";
import Dexie from "dexie";
import { candidates } from "./dictionary";
import type { PublicEntry } from "../dictionary/types";
it("按义项保留英文回退和独立例句出处，不显示封禁词", () => {
  const entry: PublicEntry = {
    id: crypto.randomUUID(),
    written: "猫",
    languageCode: "ja",
    scriptCode: "Jpan",
    originType: "IMPORT",
    status: "PUBLISHED",
    currentRevision: 1,
    hasDraft: false,
    content: {
      schemaVersion: 1,
      sourceName: "JMdict",
      license: "CC BY-SA 4.0",
      readings: [],
      senses: [
        {
          id: crypto.randomUUID(),
          partOfSpeech: "noun",
          gloss: "cat",
          examples: [
            {
              id: crypto.randomUUID(),
              text: "猫です。",
              pronunciationText: "ねこです。",
              translation: "A cat.",
              translationLanguage: "en",
              translations: {
                "zh-Hans": {
                  text: "是猫。",
                  sourceName: "例句译者",
                  license: "CC0",
                },
              },
            },
          ],
        },
      ],
    },
  };
  const rows = candidates(entry, "我的词书");
  expect(rows[0]?.meaning).toBe("cat");
  expect(rows[0]?.notes).toBe("English");
  expect(rows[1]?.kind).toBe("sentence");
  expect(rows[1]?.meaning).toBe("是猫。");
  expect(rows[1]?.source).toContain("例句译者");
  expect(candidates({ ...entry, status: "BANNED" }, "我的词书")).toEqual([]);
});
import { it, expect } from "vitest";
import {
  begin,
  beginMixed,
  reconcile,
  bookIdentity,
  updateBookRefs,
  remapBook,
  resetProgress,
  studyTrend,
  advance,
  plan,
  day,
  preview,
  fresh,
  forecast,
  rate,
  undo,
  active,
  restore,
  report,
  mergeReport,
} from "./study";
import { read, save, saveAnswer } from "./store";
import { LearningDatabase } from "../../platform/web/database";
const now = new Date("2026-12-15T15:00:00Z");
it("从 v5 增量升级保留旧待提交事件和账号分区", async () => {
  const name = crypto.randomUUID(),
    legacy = new Dexie(name);
  legacy.version(5).stores({
    pending: "[accountKey+eventId], accountKey",
    accounts: "accountKey, serverId",
  });
  const old = {
    accountKey: "legacy",
    eventId: crypto.randomUUID(),
    payload: { finalRating: "GOOD" },
  };
  await legacy.table("pending").put(old);
  await legacy
    .table("accounts")
    .put({ accountKey: "legacy", serverId: "site" });
  legacy.close();
  const db = new LearningDatabase(name);
  try {
    expect(await db.pending.get(["legacy", old.eventId])).toEqual(old);
    expect(await db.accounts.count()).toBe(1);
    expect(await db.mobile.count()).toBe(0);
  } finally {
    await db.delete();
  }
});
it("跨库报告往返与幂等，相同事件不同内容拒绝合并", () => {
  const s = setup();
  rate(s, s.items[0]!.id, 2, "きょか", 500, "", now);
  const data = report(s, "", "9999");
  const imported = mergeReport(fresh(), data);
  expect(mergeReport(imported, data)).toEqual(imported);
  data.reviews[0]!.rating = 4;
  expect(() => mergeReport(imported, data)).toThrow("冲突");
});
it("句子按模式隔离，原文和答案只来自用户词库", () => {
  const s = fresh();
  s.items = preview(
    '[{"kind":"sentence","word":"雨です。","meaning":"下雨了。"}]',
    s,
    "我的词书",
  ).accepted;
  expect(plan(s, "reading").newItems).toHaveLength(0);
  begin(s, "compose", s.items);
  rate(s, s.items[0]!.id, 3, "", 1300);
  expect(s.reviews[0]!.correctAnswer).toBe("雨です。");
  expect(plan(s, "translate").newItems).toHaveLength(1);
});
function setup() {
  const s = fresh();
  s.items = preview(
    "word,reading,meaning\n許可,きょか,许可",
    s,
    s.decks[0]!,
  ).accepted;
  begin(s, "reading", s.items);
  return s;
}
it("报告分轮统计有效事件，筛选导出不带无关撤销，重复导入不重算", () => {
  const s = setup(),
    id = s.items[0]!.id;
  rate(s, id, 2, "", 500, "", now);
  const first = s.reviews[0]!;
  begin(s, "reading", s.items);
  rate(s, id, 3, "", 900, "", new Date(+now + 1000));
  undo(s);
  const all = report(s, "", "9999");
  expect(all.reviews).toHaveLength(2);
  expect(all.undos).toHaveLength(1);
  expect(all.sessionStats).toEqual([
    {
      sessionId: first.sessionId,
      modes: ["reading"],
      events: 1,
      items: 1,
      forgotten: 0,
      difficult: 1,
      responseMs: 500,
      shadowAttempts: 0,
    },
  ]);
  const selected = report(s, "", "9999", undefined, new Set([first.eventId]));
  expect(selected.reviews).toEqual([first]);
  expect(selected.undos).toEqual([]);
  expect(mergeReport(mergeReport(fresh(), selected), selected).reviews).toEqual(
    [first],
  );
});
it("旧词书升级和改名保留归属，删除重建同名书不复用原身份", () => {
  const s = setup(),
    i = s.items[0]!,
    name = i.deck;
  rate(s, i.id, 3, "", 100, "", now);
  const key = bookIdentity(s, name).key;
  const previous = structuredClone(s);
  s.decks = ["新版"];
  remapBook(i, name, "新版", "新版");
  updateBookRefs(s, previous, { from: name, to: "新版" });
  expect(bookIdentity(s, "新版").key).toBe(key);
  begin(s, "reading", [i]);
  rate(s, i.id, 3, "", 100, "", new Date(+now + 1000));
  const before = structuredClone(s);
  s.decks.push(name);
  updateBookRefs(s, before);
  expect(bookIdentity(s, name).key).not.toBe(key);
  expect(restore(s).reviews.map((r) => r.booksAtReview?.[0])).toEqual([
    { name, key },
    { name: "新版", key },
  ]);
});
it("跨设备保留服务器前缀，旧作答后上传不覆盖新卡，重试不重复", () => {
  const server = setup(),
    device = structuredClone(server),
    id = server.items[0]!.id;
  rate(server, id, 4, "", 100, "", new Date(+now + 60000));
  rate(device, id, 1, "", 100, "", now);
  const merged = reconcile(server, device);
  expect(merged.reviews[0]).toEqual(server.reviews[0]);
  expect(merged.reviews).toHaveLength(2);
  expect(plan(merged, "reading", "", new Date(+now + 120000)).due).toEqual([]);
  expect(reconcile(merged, device).reviews).toEqual(merged.reviews);
  device.items[0]!.meaning = "修改";
  expect(() => reconcile(server, device)).toThrow("冲突");
});
it("共享词条重置隔离旧设备和旧报告，重学从空卡开始", () => {
  const server = setup(),
    i = server.items[0]!;
  i.also = ["B"];
  server.decks.push("B");
  expect(() => resetProgress(server, new Set([i.id]))).toThrow("结束");
  rate(server, i.id, 1, "", 100, "", now);
  const stale = structuredClone(server);
  resetProgress(server, new Set([i.id]));
  begin(stale, "reading", stale.items);
  rate(stale, i.id, 3, "", 100, "", new Date(+now + 300000));
  for (const s of [
    reconcile(server, stale),
    reconcile(stale, server),
    mergeReport(server, report(stale, "", "9999")),
  ]) {
    expect(active(s)).toEqual([]);
    expect(s.reviews).toHaveLength(2);
    expect(plan(s, "reading", "B", now).newItems).toHaveLength(1);
    begin(s, "reading", s.items);
    rate(s, i.id, 3, "", 100, "", now);
    expect(active(s)[0]?.before).toBeNull();
    expect(active(s)).toHaveLength(1);
  }
});
it("东京午夜按实际答题日统计，撤销排除，逾期仅计一次", () => {
  const s = setup();
  rate(s, s.items[0]!.id, 1, "", 100, "", new Date(+now - 120000));
  const rows = studyTrend(s, now);
  expect(rows[0]).toMatchObject({ count: 0, due: 1 });
  expect(rows[1]).toMatchObject({ count: 1, remembered: 0 });
  undo(s);
  expect(studyTrend(s, now).every((r) => !r.count && !r.due)).toBe(true);
});
it("同卡跨模式连续复习，刷新、撤销和跳过不串进度", () => {
  const s = setup(),
    item = s.items[0]!;
  s.session = null;
  beginMixed(s, [
    { item, mode: "meaning" },
    { item, mode: "reading" },
  ]);
  rate(s, item.id, 3, "", 100, "", now);
  const restored = restore(JSON.parse(JSON.stringify(s)));
  expect(restored.session!.mode).toBe("reading");
  undo(restored);
  expect(restored.session!.mode).toBe("meaning");
  advance(restored.session!);
  rate(restored, item.id, 2, "", 100, "", now);
  expect(active(restored).map((r) => r.mode)).toEqual(["reading"]);
  expect(restored.session!.queue).toEqual([]);
  s.session!.queuedModes = [];
  expect(() => restore(s)).toThrow();
});
it("按词书学习和复习，全部词书合并到期卡，共享卡只出现一次", () => {
  const s = fresh();
  s.decks = ["A", "B"];
  s.items = preview(
    "word,reading,meaning\n猫,ねこ,猫\n犬,いぬ,狗\n鳥,とり,鸟",
    s,
    "A",
  ).accepted;
  s.items[1]!.also = ["B"];
  s.items[2]!.deck = "B";
  const a = plan(s, "reading", "A", now).newItems;
  expect(a.map((i) => i.word)).toEqual(["猫", "犬"]);
  begin(s, "reading", a);
  for (const i of a) rate(s, i.id, 3, "", 100, "", now);
  const b = plan(s, "reading", "B", now).newItems;
  expect(b.map((i) => i.word)).toEqual(["鳥"]);
  begin(s, "reading", b);
  rate(s, b[0]!.id, 3, "", 100, "", now);
  const due = (deck: string) =>
    plan(s, "reading", deck, new Date("2027-12-15")).due.map((i) => i.word);
  expect(due("A")).toEqual(["猫", "犬"]);
  expect(due("B")).toEqual(["犬", "鳥"]);
  expect(due("")).toEqual(["猫", "犬", "鳥"]);
});
it("重练只看本模式最后有效评分，撤销还原，提前练习不改变到期筛选", () => {
  const s = setup(),
    i = s.items[0]!;
  i.also = ["共享"];
  s.decks.push("共享");
  rate(s, i.id, 1, "", 100, "", now);
  expect(plan(s, "reading", "共享", now).forgotten).toEqual([i]);
  expect(plan(s, "reading", "", now).due).toEqual([]);
  expect(plan(s, "meaning").forgotten).toEqual([]);
  begin(s, "reading", [i]);
  s.session!.retraining = true;
  const due = forecast(s, now);
  expect(s.reviews).toHaveLength(1);
  rate(s, i.id, 2, "", 100, "", now);
  expect(s.reviews[1]!.after.due).toBe(due[1]!.toISOString());
  expect(restore(JSON.parse(JSON.stringify(s))).reviews[1]!.retraining).toBe(
    true,
  );
  expect(plan(s, "reading").forgotten).toEqual([]);
  expect(plan(s, "reading").difficult).toEqual([i]);
  undo(s);
  expect(plan(s, "reading").forgotten).toEqual([i]);
  i.archived = true;
  expect(plan(s, "reading").forgotten).toEqual([]);
});
it("跨日、四档调度、重复事件、独立卡和撤销审计", () => {
  for (const g of [1, 2, 3, 4] as const) {
    const s = setup(),
      id = s.items[0]!.id,
      event = crypto.randomUUID();
    const due = forecast(s, now);
    rate(s, id, g, "", 300, "", now, event);
    expect(s.reviews[0]!.after.due).toBe(due[g - 1]!.toISOString());
    rate(s, id, g, "", 300, "", now, event);
    expect(s.reviews).toHaveLength(1);
    expect(s.reviews[0]?.response).toBeNull();
    expect(day(now)).toBe("2026-12-16");
    expect(plan(s, "reading", "", now).newItems).toHaveLength(0);
    expect(plan(s, "meaning", "", now).newItems).toHaveLength(1);
    expect(report(s, "2026-12-16", "2026-12-16").reviews).toHaveLength(1);
    expect(restore(JSON.parse(JSON.stringify(s)))).toEqual(s);
    undo(s);
    expect(active(s)).toHaveLength(0);
    expect(s.reviews).toHaveLength(1);
    expect(s.session?.queue).toEqual([id]);
  }
});
it("导入保留 UUID，拒绝重复与损坏引用", () => {
  const s = setup();
  expect(preview(JSON.stringify(s.items), s, "x").errors).toHaveLength(1);
  expect(() => restore({ ...s, items: [] })).toThrow();
});
it("刷新恢复、账号隔离与并发拒绝", async () => {
  const db = new LearningDatabase(crypto.randomUUID()),
    scope = { userId: "a", serverId: "local" };
  try {
    const s = setup();
    await save(db, scope, 0, s);
    expect((await read(db, scope)).payload).toEqual(s);
    expect((await read(db, { ...scope, userId: "b" })).payload.items).toEqual(
      [],
    );
    await expect(save(db, scope, 0, s)).rejects.toThrow("其他窗口");
    const session = s.session!;
    const draft = {
      itemId: session.queue[0]!,
      original: "許可",
      shown: false,
      response: "きょ",
      errorType: "",
      picked: [],
      hints: 0,
      elapsed: 100,
      preview: false,
      prepared: false,
    };
    expect(await saveAnswer(db, scope, 1, session.id, draft)).toBe(true);
    const row = await read(db, scope);
    expect(row.answerDraft).toEqual(draft);
    expect(row.payload).toEqual(s);
    expect(
      (await read(db, { ...scope, userId: "b" })).answerDraft,
    ).toBeUndefined();
    rate(s, draft.itemId, 3, "きょか", 200);
    await save(db, scope, 1, s);
    expect(await saveAnswer(db, scope, 1, session.id, draft)).toBe(false);
    expect((await read(db, scope)).answerDraft).toBeUndefined();
  } finally {
    await db.delete();
  }
});
