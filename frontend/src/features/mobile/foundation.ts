import raw from "./foundation.json?raw";
import { booksOf, type Study, type Item } from "./study";

/** 来源为当前仓库辞典快照。sourceId 与手动收藏使用的「词条 UUID/义项 UUID」一致。 */
type Seed = Pick<
  Item,
  "id" | "sourceId" | "word" | "reading" | "meaning" | "level"
> & {
  groups: number[];
  topics: string[];
  alt: string[];
  edited: boolean;
};
export const names = [
  "N5 常用词",
  "N4 常用词",
  "N3 常用词",
  "日常生活",
  "高频纯假名",
  "副词与拟声拟态",
  "日本 IT 工作",
];
const rows: Seed[] = JSON.parse(raw);
export const sizes = names.map(
  (_, n) => rows.filter((r) => r.groups.includes(n)).length,
);
const short = ["N5", "N4", "N3", "生活", "假名", "副词拟态", "IT"];
export const route = [0, 1, 2, 3];

/** 一个义项只出现一次。按级别推进，生活补充每三词穿插一次；其他专项轮流取词。 */
export function selection(input: number[]) {
  const groups = names.map((_, n) => n).filter((n) => input.includes(n));
  if (!groups.length) throw Error("请选择至少一本词单");
  const picked = new Map<string, Seed>();
  const take = (r: Seed) => picked.set(r.sourceId, r);
  const core = groups.filter((i) => i < 3);
  const main = core.flatMap((i) => rows.filter((r) => r.groups.includes(i)));
  const life = groups.includes(3)
    ? rows.filter(
        (r) => r.groups.includes(3) && !r.groups.some((g) => core.includes(g)),
      )
    : [];
  const streams: Seed[][] = [];
  if (main.length) {
    const queue: Seed[] = [];
    let next = 0;
    for (const [n, r] of main.entries()) {
      queue.push(r);
      if (n % 3 === 2 && next < life.length) queue.push(life[next++]!);
    }
    streams.push(queue.concat(life.slice(next)));
  } else if (life.length) streams.push(life);
  for (const i of groups.filter((n) => n > 3))
    streams.push(
      rows.filter(
        (r) =>
          r.groups.includes(i) &&
          !r.groups.some((g) => groups.includes(g) && g < i),
      ),
    );
  for (let index = 0; streams.some((q) => index < q.length); index++)
    for (const q of streams) if (q[index]) take(q[index]!);
  const label =
    groups.length === 1
      ? names[groups[0]!]!
      : "基础混学 · " + groups.map((g) => short[g]).join("+");
  return { groups, label, seeds: [...picked.values()] };
}

/** 仅追加词书关联。保留用户 UUID、例句、个人译文、归档标记及全部复习历史。 */
export function addFoundation(s: Study, input: number[]) {
  const { groups, label, seeds } = selection(input);
  const ids = new Set(s.items.map((i) => i.id));
  const refs = new Map(
    s.items
      .filter((i) => i.kind === "word" && i.sourceId)
      .map((i) => [i.sourceId, i]),
  );
  const signature = (i: Pick<Item, "word" | "reading" | "meaning">) =>
    JSON.stringify([i.word, i.reading, i.meaning]);
  const personal = new Map(
    s.items
      .filter((i) => i.kind === "word" && !i.sourceId)
      .map((i) => [signature(i), i]),
  );
  let added = 0,
    reused = 0,
    linked = 0,
    archived = 0;
  for (const name of new Set([...groups.map((n) => names[n]!), label]))
    if (!s.decks.includes(name)) s.decks.push(name);
  for (const seed of seeds) {
    const { sourceId, word, reading, meaning, level } = seed;
    const decks = [
      ...new Set([
        ...groups.filter((n) => seed.groups.includes(n)).map((n) => names[n]!),
        label,
      ]),
    ];
    const existing = refs.get(sourceId) ?? personal.get(signature(seed));
    if (existing) {
      reused++;
      if (existing.archived) archived++;
      const extra = decks.filter((name) => !booksOf(existing).includes(name));
      if (extra.length) {
        existing.also = [...(existing.also ?? []), ...extra];
        linked++;
      }
      continue;
    }
    s.items.push({
      id: ids.has(seed.id) ? crypto.randomUUID() : seed.id,
      sourceId,
      word,
      reading,
      meaning,
      level,
      kind: "word",
      deck: decks[0]!,
      also: decks.slice(1),
      tags: ["日语基础", ...seed.topics].join(" "),
      example: "",
      archived: false,
      notes: seed.alt.length ? "其他读法：" + seed.alt.join("、") : "",
      source:
        "JMdict (EDRDG) 2026-09-22 · Tomoshi (Y1Z) 2026-09-02 机器译文" +
        (seed.edited ? " · 学习用编校" : "") +
        (level ? " · 参考分级 Waller / stephenmk" : "") +
        " · CC BY-SA 4.0",
    });
    added++;
  }
  return { added, reused, archived, linked, label };
}

/** 先收藏的词仍按本词单优先级进入新学队列。只排序副本，复习到期时间由原调度器决定。 */
export function inBookOrder(s: Study, name: string) {
  const single = names.indexOf(name);
  const groups =
    single >= 0
      ? [single]
      : name.startsWith("基础混学 · ")
        ? name
            .slice("基础混学 · ".length)
            .split("+")
            .map((v) => short.indexOf(v))
        : [];
  if (!groups.length || groups.includes(-1)) return s;
  const { seeds } = selection(groups);
  const order = new Map(seeds.map((r, n) => [r.sourceId, n]));
  const rank = (i: Item) => order.get(i.sourceId) ?? seeds.length;
  return { ...s, items: [...s.items].sort((a, b) => rank(a) - rank(b)) };
}
