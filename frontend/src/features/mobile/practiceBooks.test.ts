import { it, expect } from "vitest";
import { practiceBooks } from "./practiceBooks";
import { foundationItems, selection, keepRound } from "./foundation";
import { fresh, item, plan } from "./study";
import { splitSentence, shuffle } from "./puzzle";
it("共用练习可独立开练，浏览不保存，重复开练复用卡片", () => {
  const s = fresh(),
    ids = new Set<string>();
  let count = 0;
  for (const b of practiceBooks) {
    const seeds = selection([b.key]).seeds;
    const items = foundationItems(s, seeds);
    for (const m of b.modes)
      expect(plan({ ...s, items }, m, "").newItems.length).toBeGreaterThan(0);
    for (const i of items) {
      item.parse(i);
      ids.add(i.id);
      if (i.kind !== "sentence") continue;
      count++;
      for (const split of [i.basicSplit, i.segmentation, i.advancedSplit]) {
        expect(split).toBeTruthy();
        const parts = splitSentence(i.word, split);
        expect(parts.map((x) => x.value).join("")).toBe(i.word);
        expect(
          shuffle(parts)
            .map((x) => x.value)
            .join(""),
        ).not.toBe(i.word);
        if (i.word.includes("書いてください"))
          expect(parts.map((x) => x.value)).toContain("書いてください。");
      }
    }
  }
  expect(ids.size).toBe(1070);
  expect(count).toBe(205);
  expect(s.items).toHaveLength(0);
  const seeds = selection([13]).seeds;
  keepRound(s, foundationItems(s, seeds).slice(0, 1));
  expect(foundationItems(s, seeds)[0]).toBe(s.items[0]);
});
import { transitivity } from "./transitivity";
import { rows } from "./foundation";
it("全形态每词45题，特殊动词与缩约答案", () => {
  const cards = practiceBooks.find((b) => b.label === "动词·全形态")!.items;
  expect(cards).toHaveLength(675);
  for (const tag of new Set(cards.map((i) => i.tags)))
    expect(cards.filter((i) => i.tags === tag)).toHaveLength(15);
  const answer = (target: string) =>
    cards.find((i) => i.meaning.endsWith(target))!;
  expect(answer("（来る）→ 使役被动形礼貌过去否定").word).toBe(
    "こさせられませんでした",
  );
  expect(answer("（する）→ 可能形").word).toBe("できる");
  expect(answer("（読む）→ 使役被动形").notes).toContain("よまされる");
});
it("自他按义项或表记和读音显示，未知不猜", () => {
  const label = (word: string, reading: string) =>
    transitivity({ word, reading, kind: "word", sourceId: "" });
  expect(label("開く", "あく")).toBe("自动词");
  expect(label("開く", "ひらく")).toBe("");
  expect(label("開ける", "あける")).toBe("他动词");
  expect(label("閉じる", "とじる")).toBe("自他两用");
  expect(
    rows.filter((i) => transitivity({ ...i, kind: "word" })).length,
  ).toBeGreaterThan(700);
});
