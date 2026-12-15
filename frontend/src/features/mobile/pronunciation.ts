import { z } from "zod";
const points = z.number().min(0).max(100);
/** 保留逐词反馈，学习记录和同步包不包含录音。 */
export const assessmentSchema = z.object({
  score: points,
  accuracy: points,
  fluency: points,
  completeness: points,
  words: z
    .array(
      z.object({
        word: z.string().min(1).max(300),
        score: points.nullable(),
        error: z.string().max(60),
      }),
    )
    .min(1)
    .max(1000),
});
export type Assessment = z.infer<typeof assessmentSchema>;
/** Azure 短句接口要求 16 kHz 单声道有符号 PCM。 */
export function pcmWav(samples: Float32Array) {
  if (samples.length < 1600 || samples.length > 960000)
    throw new Error("录音时长需在 0.1 至 60 秒之间");
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, label: string) =>
    bytes.set(
      Array.from(label, (c) => c.charCodeAt(0)),
      offset,
    );
  write(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, bytes.length - 44, true);
  samples.forEach((x, i) =>
    view.setInt16(
      44 + 2 * i,
      Math.max(-32768, Math.min(32767, Math.round(x * 32768))),
      true,
    ),
  );
  return bytes;
}

/** 从当前选择的录音解码、重采样并混合声道，不另存音频副本。 */
export async function encodeClip(clip: Blob) {
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
    await clip.arrayBuffer(),
  );
  if (
    audio.sampleRate !== 16000 ||
    audio.length > 960000 ||
    !audio.numberOfChannels
  )
    throw new Error("录音格式或长度超限");
  const mono = new Float32Array(audio.length);
  for (let i = 0; i < audio.numberOfChannels; i++) {
    audio.getChannelData(i).forEach((x, j) => {
      mono[j] = mono[j]! + x / audio.numberOfChannels;
    });
  }
  const bytes = pcmWav(mono);
  let data = "";
  for (let i = 0; i < bytes.length; i += 16384)
    data += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(data);
}
