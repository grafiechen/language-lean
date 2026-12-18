/** 仅提供一条已公开的试听例句。桶名、对象键及写入内容均不接受客户端输入。 */
const sample = "/listen/nanami-n5.mp3";
const digest =
  "d634d8f345223be44cccd7bd3250ecf51a68667926dc1e6444c74cc757d39707";
const key = "samples/" + digest + ".mp3";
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

/** 第一次访问时从本站固定资源复制到 R2，校验摘要并禁止覆盖同名文件。 */
async function load(env: Env, url: URL) {
  const bucket = env.NANAMI_AUDIO;
  if (!bucket) return;
  let object = await bucket.get(key);
  if (!object) {
    const asset = await env.ASSETS.fetch(
      new Request(new URL("/nanami-n5.mp3", url.origin)),
    );
    if (!asset.ok) return;
    const bytes = await asset.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    if (
      Array.from(new Uint8Array(hash), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("") !== digest
    )
      return;
    await bucket.put(key, bytes, {
      onlyIf: new Headers({ "If-None-Match": "*" }),
      httpMetadata: { contentType: "audio/mpeg" },
    });
    object = await bucket.get(key);
  }
  return object?.arrayBuffer();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== sample || !env.NANAMI_AUDIO)
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    const file = await load(env, url).catch(() => undefined);
    if (!file)
      return new Response("Audio unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    const size = file.byteLength;
    const headers = new Headers({
      "Content-Type": "audio/mpeg",
      "Content-Length": String(size),
      "Cache-Control": "public, max-age=3600",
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
