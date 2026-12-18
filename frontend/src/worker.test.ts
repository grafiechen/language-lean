import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../worker";
import blocks from "./features/mobile/foundation-audio.json";

it("全部 N5/N4 分包首次校验入桶，再访问只读 R2；预览及故障保留静态下载", async () => {
  const stored = new Map<string, ArrayBuffer>();
  let downloads = 0;
  const ASSETS = {
    async fetch(request: Request) {
      downloads++;
      const path = new URL(request.url).pathname;
      return new Response(new Uint8Array(readFileSync("public" + path)));
    },
  };
  const NANAMI_AUDIO = {
    async get(key: string) {
      const file = stored.get(key);
      return file ? { arrayBuffer: async () => file } : null;
    },
    async put(key: string, bytes: ArrayBuffer) {
      expect(stored.has(key)).toBe(false);
      stored.set(key, bytes);
    },
  };
  const request = (hash: string) =>
    new Request("https://example.org/n54/" + hash + ".bin");
  const env = { ASSETS, NANAMI_AUDIO };
  expect((await worker.fetch(request("0".repeat(64)), env)).status).toBe(404);
  for (const { hash } of blocks) {
    for (let i = 0; i < 2; i++) {
      const response = await worker.fetch(request(hash), env);
      expect(response.headers.get("X-Audio-Source")).toBe("r2");
      expect(response.headers.get("Content-Type")).toBe(
        "application/octet-stream",
      );
      expect((await response.arrayBuffer()).byteLength).toBe(
        stored.get("n54/" + hash + ".bin")?.byteLength,
      );
    }
  }
  expect(downloads).toBe(blocks.length);
  expect(stored.size).toBe(blocks.length);
  for (const bucket of [
    undefined,
    {
      ...NANAMI_AUDIO,
      async get() {
        throw Error("offline");
      },
    },
  ]) {
    const res = await worker.fetch(request(blocks[0]!.hash), {
      ASSETS,
      NANAMI_AUDIO: bucket,
    });
    expect(res.headers.get("X-Audio-Source")).toBe("assets");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  }
});

it("私有桶只接收固定试听文件一次，支持 Safari 的 Range，拒绝用户上传与任意路径", async () => {
  const asset = readFileSync("public/nanami-n5.mp3");
  let writes = 0;
  const files = new Map<string, ArrayBuffer>();
  const env = {
    ASSETS: {
      async fetch(r: Request) {
        expect(new URL(r.url).pathname).toBe("/nanami-n5.mp3");
        return new Response(new Uint8Array(asset));
      },
    },
    NANAMI_AUDIO: {
      async get(k: string) {
        const b = files.get(k);
        return b ? { arrayBuffer: async () => b } : null;
      },
      async put(k: string, bytes: ArrayBuffer, opt: { onlyIf: Headers }) {
        expect(opt.onlyIf.get("If-None-Match")).toBe("*");
        files.set(k, bytes);
        writes++;
      },
    },
  };
  const url = "https://example.org/listen/nanami-n5.mp3";
  expect(
    (await worker.fetch(new Request(url, { method: "PUT" }), env)).status,
  ).toBe(405);
  expect((await worker.fetch(new Request(url + "x"), env)).status).toBe(404);
  expect(
    (
      await worker.fetch(new Request(url), {
        ...env,
        ASSETS: { fetch: async () => new Response("not an mp3") },
      })
    ).status,
  ).toBe(503);
  expect(writes).toBe(0);
  const result = await worker.fetch(new Request(url), env);
  expect(Buffer.from(await result.arrayBuffer()).equals(asset)).toBe(true);
  const range = await worker.fetch(
    new Request(url, { headers: { Range: "bytes=0-1" } }),
    env,
  );
  expect(range.status).toBe(206);
  expect(range.headers.get("Content-Range")).toBe("bytes 0-1/" + asset.length);
  expect((await range.arrayBuffer()).byteLength).toBe(2);
  expect(writes).toBe(1);
});
