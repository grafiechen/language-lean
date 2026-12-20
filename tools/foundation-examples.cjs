// 只读已导入的辞书快照，按词条、义项、例句三级 ID 连接中文译文。
const fs = require("fs"),
  z = require("zlib"),
  csv = require("../frontend/node_modules/papaparse");
const dir = "frontend/src/features/mobile/";
const rows = require("../" + dir + "foundation.json");
const ids = new Set(rows.map((i) => i.sourceId.split("/")[0]));
function read(name, accept) {
  const lines = z
    .gunzipSync(
      fs.readFileSync(
        "data/" + name + "/generated/" + name + "-examples.sql.gz",
      ),
    )
    .toString()
    .split("\n");
  for (const line of lines)
    if (ids.has(line.slice(0, 36))) {
      const [id, , , body] = csv.parse(line, { delimiter: "," }).data[0];
      accept(id, JSON.parse(body));
    }
}
const zh = {},
  out = {};
read("jitendex", (_, data) => Object.assign(zh, data));
read("jmdict", (id, data) => {
  for (const s of data.senses) {
    const key = id + "/" + s.id;
    const e = s.examples
      .filter(
        (e) =>
          zh[e.id]?.["zh-Hans"] &&
          e.text.length <= 38 &&
          !/[殺死銃戦犯殴暴淫自殺]|トム|メアリー/.test(e.text),
      )
      .sort((a, b) => a.text.length - b.text.length)[0];
    if (e)
      out[key] = {
        ja: e.text,
        zh: zh[e.id]["zh-Hans"].text,
        by: e.attribution,
      };
  }
});
const result = {};
for (const r of rows) if (out[r.sourceId]) result[r.sourceId] = out[r.sourceId];
const manual = require("../data/foundation/sentences.json");
const sentences = [];
const overrides = new Set();
for (const { id, refs, ja, zh: translation, kana } of manual) {
  for (const key of refs) {
    if (!rows.some((r) => r.sourceId === key) || overrides.has(key))
      throw Error(key);
    overrides.add(key);
    result[key] = { ja, zh: translation, kana };
  }
  if (kana)
    sentences.push({ id, word: ja, meaning: translation, reading: kana });
}
if (Object.keys(result).length !== rows.length) throw Error("未覆盖全部义项");
// 读音按完整原文绑定，例句换掉后不能沿用旧假名。
const readings = {...require("../data/foundation/extra-readings.json"),...require("../data/foundation/n54-readings.json")};
for (const row of rows) {
  const example = result[row.sourceId];
  const reading = readings[example.ja];
  if (reading) example.kana = reading.kana;
  else if (!example.kana)
    throw Error("需核对新例句读音：" + example.ja);
}
fs.writeFileSync(
  dir + "foundation-examples.json",
  JSON.stringify({ examples: result, sentences }),
);
for (let n = 0; n <= 6; n++) {
  const group = rows.filter((i) => i.groups.includes(n));
  const missing = group.filter((i) => !result[i.sourceId]);
  console.log(n, group.length, missing.length);
  if (n === 0) console.log(missing.map((i) => i.word).join(" "));
}
console.log(Object.keys(result).length);
