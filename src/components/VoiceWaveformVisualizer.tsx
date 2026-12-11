import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, Mic, Square } from "lucide-react";
import {
  DEFAULT_WAVEFORM_BARS,
  MIN_BAR_LEVEL,
  computePeakLevel,
  computeSyntheticVoiceBars,
  computeWaveformBarsFromFrequencyData,
  formatVoiceElapsed,
  smoothWaveformBars,
} from "../utils/audioWaveform";

interface VoiceWaveformVisualizerProps {
  active: boolean;
  voiceLang: "en-IN" | "hi-IN" | "bn-IN";
  interimTranscript?: string;
  demoMode?: boolean;
  onStop: () => void;
}

const LANG_LABEL: Record<"en-IN" | "hi-IN" | "bn-IN", string> = {
  "en-IN": "EN-IN",
  "hi-IN": "हिं-IN",
  "bn-IN": "বাং-IN",
};

export function VoiceWaveformVisualizer({
  active,
  voiceLang,
  interimTranscript = "",
  demoMode = false,
  onStop,
}: VoiceWaveformVisualizerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [bars, setBars] = useState<number[]>(() =>
    Array.from({ length: DEFAULT_WAVEFORM_BARS }, () => MIN_BAR_LEVEL),
  );
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioMode, setAudioMode] = useState<"live-mic" | "speech-cadence">(
    demoMode ? "speech-cadence" : "speech-cadence",
  );

  const barsRef = useRef<number[]>(bars);
  const speechBoostRef = useRef(0);

  // Pulse energy whenever live interim speech tokens stream in
  useEffect(() => {
    if (!active) return;
    if (interimTranscript.trim().length > 0) {
      speechBoostRef.current = 0.85;
    }
  }, [active, interimTranscript]);

  // Elapsed capture timer. Displayed value is derived (`active ? elapsedSec : 0`)
  // instead of resetting state synchronously inside the effect.
  useEffect(() => {
    if (!active) return;
    const startedAt = Date.now();
    const interval = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => clearInterval(interval);
  }, [active]);

  // Live Web Audio AnalyserNode + graceful synthetic speech-cadence animation loop
  useEffect(() => {
    if (!active) {
      // Reset only the ref mirror; the rendered panel unmounts while inactive
      // and the animation loop overwrites `bars` on the next active session.
      barsRef.current = Array.from({ length: DEFAULT_WAVEFORM_BARS }, () => MIN_BAR_LEVEL);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    const startMs = performance.now();

    const startMicAnalyser = async () => {
      if (demoMode || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setAudioMode("speech-cadence");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          setAudioMode("speech-cadence");
          return;
        }
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        setAudioMode("live-mic");
      } catch {
        // Gracefully fall back to speech-cadence modulation if mic stream is blocked/unavailable
        if (!cancelled) setAudioMode("speech-cadence");
      }
    };

    void startMicAnalyser();

    const tick = (now: number) => {
      if (cancelled) return;

      // Decay speech-token energy boost smoothly
      speechBoostRef.current = Math.max(0, speechBoostRef.current * 0.94);

      let target: number[];
      if (prefersReducedMotion) {
        const steady = 0.32 + speechBoostRef.current * 0.25;
        target = Array.from({ length: DEFAULT_WAVEFORM_BARS }, (_, i) => {
          const center = (DEFAULT_WAVEFORM_BARS - 1) / 2;
          const rel = (i - center) / center;
          return Math.max(MIN_BAR_LEVEL, steady * Math.exp(-1.5 * rel * rel));
        });
      } else if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        const liveBars = computeWaveformBarsFromFrequencyData(freqData, DEFAULT_WAVEFORM_BARS);
        const livePeak = computePeakLevel(liveBars);
        // Blend subtle speech cadence if mic hardware is muted/quiet while SpeechRecognition streams
        target =
          livePeak < 0.14 && speechBoostRef.current > 0.15
            ? computeSyntheticVoiceBars(
                now - startMs,
                DEFAULT_WAVEFORM_BARS,
                speechBoostRef.current,
              )
            : liveBars;
      } else {
        target = computeSyntheticVoiceBars(
          now - startMs,
          DEFAULT_WAVEFORM_BARS,
          speechBoostRef.current,
        );
      }

      const smoothed = smoothWaveformBars(barsRef.current, target);
      barsRef.current = smoothed;
      setBars(smoothed);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      if (audioCtx && audioCtx.state !== "closed") {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [active, demoMode, prefersReducedMotion]);

  const peak = computePeakLevel(bars);
  const signalStrengthLabel =
    peak >= 0.62 ? "Strong Voice" : peak >= 0.26 ? "Voice Detected" : "Listening...";

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="voice-waveform-panel"
          data-testid="voice-waveform-visualizer"
          data-waveform-mode={audioMode}
          role="region"
          aria-label="Live voice dictation audio waveform"
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
          animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-hidden"
        >
          <div className="rounded-xl bg-[#121720] dark:bg-[#0B111A] border border-[#E54D3D]/45 px-4 py-3 text-white shadow-sm space-y-2.5">
            {/* Top Status & Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                  {!prefersReducedMotion && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E54D3D] opacity-75" />
                  )}
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#E54D3D]" />
                </span>
                <span className="font-display font-bold tracking-tight text-white">
                  Live Voice Transcription
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-white/10 font-mono text-[10.5px] font-semibold text-slate-200">
                  {LANG_LABEL[voiceLang]}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[10.5px] text-slate-400">
                  {audioMode === "live-mic" ? (
                    <>
                      <Mic className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                      <span>Live Mic</span>
                    </>
                  ) : (
                    <>
                      <AudioLines className="w-3 h-3 text-amber-400" aria-hidden="true" />
                      <span>{demoMode ? "Simulated Radio Feed" : "Speech Cadence"}</span>
                    </>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`font-mono text-[10.5px] font-semibold ${
                    peak >= 0.62
                      ? "text-[#F87171]"
                      : peak >= 0.26
                        ? "text-emerald-400"
                        : "text-slate-400"
                  }`}
                >
                  {signalStrengthLabel}
                </span>
                <span
                  data-testid="voice-elapsed-timer"
                  className="font-mono text-[11.5px] font-bold text-white tabular-nums"
                >
                  {formatVoiceElapsed(active ? elapsedSec : 0)}
                </span>
                <button
                  type="button"
                  onClick={onStop}
                  data-testid="waveform-stop-btn"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E54D3D] hover:bg-[#CF3C2D] text-white text-[11px] font-semibold transition-colors"
                >
                  <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </div>
            </div>

            {/* Mirrored 60-Bar Live Acoustic Waveform */}
            <div
              className="relative h-16 w-full rounded-lg bg-slate-950/80 border border-white/10 px-3.5 py-2 flex items-center justify-between gap-[2px] sm:gap-[4px] overflow-hidden"
              aria-hidden="true"
            >
              <div className="pointer-events-none absolute inset-x-3 top-1/2 h-px bg-white/10" />
              {bars.map((level, idx) => {
                const heightPx = Math.round(6 + Math.max(0, Math.min(1, level)) * 44);
                const barTone =
                  level >= 0.68
                    ? "bg-[#E54D3D] shadow-[0_0_10px_rgba(229,77,61,0.65)]"
                    : level >= 0.44
                      ? "bg-[#F97316]"
                      : level >= 0.24
                        ? "bg-amber-400/90"
                        : "bg-slate-600/85";

                return (
                  <span
                    key={idx}
                    data-testid="waveform-bar"
                    className={`relative z-10 flex-1 max-w-[6px] min-w-[2px] rounded-full transition-[height,background-color] duration-75 ease-out ${barTone}`}
                    style={{ height: `${heightPx}px` }}
                  />
                );
              })}
            </div>

            {/* Live Interim Transcript Preview */}
            <div
              aria-live="polite"
              data-testid="voice-interim-transcript"
              className="flex items-center justify-between gap-2 text-[11.5px] text-slate-300 min-h-[18px]"
            >
              {interimTranscript.trim() ? (
                <p className="truncate italic text-slate-100">“{interimTranscript.trim()}”</p>
              ) : (
                <p className="text-slate-400 truncate">
                  Speak clearly in English, Hindi, or Bengali — phone numbers are masked
                  automatically on submit.
                </p>
              )}
              <span className="font-mono text-[10px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                {Math.round(peak * 100)}% lvl
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
