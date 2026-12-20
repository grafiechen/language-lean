import raw from "./foundation-audio.json?raw";

// 只缓存随版本发布的公共素材，个人导入的录音和偏好仍按账户隔离。
type Block = { mask: number; hash: string; clips: Record<string, number> };
const blocks: Block[] = JSON.parse(raw);
const cacheName = "language-lean-public-nanami-v1";
const path = (block: Block) => "/n54/" + block.hash + ".bin";
const pending = new Map<string, Promise<ArrayBuffer>>();
const index = new Map<string, { block: Block; offset: number; size: number }>();
for (const block of blocks) {
  let offset = 0;
  for (const [text, size] of Object.entries(block.clips)) {
    index.set(text, { block, offset, size });
    offset += size;
  }
}

async function valid(response: Response, block: Block) {
  const bytes = await response.arrayBuffer();
  if (
    bytes.byteLength !== Object.values(block.clips).reduce((a, b) => a + b, 0)
  )
    return;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  if (
    Array.from(new Uint8Array(digest), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("") === block.hash
  )
    return bytes;
}

/** 失败分块可单独重试。缓存不可写时仍允许在线播放，下载完成需另行核验。 */
async function load(block: Block) {
  const url = path(block);
  const cache = await globalThis.caches?.open(cacheName).catch(() => undefined);
  const saved = await cache?.match(url).catch(() => undefined);
  if (saved) {
    const bytes = await valid(saved, block);
    if (bytes) return bytes;
    await cache?.delete(url);
  }
  if (!navigator.onLine) throw Error("离线缺少音频，请联网补齐");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, {
      credentials: "omit",
      signal: controller.signal,
    });
    const bytes = response.ok && (await valid(response, block));
    if (!bytes) throw Error("音频下载不完整");
    await cache?.put(url, new Response(bytes)).catch(() => undefined);
    return bytes;
  } finally {
    clearTimeout(timer);
  }
}

/** 同一题的单词与例句通常共用一个分块，只读取一次。 */
function read(block: Block) {
  if (!pending.has(block.hash)) {
    pending.set(
      block.hash,
      load(block).finally(() => pending.delete(block.hash)),
    );
  }
  return pending.get(block.hash)!;
}

export async function nanamiClip(text: string) {
  const clip = index.get(text);
  if (!clip) return;
  const bytes = await read(clip.block);
  return new Blob([bytes.slice(clip.offset, clip.offset + clip.size)], {
    type: "audio/mpeg",
  });
}

export const audioLevels = ["N5","N4","N3","生活","纯假名","副词拟态","IT","基础常用句"].map((label,n) => {
 const mask=1<<n;
  const parts = blocks.filter((b) => b.mask & mask);
  const bytes = parts.reduce(
    (sum, b) => sum + Object.values(b.clips).reduce((a, v) => a + v, 0),
    0,
  );
  return {
    label,
    parts,
    mb: (bytes / 1048576).toFixed(1),
  };
});
export async function savedBlocks() {
  const cache = await caches.open(cacheName);
  return new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
}
export function cachedCount(parts: Block[], saved: Set<string>) {
  return parts.filter((b) => saved.has(path(b))).length;
}

/** 限制并发，下载中断时保留已经校验的分块。 */
export async function downloadAudio(
  parts: Block[],
  progress: (done: number) => void,
) {
  let done = 0;
  for (let n = 0; n < parts.length; n += 3) {
    const results = await Promise.allSettled(parts.slice(n, n + 3).map(read));
    if (results.some((r) => r.status === "rejected"))
      throw Error("下载中断，请检查网络后继续");
    done += results.length;
    progress(done);
  }
  if (cachedCount(parts, await savedBlocks()) !== parts.length)
    throw Error("未能保存全部音频，请检查本机存储空间");
}
