import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { LearningDatabase } from "../../platform/web/database";
import { historyFor, discardRecording, keepRecording } from "./recordings";
import { fresh, preview, plan, choices, restore } from "./study";
it("录音历史分账号与片段隔离，其他账户不能删除", async () => {
  const db = new LearningDatabase(crypto.randomUUID()),
    a = { userId: "a", serverId: "local" },
    b = { ...a, userId: "b" };
  try {
    await keepRecording(db, a, "sentence", new Blob(["audio"]));
    const [r] = await historyFor(db, a, "sentence");
    expect(r?.bytes.byteLength).toBe(5);
    expect(await historyFor(db, b, "sentence")).toEqual([]);
    expect(await historyFor(db, a, "podcast")).toEqual([]);
    await discardRecording(db, b, r!.eventId);
    expect(await historyFor(db, a, "sentence")).toHaveLength(1);
    await discardRecording(db, a, r!.eventId);
    expect(await historyFor(db, a, "sentence")).toEqual([]);
  } finally {
    await db.delete();
  }
});
it("缺译文句子作为草稿保存，补全后才加入指定模式", () => {
  const s = fresh();
  const result = preview(
    JSON.stringify([
      { kind: "sentence", word: "雨だ。", modes: ["compose"] },
      { word: "雨" },
    ]),
    s,
    s.decks[0]!,
  );
  expect(result.errors).toHaveLength(1);
  s.items = result.accepted;
  const next = restore(s);
  expect(choices.every((m) => !plan(next, m).unseen)).toBe(true);
  next.items[0]!.meaning = "下雨了";
  expect(plan(next, "compose").unseen).toBe(1);
  expect(plan(next, "translate").unseen).toBe(0);
});
