import { it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { audioLevels, nanamiClip, downloadAudio } from "./foundationAudio";
import { sample } from "./commonSentences";
import { foundationItems, selection } from "./foundation";
import { fresh } from "./study";

afterEach(() => vi.unstubAllGlobals());

it("各共用词单每个词条均有带完整假名的例句，音频块无损且包含两个方向", () => {
  for (const [n, level] of audioLevels.entries()) {
    const texts = new Set<string>();
    for (const b of level.parts) {
      const bytes = readFileSync("public/n54/" + b.hash + ".bin");
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(b.hash);
      let pos = 0;
      for (const [text, length] of Object.entries(b.clips)) {
        if (
          texts.has(text) ||
          length < 1000 ||
          !(
            bytes[pos] === 255 ||
            bytes.toString("ascii", pos, pos + 3) === "ID3"
          )
        )
          throw Error(text);
        texts.add(text);
        pos += length;
      }
      expect(pos).toBe(bytes.length);
    }
    const items = foundationItems(fresh(), selection([n]).seeds);
    expect(items.length).toBe([637,597,729,579,506,147,197,156][n]);
    for (const i of items) {
      if(n===7){expect(texts.has(i.word)).toBe(true);continue}
const example = sample(i)!;
      expect(example.kana).toMatch(/^[ぁ-ヿ、。！？!?「」『』・…., ]+$/);
      if (!texts.has(i.reading) || !texts.has(example.ja)) throw Error(i.word);
    }
  }
});

it("拒绝损坏分块，合并并发下载；断网可用且个人文本不出站", async () => {
  const b = audioLevels[0]!.parts[0]!;
  const [first, second] = Object.keys(b.clips);
  const good = readFileSync("public/n54/" + b.hash + ".bin");
  const cache = new Map<string, Response>();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (k: string) => cache.get(k)?.clone(),
      put: async (k: string, r: Response) => cache.set(k, r),
      keys: async () =>
        Array.from(
          cache.keys(),
          (k) => new Request("https://example.test" + k),
        ),
      delete: async (k: string) => cache.delete(k),
    }),
  });
  vi.stubGlobal("navigator", { onLine: true });
  const get = vi
    .fn()
    .mockResolvedValueOnce(new Response(new Uint8Array(good.length)))
    .mockResolvedValueOnce(new Response(new Uint8Array(good)));
  vi.stubGlobal("fetch", get);
  expect(await nanamiClip("未收录的个人句子")).toBeUndefined();
  expect(get).not.toHaveBeenCalled();
  await expect(downloadAudio([b], () => {})).rejects.toThrow();
  expect(cache.size).toBe(0);
  const pair = await Promise.all([nanamiClip(first!), nanamiClip(second!)]);
  expect(get).toHaveBeenCalledTimes(2);
  expect(pair[0]?.size).toBe(b.clips[first!]);
  vi.stubGlobal("navigator", { onLine: false });
  expect((await nanamiClip(second!))?.size).toBe(b.clips[second!]);
  expect(get).toHaveBeenCalledTimes(2);
});
