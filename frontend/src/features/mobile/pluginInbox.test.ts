import { expect, it } from "vitest";
import { pendingInbox, summary } from "./pluginInbox";

const id = "01234567-1234-4567-8899-012345678901";
const batch = {eventId:id, at:"2026-12-23T00:00:00.123456Z", itemIds:[id],
  items:[{kind:"word", word:"電話", reading:"でんわ", meaning:"电话"}]};
it("validates server inbox item alignment and uniqueness", () => {
  const parse = (b:unknown) => pendingInbox.parse({revision:"",count:1,batches:[b]});
  expect(parse(batch).batches[0].items[0].word).toBe("電話");
  expect(() => parse({...batch,itemIds:[]})).toThrow();
  expect(() => parse({...batch,itemIds:[id,id],items:[...batch.items,...batch.items]})).toThrow();
});
it("reports server decisions without counting ignored items as new", () => {
  expect(summary({state:"DECIDED",items:[{state:"ADDED"},{state:"IGNORED"}]}))
    .toBe("新增 1 条，关联 0 条，已有 0 条，已归档 0 条，忽略 1 条。");
});
