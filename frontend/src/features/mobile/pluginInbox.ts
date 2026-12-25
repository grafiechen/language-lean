import { z } from "zod";

const text = (n: number) => z.string().trim().min(1).max(n);
const batch = z.object({
  eventId: z.uuid(),
  at: z.iso.datetime(),
  itemIds: z.array(z.uuid()).min(1).max(100),
  items: z.array(z.object({
    kind: z.enum(["word", "sentence"]),
    word: text(500),
    reading: text(1000),
    meaning: text(500),
    example: text(1000).optional(),
  })).min(1).max(100),
}).refine(b => b.items.length === b.itemIds.length && new Set(b.itemIds).size === b.items.length);
export type Proposal = z.infer<typeof batch>;
export const collection = {word: "个人生词", sentence: "句子收藏"};

export const pendingInbox = z.object({
  count: z.number().int().nonnegative(),
  revision: z.union([z.uuid(), z.literal("")]),
  batches: z.array(batch).max(1),
});
export function summary(response: unknown) {
  const result = z.object({
    state: z.literal("DECIDED"),
    items: z.array(z.object({state:z.enum(["ADDED","LINKED","EXISTING","ARCHIVED","IGNORED"])})),
  }).parse(response);
  const count = (state:string) => result.items.filter(r => r.state===state).length;
  return "新增 " + count("ADDED") + " 条，关联 " + count("LINKED") +
    " 条，已有 " + count("EXISTING") + " 条，已归档 " + count("ARCHIVED") +
    " 条，忽略 " + count("IGNORED") + " 条。";
}
