import { foundationItems, rows } from "./foundation";
import {
  active,
  booksOf,
  bookIdentity,
  remapBook,
  canActivate,
  eligible,
  item,
  type Study,
  type Item,
} from "./study";
import { catalog } from "./conjugation";
import { normalize, table } from "./inflection";
import type { Direction, Question } from "./assessmentSchema";
const alternates = new Map(rows.map((i) => [i.sourceId, i.alt]));
/** 与共用词单学习采用同一套义项与个人条目映射，不写入未学卡。 */
export function available(s: Study) {
  const words = new Map<string, Item>();
  for (const i of [...foundationItems(s, rows), ...s.items])
    if (i.kind === "word" && !i.archived) words.set(i.id, i);
  return [...words.values()];
}
export function destination(s: Study) {
  const key = s.lookup?.key;
  return key ? s.decks.find((d) => bookIdentity(s, d).key === key) : s.decks[0];
}
export function configureLookup(s: Study, name: string, auto: boolean) {
  if (!s.decks.includes(name)) throw Error("请先选择词单");
  s.lookup = { key: bookIdentity(s, name).key, auto };
}
export type Addition = { id: string; key: string; name: string };
export function collect(s: Study, selected: Item, name: string) {
  if (
    !s.decks.includes(name) ||
    selected.kind !== "word" ||
    !selected.meaning.trim()
  )
    throw Error("请核对义项和目标词单");
  // 辞书和基础词单可能采用不同的表记，以义项为准。
  const source = selected.sourceId;
  const seed = source && rows.find((r) => r.sourceId === source);
  const base = seed ? foundationItems(s, [seed])[0]! : selected;
  let i = s.items.find((x) =>
    source ? x.sourceId === source : x.id === base.id,
  );
  if (!i)
    i = s.items.find(
      (x) =>
        x.kind === "word" &&
        !x.sourceId &&
        x.word === base.word &&
        x.reading === base.reading &&
        x.meaning === base.meaning,
    );
  if (i?.archived) throw Error("词条已归档，请先恢复");
  if (i) {
    if (booksOf(i).includes(name)) return null;
    i.also = [...(i.also ?? []), name];
  } else {
    if (s.items.some((x) => x.id === base.id))
      throw Error("条目标识冲突，请重新查询");
    i = item.parse({ ...base, deck: name, also: [] });
    s.items.push(i);
  }
  return { id: i.id, key: bookIdentity(s, name).key, name };
}
export function undoAddition(s: Study, a: Addition) {
  const i = s.items.find((x) => x.id === a.id),
    name = s.decks.find((d) => bookIdentity(s, d).key === a.key);
  if (!i || !name || !booksOf(i).includes(name)) throw Error("该归属已变更");
  let fallback = "未分类";
  if (fallback === name) fallback = "未分类词条";
  if (booksOf(i).length === 1 && !s.decks.includes(fallback))
    s.decks.push(fallback);
  remapBook(i, name, undefined, fallback);
}
export function glossScore(gloss: string, key: string) {
  if (!gloss.includes(key)) return 0;
  if (gloss === key) return 90;
  if (gloss.split(/[;；,，、。/]/).some((s) => s.trim() === key)) return 88;
  return gloss.startsWith(key) ? 82 : 65 - Math.min(10, gloss.indexOf(key));
}
function readings(i: Item) {
  return [i.reading, ...(alternates.get(i.sourceId) ?? [])]
    .filter(Boolean)
    .map(normalize);
}
export function relevance(i: Item, key: string) {
  const w = normalize(i.word),
    r = readings(i);
  if (w === key) return 110;
  if (r.includes(key)) return 105;
  return Math.max(
    glossScore(normalize(i.meaning), key),
    [w, ...r].some((x) => x.startsWith(key))
      ? 76
      : [w, ...r].some((x) => x.includes(key))
        ? 67
        : 0,
  );
}
/** 反查沿用训练的词性与例外表，不把共享尾缀当成唯一答案。 */
export function localMatches(s: Study, input: string) {
  const key = normalize(input);
  if (!key) return [];
  const lemmas = new Set<string>();
  if (/[ぁ-ゖ]$/.test(key)) {
    for (const entry of catalog(s)) {
      if (
        ![entry.word, entry.reading].some((x) => normalize(x)[0] === key[0]) &&
        entry.kind !== "k" &&
        entry.kind !== "s" &&
        entry.word !== "ある" &&
        entry.word !== "いい"
      )
        continue;
      if (
        table(entry, true).some(
          (f) =>
            f.title !== "动词分类" &&
            [...f.answers, ...f.short].some((v) => normalize(v) === key),
        )
      )
        lemmas.add(entry.sourceId || entry.id);
    }
  }
  return available(s)
    .map((i) => ({
      i,
      score: Math.max(
        relevance(i, key),
        lemmas.has(i.sourceId || i.id) ? 100 : 0,
      ),
    }))
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score || a.i.word.length - b.i.word.length);
}
export type FocusLine = {
  text: string;
  options: Item[];
  selected: string;
  unsupported: boolean;
};
export function supported(i: Item, mode: Direction) {
  return (
    eligible(i, mode) &&
    canActivate(i, mode) &&
    !!i.word.trim() &&
    (mode !== "listening" || !!i.reading.trim())
  );
}
export function matchLines(
  s: Study,
  text: string,
  mode: Direction,
): FocusLine[] {
  const keys = new Set(text.split(/\r?\n/).map(normalize).filter(Boolean));
  const map = new Map<string, Item[]>();
  for (const i of available(s))
    for (const k of new Set([normalize(i.word), ...readings(i)])) {
      if (keys.has(k)) {
        const list = map.get(k) ?? [];
        list.push(i);
        map.set(k, list);
      }
    }
  return [...keys].map((text) => {
    const options = map.get(text) ?? [],
      unsupported =
        !!options.length && !options.some((i) => supported(i, mode));
    return {
      text,
      options,
      unsupported,
      selected: options.length === 1 && !unsupported ? options[0]!.id : "",
    };
  });
}
export function focusQuestions(s: Study, lines: FocusLine[], mode: Direction) {
  const known = new Set(active(s).map((e) => e.wordId));
  const selected = new Map<string, Question>();
  for (const line of lines) {
    const i = line.options.find((x) => x.id === line.selected);
    if (!i || !supported(i, mode) || selected.has(i.id)) continue;
    selected.set(i.id, {
      id: crypto.randomUUID(),
      entryId: i.id,
      mode,
      word: i.word,
      reading: i.reading,
      meaning: i.meaning,
      lastReviewed: null,
      learned: known.has(i.id),
      anchor: false,
      bucket: "重点复测",
    });
  }
  return [...selected.values()];
}
export function mergeFocus(target: Question[], items: Question[]) {
  const keys = new Set(target.map((i) => i.entryId + ":" + i.mode));
  for (const q of items) {
    const key = q.entryId + ":" + q.mode;
    if (!keys.has(key)) {
      target.push({ ...q });
      keys.add(key);
    }
  }
}
