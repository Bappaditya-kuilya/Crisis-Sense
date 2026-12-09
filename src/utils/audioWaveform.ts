export const DEFAULT_WAVEFORM_BARS = 60;
export const MIN_BAR_LEVEL = 0.08;

/**
 * Downsamples Web Audio AnalyserNode FFT frequency bins (Uint8Array 0..255)
 * into a symmetrical set of normalized bar heights in [MIN_BAR_LEVEL, 1].
 * Focuses on the lower 65% of bins where human speech formants concentrate.
 */
export function computeWaveformBarsFromFrequencyData(
  frequencyData: Uint8Array,
  barCount = DEFAULT_WAVEFORM_BARS
): number[] {
  const safeCount = Math.max(4, Math.floor(barCount));
  if (!frequencyData || frequencyData.length === 0) {
    return Array.from({ length: safeCount }, () => MIN_BAR_LEVEL);
  }

  const usableBins = Math.max(1, Math.floor(frequencyData.length * 0.65));
  const halfCount = Math.ceil(safeCount / 2);
  const halfLevels: number[] = [];

  for (let i = 0; i < halfCount; i++) {
    const start = Math.floor((i * usableBins) / halfCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * usableBins) / halfCount));
    let sum = 0;
    for (let b = start; b < end && b < frequencyData.length; b++) {
      sum += frequencyData[b];
    }
    const avg = sum / Math.max(1, end - start);
    // Gentle perceptual curve so quiet speech registers crisply
    const normalized = Math.pow(Math.min(1, avg / 215), 0.78);
    halfLevels.push(Math.max(MIN_BAR_LEVEL, Math.min(1, normalized)));
  }

  // Mirror from center outward for a balanced broadcast acoustic profile
  const bars: number[] = new Array(safeCount);
  const center = (safeCount - 1) / 2;
  for (let idx = 0; idx < safeCount; idx++) {
    const distFromCenter = Math.abs(idx - center);
    const halfIdx = Math.min(
      halfLevels.length - 1,
      Math.floor((distFromCenter / Math.max(1, center)) * halfLevels.length)
    );
    bars[idx] = halfLevels[halfIdx];
  }
  return bars;
}

/**
 * Generates realistic multi-harmonic speech-cadence bar levels when Web Audio
 * mic hardware is unavailable or restricted, modulated by speechBoost [0..1].
 */
export function computeSyntheticVoiceBars(
  elapsedMs: number,
  barCount = DEFAULT_WAVEFORM_BARS,
  speechBoost = 0
): number[] {
  const safeCount = Math.max(4, Math.floor(barCount));
  const t = elapsedMs / 1000;
  const center = (safeCount - 1) / 2;
  const clampedBoost = Math.max(0, Math.min(1, speechBoost));

  // Travelling multi-crest vocal harmonics so active speech always shows clear peaks & valleys
  const cadence = 0.72 + 0.28 * Math.sin(t * 3.4);

  return Array.from({ length: safeCount }, (_, i) => {
    const rel = (i - center) / Math.max(1, center);
    // Broadened Gaussian vocal envelope so the waveform spans the full monitor width
    const envelope = 0.26 + 0.74 * Math.exp(-1.15 * rel * rel);
    const waveA = 0.5 + 0.5 * Math.sin(t * 6.8 + i * 0.45);
    const waveB = 0.5 + 0.5 * Math.cos(t * 10.2 - i * 0.72);
    const waveC = 0.5 + 0.5 * Math.sin(t * 4.1 + i * 0.22);
    const blended = 0.45 * waveA + 0.35 * waveB + 0.2 * waveC;
    const raw =
      envelope * (0.16 + 0.74 * cadence * Math.pow(blended, 0.85)) +
      clampedBoost * envelope * 0.24;
    return Math.max(MIN_BAR_LEVEL, Math.min(1, Number(raw.toFixed(4))));
  });
}

/**
 * Broadcast-style fast-attack / smooth-release bar ballistics to prevent visual jitter.
 */
export function smoothWaveformBars(
  previous: readonly number[],
  target: readonly number[],
  attack = 0.48,
  release = 0.22
): number[] {
  return target.map((nextVal, i) => {
    const prevVal = previous[i] ?? MIN_BAR_LEVEL;
    const factor = nextVal >= prevVal ? attack : release;
    const blended = prevVal + (nextVal - prevVal) * factor;
    return Math.max(MIN_BAR_LEVEL, Math.min(1, blended));
  });
}

/**
 * Returns peak normalized signal energy [0..1] across all waveform bars.
 */
export function computePeakLevel(bars: readonly number[]): number {
  if (bars.length === 0) return 0;
  let peak = 0;
  for (const b of bars) {
    if (b > peak) peak = b;
  }
  return Math.max(0, Math.min(1, peak));
}

/**
 * Formats elapsed capture seconds as MM:SS for tabular monospace display.
 */
export function formatVoiceElapsed(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
