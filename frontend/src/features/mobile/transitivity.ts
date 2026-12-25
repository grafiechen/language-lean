import type { Item } from "./study";
import { pos } from "./conjugation";
import manual from "./practice-transitivity.json";
const labels = new Map(Object.entries(manual));
export function transitivity(
  i: Pick<Item, "word" | "reading" | "sourceId" | "kind">,
) {
  if (i.kind !== "word") return "";
  const tags = pos[i.sourceId];
  const code = tags
    ? (tags.includes("vi") ? "自" : "") + (tags.includes("vt") ? "他" : "")
    : labels.get(i.word + "|" + i.reading);
  return code === "自他"
    ? "自他两用"
    : code === "自"
      ? "自动词"
      : code === "他"
        ? "他动词"
        : "";
}
