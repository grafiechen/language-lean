import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import type { AccountScope } from "../../core/reviews";
import { fresh, restore, reconcile, type Study } from "./study";
import { getJson, postJson } from "../../shared/api";
export type AnswerDraft = NonNullable<NonNullable<Study["session"]>["paused"]>;
/** 草稿只保存在当前账号的本地行，评分写入替换整行时一并清掉。 */
export function saveAnswer(
  db: LearningDatabase,
  scope: AccountScope,
  revision: number,
  sessionId: string,
  answerDraft: AnswerDraft,
) {
  return db.transaction("rw", db.mobile, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    const key = accountKey(scope);
    const row = await db.mobile.get(key);
    if (
      !row ||
      row.revision !== revision ||
      row.payload.session?.id !== sessionId ||
      row.payload.session.queue[0] !== answerDraft.itemId
    )
      return false;
    await db.mobile.put({ ...row, answerDraft });
    return true;
  });
}
/** 一个事务写入评分、队列和撤销记录；旧标签页不得覆盖最新版本。 */
export function save(
  db: LearningDatabase,
  scope: AccountScope,
  revision: number,
  payload: Study,
) {
  return db.transaction("rw", db.mobile, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    const key = accountKey(scope);
    const old = await db.mobile.get(key);
    if ((old?.revision ?? 0) !== revision)
      throw Error("学习数据已在其他窗口更新，请刷新后重试");
    await db.mobile.put({
      accountKey: key,
      revision: revision + 1,
      payload,
      base: old?.base ?? null,
      pending: [...(old?.pending ?? []), crypto.randomUUID()],
    });
  });
}

const path = "/api/v1/learning/mobile";
type Remote = { owner: string; revision: string | null; payload: unknown };
/** 网络在事务外执行。只确认已提交的版本，保留等待期间新增的本地操作。 */
export async function sync(db: LearningDatabase, scope: AccountScope) {
  const key = accountKey(scope),
    row = await db.mobile.get(key);
  const remote = await getJson<Remote>(path);
  if (remote.owner !== scope.userId) throw Error("登录身份已变更，请重新登录");
  const pending = row?.pending ?? [],
    target = pending.at(-1);
  if (row && target) {
    if (
      remote.revision !== (row.base ?? null) &&
      (!remote.revision || !pending.includes(remote.revision))
    ) {
      if (!remote.revision)
        throw Error("多设备版本冲突，已保留本机数据，请先导出备份");
      const payload = reconcile(restore(remote.payload), row.payload);
      const revision = crypto.randomUUID();
      const ack = await postJson<string>(path, {
        owner: scope.userId,
        base: remote.revision,
        revision,
        payload,
      });
      if (ack !== revision) throw Error("未确认保存，请重试");
      return db.transaction("rw", db.mobile, db.syncMeta, async () => {
        await requireLiveCache(db, scope);
        const latest = await db.mobile.get(key);
        if (!latest || latest.revision !== row.revision)
          throw Error("合并期间本机有新操作，请重试");
        await db.mobile.put({
          ...latest,
          payload,
          revision: latest.revision + 1,
          base: revision,
          pending: [],
        });
        return true;
      });
    }
    if (remote.revision !== target) {
      const ack = await postJson<string>(path, {
        owner: scope.userId,
        base: remote.revision,
        revision: target,
        payload: row.payload,
      });
      if (ack !== target) throw Error("未确认保存，请重试");
    }
    return db.transaction("rw", db.mobile, db.syncMeta, async () => {
      await requireLiveCache(db, scope);
      const latest = await db.mobile.get(key);
      const index = latest?.pending?.indexOf(target) ?? -1;
      if (!latest || index < 0) return false;
      await db.mobile.update(key, {
        base: target,
        pending: latest.pending!.slice(index + 1),
      });
      return false;
    });
  }
  if (remote.revision && remote.revision !== row?.base) {
    const payload = restore(remote.payload);
    return db.transaction("rw", db.mobile, db.syncMeta, async () => {
      await requireLiveCache(db, scope);
      if ((await db.mobile.get(key))?.revision !== row?.revision)
        throw Error("本机有新操作，请重试");
      await db.mobile.put({
        accountKey: key,
        revision: (row?.revision ?? 0) + 1,
        payload,
        base: remote.revision,
        pending: [],
      });
      return true;
    });
  }
  return false;
}
export async function read(db: LearningDatabase, scope: AccountScope) {
  await requireLiveCache(db, scope);
  return (
    (await db.mobile.get(accountKey(scope))) ?? {
      revision: 0,
      answerDraft: undefined,
      payload: fresh(),
    }
  );
}
