/** Web Speech 的标准和 WebKit 入口共用事件格式。 */
export interface JapaneseRecognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (event: {
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  onstart: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}
type Constructor = new () => JapaneseRecognizer;
export function recognitionEngine() {
  const host = window as Window & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
}
export function recognitionFailure(code: string) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "语音识别权限被拒绝，请检查麦克风和系统听写权限";
    case "audio-capture":
      return "麦克风不可用，请检查是否被其他应用占用";
    case "network":
      return "识别服务连接失败，可改用本机录音";
    case "language-not-supported":
      return "当前设备不支持日语识别，请检查日语听写设置";
    case "no-speech":
      return "没有听清，请靠近麦克风再试";
    default:
      return "识别中断，请重试或使用键盘听写";
  }
}
const normalize = (s: string) =>
  Array.from(
    s
      .normalize("NFKC")
      .replace(/[\s\p{P}]/gu, "")
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)),
  );
/** 比较原文和已录入的完整假名，选择编辑距离最小的一种。长段落限制矩阵大小。 */
export type Mark = {
  value: string;
  kind: "same" | "missing" | "extra" | "different";
  heard?: string;
};
export function compareShadow(
  text: string,
  word: string,
  reading = "",
): { message: string; score: number | null; marks: Mark[] } {
  const heard = normalize(text);
  if (!heard.length)
    return { message: "没有识别到有效文字", score: null, marks: [] };
  const targets = [word, reading].map(normalize).filter((t) => t.length);
  if (targets.some((t) => t.join("") === heard.join("")))
    return { message: "识别内容与原句一致", score: 100, marks: [] };
  if (
    !targets.length ||
    heard.length > 500 ||
    targets.some((t) => t.length > 500)
  )
    return { message: "请对照识别文字与原句", score: null, marks: [] };
  const best = targets
    .map((t) => {
      const d = Array.from(
        { length: t.length + 1 },
        () => new Uint16Array(heard.length + 1),
      );
      for (let i = 0; i <= t.length; i++) d[i]![0] = i;
      for (let j = 0; j <= heard.length; j++) d[0]![j] = j;
      for (let i = 1; i <= t.length; i++)
        for (let j = 1; j <= heard.length; j++) {
          d[i]![j] = Math.min(
            d[i - 1]![j]! + 1,
            d[i]![j - 1]! + 1,
            d[i - 1]![j - 1]! + Number(t[i - 1] !== heard[j - 1]),
          );
        }
      return { t, d, cost: d[t.length]![heard.length]! };
    })
    .sort((a, b) => a.cost - b.cost)[0]!;
  const { t, d } = best,
    changes: string[] = [],
    marks: Mark[] = [];
  let i = t.length,
    j = heard.length;
  while (i || j) {
    const cost = d[i]![j]!;
    if (i && j && t[i - 1] === heard[j - 1]) {
      marks.push({ kind: "same", value: t[i - 1]! });
      i--;
      j--;
    } else if (i && j && cost === d[i - 1]![j - 1]! + 1) {
      marks.push({ kind: "different", value: t[i - 1]!, heard: heard[j - 1] });
      changes.push(
        "第 " + i + " 字「" + t[--i] + "」听成「" + heard[--j] + "」",
      );
    } else if (i && cost === d[i - 1]![j]! + 1) {
      marks.push({ kind: "missing", value: t[i - 1]! });
      changes.push("第 " + i + " 字可能漏读「" + t[--i] + "」");
    } else {
      marks.push({ kind: "extra", value: heard[j - 1]! });
      changes.push("可能多读「" + heard[--j] + "」");
    }
  }
  return {
    message:
      changes.reverse().slice(0, 6).join(" · ") +
      (changes.length > 6 ? " …" : ""),
    score: Math.min(
      99,
      Math.round(100 * (1 - best.cost / Math.max(t.length, heard.length))),
    ),
    marks: marks.reverse(),
  };
}
