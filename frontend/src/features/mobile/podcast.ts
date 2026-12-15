import type { AccountScope } from "../../core/reviews";
import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";
import { day } from "./study";
export interface Episode {
  eventId: string;
  title: string;
  source: string;
  level: string;
  transcript: string;
  created: string;
}
export type ListeningAction =
  | "play"
  | "first"
  | "replay"
  | "understanding"
  | "segment"
  | "shadow"
  | "transcript";
export interface ListeningEvent {
  eventId: string;
  episode: string;
  at: string;
  type: ListeningAction;
  position: number;
  speed: number;
  note: string;
  start: number;
  end: number;
}
/** 真实播放按节目去重，录音只有成功采集后才统计。 */
export function listeningSummary(
  events: ListeningEvent[],
  from: string,
  to: string,
) {
  const rows = events.filter((e) => day(e.at) >= from && day(e.at) <= to);
  const unique = (...actions: ListeningAction[]) =>
    new Set(rows.filter((e) => actions.includes(e.type)).map((e) => e.episode))
      .size;
  return {
    played: unique("play", "replay"),
    first: unique("first"),
    replay: unique("replay"),
    shadow: rows.filter((e) => e.type === "shadow").length,
  };
}
export function listeningState(events: ListeningEvent[], today = day()) {
  const first = events.find((e) => e.type === "first");
  const replay = events.filter((e) => e.type === "replay").at(-1);
  const segment = events.filter((e) => e.type === "segment").at(-1);
  const due = first
    ? new Date(Date.parse(day(first.at)) + 86400000).toISOString().slice(0, 10)
    : "";
  return {
    first,
    replay,
    segment,
    due,
    needsReplay: !!due && due <= today && (!replay || day(replay.at) < due),
  };
}
/** 音频和事件各自落盘，写一次播放记录不重写大文件。 */
export async function addEpisode(
  db: LearningDatabase,
  scope: AccountScope,
  ep: Episode & { file: Blob },
) {
  if (!ep.title.trim() || !ep.file.size || ep.file.size > 150 * 1024 * 1024)
    throw Error("请填写标题并选择 150 MB 以内的音频");
  // WebKit 的临时浏览上下文可能无法克隆 File。只在播放时读取二进制内容。
  const { file, ...metadata } = ep;
  const bytes = await file.arrayBuffer();
  const key = accountKey(scope);
  return db.transaction(
    "rw",
    db.episodes,
    db.episodeMedia,
    db.syncMeta,
    async () => {
      await requireLiveCache(db, scope);
      await db.episodes.add({ ...metadata, accountKey: key });
      await db.episodeMedia.add({
        accountKey: key,
        eventId: ep.eventId,
        bytes,
        mime: file.type,
      });
    },
  );
}
export async function logListening(
  db: LearningDatabase,
  scope: AccountScope,
  e: ListeningEvent,
) {
  const key = accountKey(scope);
  return db.transaction(
    "rw",
    db.listening,
    db.episodes,
    db.syncMeta,
    async () => {
      await requireLiveCache(db, scope);
      if (!(await db.episodes.get([key, e.episode])))
        throw Error("当前账号没有此音频");
      const rows = await db.listening
        .where("[accountKey+episode]")
        .equals([key, e.episode])
        .toArray();
      const { first } = listeningState(rows);
      if (e.type === "first" && first) throw Error("首听已经保存，请刷新页面");
      if (["first", "understanding"].includes(e.type) && !e.note.trim())
        throw Error("请填写理解或疑问");
      if (e.type === "first" && !rows.some((r) => r.type === "play"))
        throw Error("请先播放音频");
      if (e.type === "segment" && !(e.start >= 0 && e.end > e.start))
        throw Error("请先标记有效区间");
      if (!first && !["play", "first"].includes(e.type))
        throw Error("请先提交首听理解");
      await db.listening.add({ ...e, accountKey: key });
    },
  );
}
/** 仅导出当前篇目和学习事件，不输出设备账号、原音和原文。 */
export function podcastReport(ep: Episode, rows: ListeningEvent[]) {
  return {
    schemaVersion: "podcast-1",
    title: ep.title,
    level: ep.level,
    episode: ep.eventId,
    events: rows
      .filter((r) => r.episode === ep.eventId)
      .map(
        ({
          eventId,
          episode,
          at,
          type,
          position,
          speed,
          note,
          start,
          end,
        }) => ({
          eventId,
          episode,
          at,
          type,
          position,
          speed,
          note,
          start,
          end,
        }),
      ),
  };
}
