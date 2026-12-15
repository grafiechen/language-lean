import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter } from "@zip.js/zip.js";
import { LearningDatabase, accountKey } from "../../platform/web/database";
import { preview, fresh } from "./study";
import {
  planAudio,
  importClips,
  profile,
  preferredExample,
  setExamplePreference,
} from "./clips";
it("同机同词的例句和音色按账号隔离，改序保留，删除后回退", async () => {
  const db = new LearningDatabase(crypto.randomUUID());
  const a = { serverId: "site", userId: "a" },
    b = { ...a, userId: "b" };
  const i = {
    ...items[0]!,
    example: "許可を得る。 · 获得许可\n許可を求める。 · 请求许可",
  };
  try {
    await setExamplePreference(db, a, "voice:sample");
    await setExamplePreference(db, a, "許可を求める。", i.id);
    await setExamplePreference(db, b, "system");
    const first = await db.examplePreferences.get(accountKey(a)),
      second = await db.examplePreferences.get(accountKey(b));
    expect(first?.source).toBe("voice:sample");
    expect(second?.source).toBe("system");
    expect(preferredExample(i, first)).toBe("許可を求める。");
    expect(preferredExample(i, second)).toBe("許可を得る。");
    expect(
      preferredExample(
        { ...i, example: "許可を求める。\n許可を得る。" },
        first,
      ),
    ).toBe("許可を求める。");
    expect(preferredExample({ ...i, example: "許可を得る。" }, first)).toBe(
      "許可を得る。",
    );
    expect(preferredExample({ ...i, example: "" }, first)).toBeUndefined();
  } finally {
    await db.delete();
  }
});
const items = preview(
  JSON.stringify([
    {
      word: "許可",
      reading: "きょか",
      meaning: "许可",
      example: "許可を得る。 · 获取许可。\n許可を得る。",
    },
    {
      word: "許可を得る。",
      kind: "sentence",
      reading: "きょかをえる。",
      meaning: "获取许可。",
    },
  ]),
  fresh(),
  "我的词书",
).accepted;
it("复用旧音频指纹；单词按假名朗读、例句和句卡按完整原文去重", async () => {
  const plan = await planAudio([
    ...items,
    { ...items[0]!, archived: true, reading: "skip" },
  ]);
  expect(plan.clips.map((c) => c.text)).toEqual(["きょか", "許可を得る。"]);
  expect(plan.clips[0]!.id).toBe(
    "f3ed1648570bbcfbbf5c8bcbe0af9ac660558b4d8ca7813d4bcabd720073ad44",
  );
  expect(plan.clips[1]!.refs).toHaveLength(3);
  expect(JSON.stringify(plan)).not.toContain("获取许可");
});
/** 校验测试用 MP3 头；可解码性由 Chromium 使用真实文件验证。 */
async function build(broken = false) {
  const writer = new ZipWriter(new Uint8ArrayWriter(), {
    useWebWorkers: false,
    level: 0,
  });
  const clips = [];
  for (const [index, c] of (await planAudio(items)).clips.entries()) {
    const bytes = new Uint8Array(1100);
    bytes.set([255, 243, index]);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
    clips.push({
      id: c.id,
      sha256: broken && index === 1 ? "0".repeat(64) : hash,
      bytes: bytes.length,
    });
    await writer.add(c.id + ".mp3", new Uint8ArrayReader(bytes));
  }
  await writer.add(
    "manifest.json",
    new Uint8ArrayReader(
      new TextEncoder().encode(
        JSON.stringify({ schema: "jp-audio-pack-1", profile, clips }),
      ),
    ),
  );
  return new Blob([new Uint8Array(await writer.close())]);
}
it("整包原子校验、账号隔离、重导不重复、注销后拒绝写入", async () => {
  const db = new LearningDatabase(crypto.randomUUID()),
    scope = { serverId: "s", userId: "u" };
  const load = (file: Blob) => importClips(db, scope, items, file, () => {});
  try {
    await expect(load(await build(true))).rejects.toThrow("损坏");
    expect(await db.mobileClips.count()).toBe(0);
    const file = await build();
    await load(file);
    await load(file);
    expect(await db.mobileClips.count()).toBe(2);
    expect(await db.mobileClips.get(["other", "きょか"])).toBeUndefined();
    await db.syncMeta.put({
      accountKey: accountKey(scope),
      revision: 1,
      retired: true,
    });
    await expect(load(file)).rejects.toThrow("注销");
  } finally {
    await db.delete();
  }
});
