export const difficulties = {
  basic: "基础",
  standard: "中级",
  advanced: "高级",
};
export type Difficulty = keyof typeof difficulties;
/** 本地分词只给建议。合并助词和常见词尾时不重写任何表层文字。 */
export function suggest(original: string, level: Difficulty) {
  const parts = splitSentence(original).map((x) => x.value);
  if (level === "advanced" || parts.length < 3) return parts;
  const merged: string[] = [];
  for (const piece of parts) {
    const suffix =
      /^(?:ます|ました|です|たい|ない|た|れる|られる|て|いる|ください)[。！？、]*$/u.test(
        piece,
      );
    const particle = /^(?:が|を|に|で|へ|と|も|は|の|から|まで|より)$/u.test(
      piece,
    );
    if (
      merged.length &&
      (suffix ||
        (particle && level === "basic") ||
        (/^し$/u.test(piece) && /^[一-龯]+$/u.test(merged.at(-1)!)))
    )
      merged[merged.length - 1] += piece;
    else merged.push(piece);
  }
  return merged.length > 1 ? merged : parts;
}
/** 区间以 JS 字符串偏移为准，保留标点、空白和重复词。 */
export function splitSentence(original: string, manual?: string) {
  const parts: string[] = [];
  if (manual) parts.push(...manual.split("｜"));
  else if (typeof Intl.Segmenter === "function") {
    for (const { segment } of new Intl.Segmenter("ja", {
      granularity: "word",
    }).segment(original)) {
      if (parts.length && /^[。！？、，！？\s]+$/u.test(segment))
        parts[parts.length - 1] += segment;
      else parts.push(segment);
    }
  }
  if (parts.length < 2 || parts.some((v) => !v) || parts.join("") !== original)
    return [];
  let start = 0;
  return parts.map((value, id) => {
    const from = start;
    start += value.length;
    return { id, from, end: start, value };
  });
}
/** 填空优先使用原有分词与实词，保留标点。不能提供上下文的短句不出题。 */
export function cloze(original: string, manual?: string) {
  const parts = splitSentence(original, manual);
  const terms = parts
    .map((p) => ({ ...p, text: p.value.replace(/[。！？、，\s]+$/u, "") }))
    .filter((p) => /[一-龯ぁ-ヿ]/u.test(p.text));
  if (terms.length < 2) return null;
  const part = terms.sort(
    (a, b) =>
      Number(/[一-龯ァ-ヺ]/.test(b.text)) -
        Number(/[一-龯ァ-ヺ]/.test(a.text)) || b.text.length - a.text.length,
  )[0]!;
  return {
    answer: part.text,
    prompt:
      original.slice(0, part.from) +
      "（　　）" +
      original.slice(part.from + part.text.length),
  };
}
export function shuffle(parts: ReturnType<typeof splitSentence>) {
  const out = [...parts];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  if (
    out.every((p, i) => p.value === parts[i]?.value) &&
    out.some((p) => p.value !== out[0]?.value)
  )
    out.push(out.shift()!);
  return out;
}
/** 只比文字，不把听写或输入一致度当成发音评分。 */
export function compareText(a: string, b: string) {
  const clean = (s: string) =>
    Array.from(
      s
        .normalize("NFKC")
        .replace(/[\s、。！？!?.,]/gu, "")
        .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)),
    );
  const x = clean(a),
    y = clean(b);
  const i = x.findIndex((c, i) => c !== y[i]);
  if (i < 0 && x.length === y.length) return "规范化后文字一致";
  const n = i < 0 ? x.length : i;
  return (
    "第 " +
    (n + 1) +
    " 字起不同 · 输入 " +
    (x[n] ?? "已结束") +
    " / 原文 " +
    (y[n] ?? "已结束")
  );
}
