import { useCallback, useEffect, useRef, useState } from "react";
import { useLatestRef } from "./useLatestRef";

export type VoiceLang = "en-IN" | "hi-IN" | "bn-IN";

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultItem> }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface UseVoiceDictationParams {
  lang: VoiceLang;
  /** Appends a finalized transcript chunk to the caller's text state. */
  onAppendText: (chunk: string) => void;
}

/**
 * Owns voice-dictation state for the intake workbench: live Web Speech
 * recognition plus a scripted demo-capture mode (timed phrase playback) used
 * when the browser has no SpeechRecognition or for guided demos. Recognition
 * instances and demo timers are cleaned up on unmount.
 */
export function useVoiceDictation({ lang, onAppendText }: UseVoiceDictationParams) {
  const [listening, setListening] = useState(false);
  const [demoActive, setDemoActive] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [usedDictation, setUsedDictation] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const demoTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const langRef = useLatestRef(lang);
  const appendRef = useLatestRef(onAppendText);
  const listeningRef = useLatestRef(listening);

  const clearDemoTimers = useCallback(() => {
    demoTimersRef.current.forEach((timer) => clearTimeout(timer));
    demoTimersRef.current = [];
  }, []);

  const stop = useCallback(() => {
    clearDemoTimers();
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
    setDemoActive(false);
    setInterimTranscript("");
  }, [clearDemoTimers]);

  const startDemoCapture = useCallback(
    (phrases: string[]) => {
      stop();
      setNotice(null);
      setListening(true);
      setDemoActive(true);
      setUsedDictation(true);

      phrases.forEach((phrase, idx) => {
        const interimTimer = setTimeout(
          () => {
            setInterimTranscript(phrase);
          },
          idx * 1250 + 200,
        );
        const commitTimer = setTimeout(
          () => {
            appendRef.current(phrase);
            setInterimTranscript("");
            if (idx === phrases.length - 1) {
              setListening(false);
              setDemoActive(false);
            }
          },
          (idx + 1) * 1250,
        );
        demoTimersRef.current.push(interimTimer, commitTimer);
      });
    },
    [appendRef, stop],
  );

  const toggle = useCallback(() => {
    if (listeningRef.current) {
      stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setNotice(
        "Browser Web Speech API is unavailable here. Use Voice Demo Capture to test live waveform transcription, or type below.",
      );
      return;
    }

    setNotice(null);
    setInterimTranscript("");
    setDemoActive(false);
    const rec = new SpeechRec();
    rec.lang = langRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let finalChunk = "";
      let liveInterim = "";
      const startIdx = event.resultIndex ?? 0;
      for (let i = startIdx; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res?.[0]?.transcript ?? "";
        if (!text) continue;
        if (res.isFinal) {
          finalChunk += `${text.trim()} `;
        } else {
          liveInterim += `${text} `;
        }
      }
      setInterimTranscript(liveInterim.trim());
      if (finalChunk.trim()) {
        setUsedDictation(true);
        appendRef.current(finalChunk.trim());
      }
    };
    rec.onerror = (event) => {
      setNotice(`Voice capture notice: ${event.error}`);
      setListening(false);
      setInterimTranscript("");
    };
    rec.onend = () => {
      setListening(false);
      setInterimTranscript("");
    };
    recognitionRef.current = rec;
    setListening(true);
    setUsedDictation(true);
    rec.start();
  }, [appendRef, langRef, listeningRef, stop]);

  const resetUsedDictation = useCallback(() => setUsedDictation(false), []);

  useEffect(() => {
    return () => {
      demoTimersRef.current.forEach((timer) => clearTimeout(timer));
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  return {
    listening,
    demoActive,
    interimTranscript,
    usedDictation,
    notice,
    toggle,
    startDemoCapture,
    stop,
    resetUsedDictation,
  };
}
