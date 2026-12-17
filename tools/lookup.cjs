// 本地从公开 Tomoshi 简中义项生成反查索引。只存词条键和检索用译文，展示前重新检查发布状态。
const fs = require("node:fs"),
  z = require("node:zlib"),
  Papa = require("../frontend/node_modules/papaparse");
const lines = z
  .gunzipSync(
    fs.readFileSync("data/tomoshi/generated/tomoshi-translations.sql.gz"),
  )
  .toString()
  .split("\n");
const rows = [];
for (const line of lines) {
  if (!/^[0-9a-f-]{36},/.test(line)) continue;
  const [id, , , raw] = Papa.parse(line, { delimiter: "," }).data[0];
  const terms = Object.values(JSON.parse(raw))
    .map((t) => t["zh-Hans"]?.text)
    .filter(Boolean);
  if (terms.length)
    rows.push(
      Buffer.from(id.replaceAll("-", ""), "hex")
        .toString("base64")
        .slice(0, 22) +
        "\t" +
        terms
          .join("；")
          .normalize("NFKC")
          .replace(/[\t\r\n]/g, " "),
    );
}
const path = "frontend/public/lookup-20260922.bin";
fs.writeFileSync(path, z.gzipSync(rows.join("\n"), { level: 9 }));
console.log(rows.length, fs.statSync(path).size);

// 只索引实际导入 SQL 中的公开词条。词性来自 JMdict 原始条目，不按末尾的る推断。
const { uuid, values } = require("./jmdictKeys.cjs");
const entries = new Map();
for (const line of z
  .gunzipSync(fs.readFileSync("data/jmdict/generated/jmdict-initial.sql.gz"))
  .toString()
  .split("\n")) {
  if (line.startsWith("COPY jmdict_revision_seed")) break;
  if (/^[a-f0-9-]{36},/.test(line)) {
    const [id, word] = Papa.parse(line, { delimiter: "," }).data[0];
    entries.set(id, word);
  }
}
const verbs = [];
for (const block of z
  .gunzipSync(fs.readFileSync("data/jmdict/source/JMdict_b.gz"))
  .toString()
  .split("<entry>")
  .slice(1)) {
  const tags = values(block, "pos")
    .map((v) => v.replace(/[&;]/g, ""))
    .filter((t) => /^(v1|v5|vk|vs|adj-i|adj-na)/.test(t));
  if (!tags.length) continue;
  const id = uuid("entry:" + values(block, "ent_seq")[0] + ":0:"),
    word = entries.get(id);
  if (!word) continue;
  const reading = values(block, "reb")[0];
  if (reading)
    verbs.push([word, reading, [...new Set(tags)].join(","), id].join("\t"));
}
fs.writeFileSync(
  "frontend/public/lemmas-20260922.bin",
  z.gzipSync(verbs.join("\n"), { level: 9 }),
);
console.log(verbs.length);
