import { it, expect } from "vitest";
import { classify, table, type Kind } from "./inflection";
const form = (word: string, kind: Kind, title: string, reading = word) =>
  table({ word, kind, reading }).find((f) => f.title === title);
it("辞典类别与五段九尾，不从る推断", () => {
  expect(classify([], "帰る")).toBeUndefined();
  for (const [w, a] of Object.entries({
    帰る: "帰って",
    入る: "入って",
    走る: "走って",
    切る: "切って",
    買う: "買って",
    待つ: "待って",
    死ぬ: "死んで",
    読む: "読んで",
    遊ぶ: "遊んで",
    泳ぐ: "泳いで",
    書く: "書いて",
    話す: "話して",
    行く: "行って",
  }))
    expect(form(w, "g", "て形")?.answers).toContain(a);
  expect(form("着る", "v", "て形", "きる")?.answers).toEqual(["着て", "きて"]);
  expect(form("行く", "g", "た形", "いく")?.answers).toContain("いった");
  expect(form("ある", "g", "ない形")?.answers).toEqual(["ない"]);
  expect(form("ある", "g", "可能形")).toBeUndefined();
});
it("派生与缩约", () => {
  expect(form("話す", "g", "使役被动形")?.short).toEqual([]);
  expect(form("書く", "g", "使役被动形礼貌过去否定", "かく")?.short).toContain(
    "かかされませんでした",
  );
  expect(form("食べる", "v", "可能形礼貌否定")?.answers).toContain(
    "食べられません",
  );
  expect(form("する", "s", "可能形")?.answers).toContain("できる");
  expect(form("来る", "k", "命令形", "くる")?.answers).toEqual([
    "来い",
    "こい",
  ]);
  expect(form("来る", "k", "使役被动形", "くる")?.answers).toContain(
    "こさせられる",
  );
});
it("形容词与判断接续", () => {
  expect(form("いい", "i", "过去否定")?.answers).toContain("よくなかった");
  expect(form("かっこいい", "i", "连接")?.answers).toContain("かっこよくて");
  expect(form("かわいい", "i", "副词")?.answers).toContain("かわいく");
  expect(form("静か", "na", "名词修饰")?.answers).toContain("静かな");
  expect(form("学生", "n", "礼貌过去否定")?.answers).toContain(
    "学生ではありませんでした",
  );
});
