import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import worker from "../worker";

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
