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
