import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { LearningDatabase, accountKey } from "../../platform/web/database";
import { getJson, postJson } from "../../shared/api";
import { save, sync } from "./store";
import {
  begin,
  fresh,
  preview,
  rate,
  resetProgress,
  preservesEpochs,
  mergeReport,
  report,
  active,
} from "./study";

vi.mock("../../shared/api", () => ({ getJson: vi.fn(), postJson: vi.fn() }));

it("并发评分以云端版本为基准提交，确认后本机和云端一致，其他账号不能读取", async () => {
  const db = new LearningDatabase(crypto.randomUUID());
  const scope = { userId: "alice", serverId: "test" };
  try {
    const s = fresh();
    s.items = preview(
      "word,reading,meaning\n許可,きょか,许可",
      s,
      s.decks[0]!,
    ).accepted;
    begin(s, "reading", s.items);
    const other = structuredClone(s);
    const id = s.items[0]!.id;
    rate(s, id, 1, "", 200);
    rate(other, id, 3, "", 400);
    await save(db, scope, 0, s);
    const remote = {
      owner: scope.userId,
      revision: crypto.randomUUID(),
      payload: other,
    };
    vi.mocked(getJson)
      .mockResolvedValueOnce({ ...remote, owner: "bob" })
      .mockResolvedValueOnce(remote);
    await expect(sync(db, scope)).rejects.toThrow("身份");
    expect(postJson).not.toHaveBeenCalled();
    vi.mocked(postJson).mockImplementation(
      async <T>(_path: string, data: unknown) =>
        (data as { revision: string }).revision as T,
    );
    expect(await sync(db, scope)).toBe(true);
    const row = await db.mobile.get(accountKey(scope));
    expect(row?.pending).toEqual([]);
    expect(row?.payload.reviews).toEqual([...other.reviews, ...s.reviews]);
    expect(postJson).toHaveBeenCalledWith("/api/v1/learning/mobile", {
      base: remote.revision,
      owner: scope.userId,
      revision: row?.base,
      payload: row?.payload,
    });
    resetProgress(other, new Set([id]));
    expect(preservesEpochs(other, s)).toBe(false);
    expect(active(mergeReport(s, report(other, "", "9999")))).toEqual([]);
  } finally {
    await db.delete();
  }
});
