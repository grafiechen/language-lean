import { table, type Kind } from "./inflection";
import raw from "./practice-books.json?raw";
import { choices, type Item, type Mode } from "./study";

// 路由编号固定，新增书目只追加。卡片 UUID 随数据发布，修订文案时保留。
export const practiceBooks = [
  "N5常用句",
  "N4常用句",
  "N3常用句",
  "N2常用句",
  "N1常用句",
  "工作常用句",
  "日常常用句",
  "动词·全形态",
  "い形容词·常用",
  "な形容词·常用",
  ...Array.from({ length: 6 }, (_, i) => "动词与短句·第" + (i + 1) + "周"),
].map((label, i) => ({
  label,
  key: 8 + i,
  items: [] as Item[],
  modes: [] as Mode[],
}));
type Row = Pick<
  Item,
  "id" | "deck" | "word" | "kind" | "meaning" | "tags" | "notes"
> &
  Partial<
    Pick<
      Item,
      "reading" | "example" | "segmentation" | "basicSplit" | "advancedSplit"
    >
  > & { modes: Mode[]; verbKind?: Kind };
const verbKinds = new Map<string, Kind>();
for (const { modes, verbKind, ...row } of JSON.parse(raw) as Row[]) {
  if (verbKind) verbKinds.set(row.id, verbKind);
  const book = practiceBooks.find((b) => b.label === row.deck)!;
  book.items.push({
    ...row,
    reading: row.reading ?? "",
    example: row.example ?? "",
    source: "Language Learn · 自编练习",
    sourceId: "practice/" + row.id,
    archived: false,
    level: row.deck.match(/^N[1-5]/)?.[0] ?? "",
    disabledModes: choices.filter((m) => !modes.includes(m)),
  });
  for (const m of modes) if (!book.modes.includes(m)) book.modes.push(m);
}

const verbs = practiceBooks.find((b) => b.label === "动词·全形态")!;
const firstWeek = practiceBooks.find((b) => b.label === "动词与短句·第1周")!;

// 保留旧四形的 ID 和顺序。追加题目按形态交错，每个动词先轮到一次。
const additions: Item[][] = [];
for (const v of firstWeek.items.filter((i) => i.kind === "word")) {
  const kind = verbKinds.get(v.id)!;
  const prefix = v.meaning + "（" + v.word + "）→ ";
  const seed = verbs.items.find((i) => i.meaning === prefix + "ます形")!;
  for (const [n, f] of table({
    word: v.word,
    reading: v.reading,
    kind,
  }).entries()) {
    if (
      f.title === "动词分类" ||
      verbs.items.some((i) => i.meaning === prefix + f.title)
    )
      continue;
    const id = seed.id.slice(0, -4) + n.toString(16).padStart(4, "0");
    const variants = [...f.answers, ...f.short].filter((x) =>
      /^[ぁ-ゖ]+$/u.test(x),
    );
    (additions[n] ??= []).push({
      ...seed,
      id,
      sourceId: "practice/" + id,
      word: variants[0]!,
      meaning: prefix + f.title,
      tags: f.title,
      notes: [seed.notes, ...variants.slice(1)].join(" · "),
    });
  }
}
verbs.items.push(...additions.flat());
