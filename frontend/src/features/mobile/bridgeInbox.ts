import { z } from "zod";
import { booksOf, item, type Study } from "./study";

const card = z.object({
  kind: z.enum(["word","sentence"]),
  word: z.string().trim().min(1).max(500),
  reading: z.string().trim().min(1).max(1000),
  meaning: z.string().trim().min(1).max(500),
  example: z.string().max(1000).nullish(),
});
const batch = z.object({
  requestId: z.uuid(),
  date: z.iso.date(),
  book: z.string().trim().min(1).max(80),
  source: z.string().min(1).max(150),
  podcastMinutes: z.int().min(0).max(1440),
  items: z.array(card).max(100),
});
export type Batch = z.infer<typeof batch>;

export function inbox(s: Study) {
  const pending = new Map<string,Batch>(), accepted: Batch[] = [];
  for (const e of s.materials ?? []) {
    if (e.type === "bridge-batch-1") {
      const result = batch.safeParse(e.batch);
      if (result.success && result.data.requestId === e.eventId) pending.set(e.eventId,result.data);
    } else if (e.type === "bridge-decision-1" && typeof e.target === "string") {
      const b = pending.get(e.target);
      if (b && e.accepted === true) accepted.push(b);
      pending.delete(e.target);
    }
  }
  return { pending: [...pending.values()], accepted };
}

export function externalMinutes(s: Study, from: string, to: string) {
  return inbox(s).accepted.reduce((n,b)=>n+(b.date>=from && b.date<=to ? b.podcastMinutes : 0),0);
}

const fingerprint = (c: z.infer<typeof card>) => JSON.stringify(
  [c.kind,c.word,c.reading,c.meaning].map(v=>v.normalize("NFKC").trim()),
);

export function decide(s: Study, id: string, accepted: boolean, book: string) {
  const b = inbox(s).pending.find(v=>v.requestId===id);
  if (!b) throw Error("这批内容已处理，请刷新");
  const deck = book.trim();
  let added=0, linked=0, skipped=0;
  if (accepted && b.items.length) {
    if (!deck || deck.length>4000) throw Error("请填写词书名称");
    const existing = new Map(s.items.map(i=>[fingerprint(i),i]));
    for (const row of b.items) {
      const key = fingerprint(row);
      const old = existing.get(key);
      if (old) {
        if (old.archived || booksOf(old).includes(deck)) skipped++;
        else {
          (old.also ??= []).push(deck);
          linked++;
        }
        continue;
      }
      const next = item.parse({...row,id:crypto.randomUUID(),deck,example:row.example ?? "",
        source:b.source,sourceId:id,notes:b.date,level:"",tags:"ChatGPT",archived:false});
      s.items.push(next);
      existing.set(key,next);
      added++;
    }
    if (added+linked && !s.decks.includes(deck)) s.decks.push(deck);
  }
  (s.materials ??= []).push({eventId:crypto.randomUUID(),type:"bridge-decision-1",
    target:id,accepted,book:accepted && b.items.length ? deck : "",at:new Date().toISOString()});
  return { added, linked, skipped };
}
