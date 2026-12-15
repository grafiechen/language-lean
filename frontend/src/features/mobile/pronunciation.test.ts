import { it, expect } from "vitest";
import { pcmWav } from "./pronunciation";
it("16k PCM WAV 头与饱和采样", () => {
  const samples = new Float32Array(1600);
  samples.set([-1, 0, 1]);
  const b = pcmWav(samples);
  const view = new DataView(b.buffer);
  expect(b.length).toBe(3244);
  expect(String.fromCharCode(...b.slice(0, 4))).toBe("RIFF");
  expect(view.getUint32(24, true)).toBe(16000);
  expect(view.getUint32(40, true)).toBe(3200);
  expect([...b.slice(44, 50)]).toEqual([0, 128, 0, 0, 255, 127]);
  expect(() => pcmWav(samples.slice(1))).toThrow();
  expect(() => pcmWav(new Float32Array(960001))).toThrow();
});
