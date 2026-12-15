import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { LearningDatabase } from "../../platform/web/database";
import { fresh, preview, begin, rate, undo } from "./study";
import {
  savedPractice,
  storePractice,
  removePractice,
  weakTopic,
} from "./practiceArchive";
it("错题预览仅提取最近未掌握的词句，不带原作答和个人备注", () => {
  const s = fresh();
  s.items = preview(
    "word,reading,meaning,notes\n許可,きょか,许可,private",
    s,
    s.decks[0]!,
  ).accepted;
  const id = s.items[0]!.id;
  begin(s, "reading", s.items);
  rate(s, id, 1, "secret", 10);
  expect(weakTopic(s)).toContain("許可");
  expect(weakTopic(s)).not.toMatch(/private|secret/);
  begin(s, "reading", s.items);
  rate(s, id, 3, "", 10);
  expect(weakTopic(s)).toBe("");
  undo(s);
  expect(weakTopic(s)).toContain("許可");
});
it("同机不同账号不能读写对方复盘", async () => {
  const db = new LearningDatabase(crypto.randomUUID()),
    a = { serverId: "test", userId: "a" },
    b = { ...a, userId: "b" };
  try {
    await storePractice(db, a, {
      title: "会话",
      kind: "manual",
      content: "{}",
      at: new Date().toISOString(),
      eventId: "1",
    });
    expect(await savedPractice(db, b)).toEqual([]);
    await removePractice(db, b, "1");
    expect(await savedPractice(db, a)).toHaveLength(1);
    await removePractice(db, a, "1");
    expect(await savedPractice(db, a)).toHaveLength(0);
  } finally {
    await db.delete();
  }
});
