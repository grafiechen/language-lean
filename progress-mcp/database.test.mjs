import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { summarize } from "./service.mjs";

test("PostgreSQL V23 to V24 preserves history, isolates one active account and limits the reader", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const migrations = "../backend/src/main/resources/db/migration/";
  const owner = crypto.randomUUID(),
    other = crypto.randomUUID();
  await pg.exec(
    "CREATE ROLE report_test; CREATE TABLE user_account(id UUID PRIMARY KEY,status TEXT,must_change_password BOOLEAN)",
  );
  await pg.exec(await readFile(migrations + "V23__mobile_study.sql", "utf8"));
  const raw = JSON.stringify({
    schemaVersion: "mobile-1",
    items: [{ id: "a", word: "sensitive", reading: "きょか", kind: "word" }],
    reviews: [
      {
        mode: "reading",
        wordId: "a",
        eventId: "1",
        response: "sensitive",
        rating: 3,
        reviewedAt: "2026-12-15T12:00:00Z",
        after: { due: "2026-12-16T00:00:00Z" },
      },
    ],
    undos: [],
  });
  for (const id of [owner, other]) {
    await pg.query("INSERT INTO user_account VALUES($1,'ACTIVE',false)", [id]);
    await pg.query("INSERT INTO mobile_study VALUES($1,$2,$3)", [
      id,
      crypto.randomUUID(),
      raw,
    ]);
  }
  await pg.exec(await readFile(migrations + "V24__practice_usage.sql", "utf8"));
  await pg.exec(
    (await readFile("read-only.sql", "utf8"))
      .replaceAll(":'owner_id'", "'" + owner + "'")
      .replaceAll(':"reader_role"', "report_test"),
  );
  await pg.exec("SET ROLE report_test");
  const view = "SELECT * FROM public.ll_progress_source";
  const { rows } = await pg.query(view);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, owner);
  assert(!rows[0].payload.includes("sensitive"));
  assert(!rows[0].payload.includes("きょか"));
  const summary = summarize(
    JSON.parse(rows[0].payload),
    "2026-12-15",
    Date.parse("2026-12-17"),
  );
  assert.equal(summary.progress.events, 1);
  assert.equal(summary.due.byMode.reading, 1);
  await assert.rejects(
    pg.query("SELECT * FROM mobile_study"),
    /permission denied/,
  );
  await assert.rejects(
    pg.query("SELECT * FROM practice_usage"),
    /permission denied/,
  );
  await pg.exec("RESET ROLE; UPDATE user_account SET status='DISABLED'");
  assert.equal((await pg.query(view)).rows.length, 0);
  assert.equal(
    (await pg.query("SELECT payload FROM mobile_study")).rows[0].payload,
    raw,
  );
});
