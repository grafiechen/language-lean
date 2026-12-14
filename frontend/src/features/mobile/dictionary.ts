import type { PublicEntry } from "../dictionary/types";
import { localize, languageName } from "../dictionary/translations";
import type { Item } from "./study";
/** 仅复制用户选择的已发布义项及例句，保留原文和译文的独立署名。 */
export function candidates(
  entry: PublicEntry,
  deck: string,
  native = "zh-Hans",
): Item[] {
  const c = entry.content;
  if (!c || entry.status !== "PUBLISHED" || entry.languageCode !== "ja")
    return [];
  const sentences = new Map<string, Item>();
  const words = c.senses.map((s): Item => {
    const t = localize(
      s.gloss,
      s.glossLanguage,
      s.translations,
      native,
      c.sourceName,
    );
    const credits = new Set([
      c.sourceName,
      c.license,
      "版本 " + entry.currentRevision,
    ]);
    function credit(
      a?: {
        sourceName: string;
        license: string;
        author?: string;
        sourceUrl?: string;
      } | null,
    ) {
      if (a)
        credits.add(
          [a.sourceName, a.license, a.author, a.sourceUrl]
            .filter(Boolean)
            .join(" "),
        );
    }
    credit(t.attribution);
    const example = s.examples
      .map((e) => {
        const tr = localize(
          e.translation,
          e.translationLanguage,
          e.translations,
          native,
          c.sourceName,
        );
        credit(e.attribution);
        credit(tr.attribution);
        // 例句可独立收藏。没有译文时保留空白，交由用户填写后再保存。
        sentences.set(e.id, {
          id: crypto.randomUUID(),
          kind: "sentence",
          deck,
          word: e.text,
          reading: /^[ぁ-ヿ、。！？ 　ー]+$/u.test(e.pronunciationText || "")
            ? e.pronunciationText
            : "",
          meaning: tr.text,
          notes:
            "关联词汇：" + entry.written + " · " + languageName(tr.language),
          sourceId: entry.id + "/example/" + e.id,
          source: [...credits].join(" · "),
          tags: "辞书例句",
          example: "",
          level: "",
          archived: false,
        });
        return (
          e.text +
          (tr.text ? " · " + languageName(tr.language) + " " + tr.text : "")
        );
      })
      .join("\n");
    return {
      id: crypto.randomUUID(),
      kind: "word",
      deck,
      word: entry.written,
      reading: c.readings[0]?.reading ?? "",
      meaning: t.text,
      tags: s.partOfSpeech,
      notes: languageName(t.language),
      example,
      source: [...credits].join(" · "),
      sourceId: entry.id + "/" + s.id,
      level: "",
      archived: false,
    };
  });
  return [...words, ...sentences.values()];
}
