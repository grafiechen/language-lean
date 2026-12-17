import { z } from "zod";
const time = z.iso.datetime();
export const card = z.object({
  due: time,
  last_review: time.optional(),
  stability: z.number().nonnegative(),
  difficulty: z.number().min(0).max(10),
  elapsed_days: z.int().nonnegative(),
  scheduled_days: z.int().nonnegative(),
  reps: z.int().nonnegative(),
  lapses: z.int().nonnegative(),
  learning_steps: z.int().nonnegative(),
  state: z.int().min(0).max(3),
});
