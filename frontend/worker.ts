import blocks from "./src/features/mobile/foundation-audio.json";

/** 仅允许公开清单内的资源，路径、对象键及写入内容都由构建产物确定。 */
const sample = "/listen/nanami-n5.mp3";
const digest =
  "d634d8f345223be44cccd7bd3250ecf51a68667926dc1e6444c74cc757d39707";
type AudioAsset = { path: string; key: string; digest: string; type: string };
const assets = new Map<string, AudioAsset>([
  [
    sample,
    {
      path: "/nanami-n5.mp3",
      key: "samples/" + digest + ".mp3",
      digest,
      type: "audio/mpeg",
    },
  ],
]);
for (const { hash } of blocks) {
  const key = "n54/" + hash + ".bin";
  assets.set("/" + key, {
    path: "/" + key,
    key,
    digest: hash,
    type: "application/octet-stream",
  });
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  NANAMI_AUDIO?: {
    get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
    put(
      key: string,
      bytes: ArrayBuffer,
      options: { onlyIf: Headers; httpMetadata: { contentType: string } },
    ): Promise<unknown>;
  };
}

/** 回填 R2 或直接返回静态资源前，先校验文件指纹。 */
async function original(env: Env, url: URL, { path, digest }: AudioAsset) {
  const asset = await env.ASSETS.fetch(new Request(new URL(path, url.origin)));
  if (!asset.ok) return;
  const bytes = await asset.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  if (
    Array.from(new Uint8Array(hash), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("") !== digest
  )
    return;
  return bytes;
}

/** 已有音频直接读桶。只允许首次写入，无法绑定或写入时保留原下载路径。 */
async function load(env: Env, url: URL, asset: AudioAsset) {
  const { key, type } = asset;
  const bucket = env.NANAMI_AUDIO;
  let missing = false;
  if (bucket) {
    try {
      const object = await bucket.get(key);
      if (object) return { file: await object.arrayBuffer(), source: "r2" };
      missing = true;
    } catch {
      /* 读取失败时仅使用静态资源，不尝试写入。 */
    }
  }
  const bytes = await original(env, url, asset);
  if (!bytes) return;
  if (bucket && missing) {
    const saved = await bucket
      .put(key, bytes, {
        onlyIf: new Headers({ "If-None-Match": "*" }),
        httpMetadata: { contentType: type },
      })
      .then(() => bucket.get(key))
      .catch(() => undefined);
    if (saved) return { file: await saved.arrayBuffer(), source: "r2" };
  }
  return { file: bytes, source: "assets" };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const asset = assets.get(url.pathname);
    if (!asset)
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    const result = await load(env, url, asset).catch(() => undefined);
    if (!result)
      return new Response("Audio unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    const { file, source } = result;
    const size = file.byteLength;
    const headers = new Headers({
      "Content-Type": asset.type,
      "X-Audio-Source": source,
      "Content-Length": String(size),
      "Cache-Control":
        source === "assets"
          ? "no-store"
          : url.pathname === sample
            ? "public, max-age=3600"
            : "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    });
    if (request.method === "HEAD") return new Response(null, { headers });
    // iPhone Safari 会先请求起始字节探测媒体类型。
    const range = request.headers.get("Range")?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const start = Number(range[1]),
        end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + size },
        });
      headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      headers.set("Content-Length", String(end - start + 1));
      return new Response(file.slice(start, end + 1), { status: 206, headers });
    }
    return new Response(file, { headers });
  },
};
