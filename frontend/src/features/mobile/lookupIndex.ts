import { classify, normalize, table } from "./inflection";
import { glossScore } from "./wordLookup";
// 公开译文索引按需加载，不写入个人离线快照。命中后通过现有 API 重新检查发布状态。
let data: Promise<string> | undefined;
async function load(path = "/lookup-20260922.bin") {
  const response = await fetch(path, { credentials: "omit" });
  if (!response.ok || !response.body) throw Error("反查索引不可用");
  return new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).text();
}
export function reverseIds(text: string, key: string) {
  const hits: { key: string; score: number }[] = [];
  for (let at = text.indexOf(key); at !== -1;) {
    const start = text.lastIndexOf("\n", at) + 1;
    let end = text.indexOf("\n", at);
    if (end === -1) end = text.length;
    if (at >= start + 23)
      hits.push({
        key: text.slice(start, start + 22),
        score: glossScore(text.slice(start + 23, end), key),
      });
    at = text.indexOf(key, end + 1);
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, 100)
    .map((x) => {
      const hex = Array.from(atob(x.key + "=="), (c) =>
        c.charCodeAt(0).toString(16).padStart(2, "0"),
      ).join("");
      return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.*)/, "$1-$2-$3-$4-$5");
    });
}
export async function reverse(key: string) {
  if (!key || !/[\u3400-\u9fff]/.test(key)) return [];
  try {
    return reverseIds(await (data ??= load()), key);
  } catch (e) {
    data = undefined;
    throw e;
  }
}

let forms: Promise<string[]> | undefined;
/** 先按词干收窄，再用原活用引擎核对整个输入，避免把同尾词全部召回。 */
export function lemmaIds(lines: string[], key: string) {
  const ids: string[] = [];
  for (const line of lines) {
    const [written, kana, tags, id] = line.split("\t");
    if (!written || !kana || !tags || !id) continue;
    const pos = tags.split(",");
    const kind =
      classify(pos, written) ??
      (pos.includes("vs") ? "s" : pos.includes("adj-na") ? "na" : undefined);
    if (!kind) continue;
    const append = kind === "s" && !written.endsWith("する") ? "する" : "";
    const word = written + append,
      reading = kana + append;
    if (
      ![word, reading].some((v) =>
        key.startsWith(
          normalize(v).slice(0, kind === "s" || kind === "k" ? -2 : -1),
        ),
      )
    )
      continue;
    if (
      table({ word, reading, kind }, true).some(
        (f) =>
          f.title !== "动词分类" &&
          [...f.answers, ...f.short].some((v) => normalize(v) === key),
      )
    )
      ids.push(id);
  }
  return ids;
}
export async function lemmas(key: string) {
  if (key.length < 2 || !/[ぁ-ゖ]$/.test(key)) return [];
  try {
    return lemmaIds(
      await (forms ??= load("/lemmas-20260922.bin").then((v) => v.split("\n"))),
      key,
    );
  } catch (e) {
    forms = undefined;
    throw e;
  }
}
