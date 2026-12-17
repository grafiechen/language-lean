import { z } from "zod";
const boundary = z.number().gt(0).lt(1);
export const memorySettings = z.object({
  thresholds: z
    .tuple([boundary, boundary, boundary, boundary])
    .refine(([a, b, c, d]) => a > b && b > c && c > d),
  longDays: z.number().int().min(1).max(3650),
  minutes: z.number().int().min(1).max(1440),
  batch: z.number().int().min(1).max(100),
});
export const defaults: z.infer<typeof memorySettings> = {
  thresholds: [0.9, 0.7, 0.5, 0.3],
  longDays: 30,
  minutes: 20,
  batch: 10,
};
