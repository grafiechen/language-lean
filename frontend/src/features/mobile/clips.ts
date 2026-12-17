import { z } from "zod";
import type { Item } from "./study";
import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import type { AccountScope } from "../../core/reviews";

export const voice = "ja-JP-NanamiNeural";
export const profile = voice + "-v1";
export type ExamplePreferences = {
  accountKey: string;
  source: string;
  sentences: Record<string, string>;
};
/** 以日语原文匹配，编辑译文或调整例句顺序不会改变选择。 */
export function preferredExample(i: Item, prefs?: ExamplePreferences) {
  const rows = examples(i);
  const saved = prefs?.sentences[i.id];
  return saved && rows.includes(saved) ? saved : rows[0];
}
/** 同一设备的多个窗口只修改当前字段，注销后不得重新写入。 */
export function setExamplePreference(
  db: LearningDatabase,
  scope: AccountScope,
  value: string,
  itemId?: string,
) {
  return db.transaction("rw", db.examplePreferences, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    const key = accountKey(scope);
    const prefs: ExamplePreferences = (await db.examplePreferences.get(
      key,
    )) ?? { accountKey: key, source: "auto", sentences: {} };
    if (itemId) prefs.sentences[itemId] = value;
    else prefs.source = value;
    await db.examplePreferences.put(prefs);
    return prefs;
  });
}
const hex = z.string().regex(/^[0-9a-f]{64}$/);
const metadata = z.object({
  schema: z.literal("jp-audio-pack-1"),
  profile: z.literal(profile),
  clips: z
    .array(
      z.object({ id: hex, sha256: hex, bytes: z.int().min(1000).max(4194304) }),
    )
    .min(1)
    .max(1000),
});
export const spoken = (i: Item) =>
  (i.kind === "word" ? i.reading.trim() || i.word : i.word).trim();
/** 辞书例句每行一条，分隔符右侧是翻译。手工录入也沿用此格式。 */
import {exampleText} from "./commonSentences"
export const examples = (i: Item) =>
  exampleText(i)
    .split(/\r?\n/)
    .map((line) => line.split(" · ")[0]!.trim())
    .filter(Boolean);
async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
/** 与旧版离线词库共享声音指纹。同一文本可以同时用于多张卡片。 */
export async function planAudio(items: Item[]) {
  const unique = new Map<
    string,
    { wordId: string; kind: string; word: string }[]
  >();
  function include(text: string, i: Item, kind: string) {
    if (!text) return;
    if (!unique.has(text)) unique.set(text, []);
    unique.get(text)!.push({ wordId: i.id, word: i.word, kind });
  }
  for (const i of items)
    if (!i.archived) {
      include(spoken(i), i, i.kind);
      for (const sample of examples(i)) include(sample, i, "example");
    }
  const clips: {
    id: string;
    text: string;
    refs: { wordId: string; kind: string; word: string }[];
  }[] = [];
  const rows = [...unique];
  for (let n = 0; n < rows.length; n += 64)
    clips.push(
      ...(await Promise.all(
        rows.slice(n, n + 64).map(async ([text, refs]) => ({
          text,
          refs,
          id: await digest(new TextEncoder().encode(profile + "\n" + text)),
        })),
      )),
    );
  return { schema: "jp-audio-plan-1", profile, voice, clips };
}
/** 只读取脚本生成的无压缩 ZIP。所有内容校验后在单个事务内保存，错误不会留下半包。 */
export async function importClips(
  db: LearningDatabase,
  scope: AccountScope,
  items: Item[],
  file: Blob,
  progress: (done: number, total: number) => void,
) {
  if (!file.size || file.size > 32 * 1024 * 1024)
    throw Error("音频包为空或超过 32 MiB，请使用脚本分包");
  const { ZipReader, BlobReader, Uint8ArrayWriter } =
    await import("@zip.js/zip.js");
  const reader = new ZipReader(new BlobReader(file), {
    useWebWorkers: false,
    checkSignature: true,
  });
  const key = accountKey(scope);
  try {
    const files = new Map<string, import("@zip.js/zip.js").FileEntry>();
    for await (const f of reader.getEntriesGenerator()) {
      if (
        files.size >= 1001 ||
        f.directory ||
        f.encrypted ||
        f.compressionMethod !== 0 ||
        f.compressedSize !== f.uncompressedSize ||
        f.uncompressedSize > 4194304 ||
        files.has(f.filename) ||
        !/^(manifest\.json|[a-f0-9]{64}\.mp3)$/.test(f.filename)
      )
        throw Error("不是有效的日语音频包");
      files.set(f.filename, f);
    }
    const manifest = files.get("manifest.json");
    if (!manifest || manifest.uncompressedSize > 300000)
      throw Error("缺少有效的音频清单");
    const data = metadata.parse(
      JSON.parse(
        new TextDecoder().decode(
          await manifest.getData(new Uint8ArrayWriter()),
        ),
      ),
    );
    if (
      files.size !== data.clips.length + 1 ||
      new Set(data.clips.map((c) => c.id)).size !== data.clips.length
    )
      throw Error("清单与音频数量不匹配");
    const lookup = new Map(
      (await planAudio(items)).clips.map((c) => [c.id, c.text]),
    );
    const rows: {
      accountKey: string;
      text: string;
      id: string;
      digest: string;
      blob: Blob;
    }[] = [];
    let done = 0;
    for (const c of data.clips) {
      const entry = files.get(c.id + ".mp3");
      if (!entry || entry.uncompressedSize !== c.bytes)
        throw Error("音频缺失或长度不匹配");
      const text = lookup.get(c.id);
      if (text) {
        const bytes = new Uint8Array(
          await entry.getData(new Uint8ArrayWriter()),
        );
        if (
          (await digest(bytes)) !== c.sha256 ||
          !(
            (bytes[0] === 255 && (bytes[1]! & 224) === 224) ||
            (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51)
          )
        )
          throw Error("MP3 已损坏，请重新打包");
        rows.push({
          accountKey: key,
          text,
          id: c.id,
          digest: c.sha256,
          blob: new Blob([bytes], { type: "audio/mpeg" }),
        });
      }
      progress(++done, data.clips.length);
    }
    if (!rows.length) throw Error("没有匹配的日语文本，请先导入对应词书");
    await db.transaction("rw", db.mobileClips, db.syncMeta, async () => {
      await requireLiveCache(db, scope);
      await db.mobileClips.bulkPut(rows);
    });
    return { matched: rows.length, skipped: data.clips.length - rows.length };
  } finally {
    await reader.close();
  }
}
