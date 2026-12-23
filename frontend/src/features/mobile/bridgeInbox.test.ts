import { expect, it } from "vitest";
import { fresh, restore } from "./study";
import { decide, inbox, externalMinutes } from "./bridgeInbox";

it("收件不评分，跨词书复用，忽略与重复操作不重复累计听力",()=>{
  const s=fresh();
  function push(book:string){
    const eventId=crypto.randomUUID();
    const row={kind:"word",word:"聞く",reading:"きく",meaning:"听",example:"音楽を聞く。"};
    (s.materials??=[]).push({type:"bridge-batch-1",eventId,batch:{
      requestId:eventId,date:"2026-01-02",source:"播客",book,podcastMinutes:10,items:[row,row],
    }});
    return eventId;
  }
  const id=push("通勤");
  expect(s.items).toHaveLength(0);
  expect(decide(s,id,true,"通勤")).toEqual({added:1,linked:0,skipped:1});
  expect(()=>decide(s,id,true,"通勤")).toThrow();
  expect(decide(s,push("日常"),true,"日常").linked).toBe(1);
  decide(s,push("忽略"),false,"");
  expect(inbox(restore(s)).pending).toHaveLength(0);
  expect(s.items[0].also).toEqual(["日常"]);
  expect(s.reviews).toHaveLength(0);
  expect(externalMinutes(s,"2026-01-02","2026-01-02")).toBe(20);
  expect(externalMinutes(s,"2026-01-03","2026-01-04")).toBe(0);
});
