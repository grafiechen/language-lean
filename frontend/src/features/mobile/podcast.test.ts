import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { LearningDatabase } from "../../platform/web/database";
import {
  addEpisode,
  logListening,
  podcastReport,
  listeningState,
  listeningSummary,
  type ListeningEvent,
} from "./podcast";
it("首听与复听按东京日期区分，拒绝跨账号、重复首听和没有播放的作答", async () => {
  const db = new LearningDatabase(crypto.randomUUID());
  const scope = { serverId: "example", userId: "a" };
  const ep = {
    eventId: "id",
    title: "title",
    level: "N3",
    source: "personal",
    transcript: "private",
    file: new Blob(["clip"]),
    created: new Date().toISOString(),
  };
  const e: ListeningEvent = {
    eventId: "first",
    episode: "id",
    at: "2026-12-14T14:59:00Z",
    position: 1,
    speed: 1,
    start: 0,
    end: 0,
    type: "first",
    note: "理解",
  };
  try {
    await addEpisode(db, scope, ep);
    await expect(logListening(db, scope, e)).rejects.toThrow("播放");
    await expect(
      logListening(db, { ...scope, userId: "b" }, e),
    ).rejects.toThrow("当前账号");
    await logListening(db, scope, { ...e, type: "play", eventId: "play" });
    await logListening(db, scope, e);
    await expect(
      logListening(db, scope, { ...e, eventId: "x" }),
    ).rejects.toThrow("首听已经保存");
    expect(listeningState([e], "2026-12-15").needsReplay).toBe(true);
    const replay: ListeningEvent = {
      ...e,
      type: "replay",
      at: "2026-12-14T15:00:00Z",
      eventId: "replay",
    };
    expect(listeningState([e, replay], "2026-12-15").needsReplay).toBe(false);
    expect(
      listeningSummary(
        [e, replay, { ...replay, eventId: "another" }],
        "2026-12-15",
        "2026-12-15",
      ),
    ).toEqual({ played: 1, first: 0, replay: 1, shadow: 0 });
    expect(
      JSON.stringify(podcastReport(ep, await db.listening.toArray())),
    ).not.toMatch(/accountKey|private|clip/);
  } finally {
    await db.delete();
  }
});
