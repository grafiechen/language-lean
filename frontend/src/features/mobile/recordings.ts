import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import type { AccountScope } from "../../core/reviews";
export type Recording = {
  accountKey: string;
  eventId: string;
  subject: string;
  at: string;
  bytes: ArrayBuffer;
  mime: string;
};
/** 仅用户确认的片段进入当前账号历史，不上传、不产生评分。 */
export async function keepRecording(
  db: LearningDatabase,
  scope: AccountScope,
  subject: string,
  blob: Blob,
) {
  if (!subject || !blob.size || blob.size > 16 * 1024 * 1024)
    throw Error("录音为空或超过 16 MiB");
  // WebKit 的临时浏览上下文可能拒绝在 IndexedDB 直接存 Blob。
  const bytes = await blob.arrayBuffer();
  await db.transaction("rw", db.recordings, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    await db.recordings.add({
      accountKey: accountKey(scope),
      eventId: crypto.randomUUID(),
      subject,
      at: new Date().toISOString(),
      bytes,
      mime: blob.type,
    });
  });
}
export async function historyFor(
  db: LearningDatabase,
  scope: AccountScope,
  subject: string,
) {
  await requireLiveCache(db, scope);
  return db.recordings
    .where("[accountKey+subject]")
    .equals([accountKey(scope), subject])
    .reverse()
    .sortBy("at");
}
export async function discardRecording(
  db: LearningDatabase,
  scope: AccountScope,
  id: string,
) {
  await db.transaction("rw", db.recordings, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    await db.recordings.delete([accountKey(scope), id]);
  });
}
