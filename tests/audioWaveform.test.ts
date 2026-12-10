import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WAVEFORM_BARS,
  MIN_BAR_LEVEL,
  computePeakLevel,
  computeSyntheticVoiceBars,
  computeWaveformBarsFromFrequencyData,
  formatVoiceElapsed,
  smoothWaveformBars,
} from "../src/utils/audioWaveform.ts";

describe("Voice Dictation Audio Waveform DSP Utilities", () => {
  it("downsamples FFT frequency bins into symmetrical normalized bars within [MIN_BAR_LEVEL, 1]", () => {
    const empty = computeWaveformBarsFromFrequencyData(new Uint8Array(0));
    assert.equal(empty.length, DEFAULT_WAVEFORM_BARS);
    assert.ok(empty.every((v) => v === MIN_BAR_LEVEL));

    const loud = new Uint8Array(64).fill(210);
    const loudBars = computeWaveformBarsFromFrequencyData(loud, 20);
    assert.equal(loudBars.length, 20);
    assert.ok(loudBars.every((v) => v >= 0.9 && v <= 1));

    // Mirror symmetry around center
    const gradient = Uint8Array.from({ length: 64 }, (_, i) => Math.max(0, 220 - i * 4));
    const sym = computeWaveformBarsFromFrequencyData(gradient, 24);
    assert.equal(sym[0], sym[sym.length - 1]);
    assert.ok(sym[11] >= sym[0], "Center vocal band should be higher than outer edges");
  });

  it("generates bounded organic synthetic speech-cadence bars and responds to speechBoost", () => {
    const quiet = computeSyntheticVoiceBars(600, 28, 0);
    const boosted = computeSyntheticVoiceBars(600, 28, 0.9);
    assert.equal(quiet.length, 28);
    assert.equal(boosted.length, 28);
    assert.ok(boosted.every((v) => v >= MIN_BAR_LEVEL && v <= 1));
    assert.ok(
      computePeakLevel(boosted) > computePeakLevel(quiet),
      "Speech token boost should raise peak waveform energy",
    );
  });

  it("applies fast-attack / smooth-release ballistics and formats MM:SS elapsed timer", () => {
    const rising = smoothWaveformBars([0.1, 0.1], [0.9, 0.9], 0.5, 0.2);
    const falling = smoothWaveformBars([0.9, 0.9], [0.1, 0.1], 0.5, 0.2);
    assert.ok(rising[0] > 0.45 && rising[0] < 0.55);
    assert.ok(falling[0] > 0.7 && falling[0] < 0.78);

    assert.equal(formatVoiceElapsed(0), "00:00");
    assert.equal(formatVoiceElapsed(9), "00:09");
    assert.equal(formatVoiceElapsed(75), "01:15");
    assert.equal(formatVoiceElapsed(-5), "00:00");
  });
});
