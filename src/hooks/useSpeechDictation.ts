import { useCallback, useEffect, useRef, useState } from "react";
import { useLatestRef } from "./useLatestRef";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results?: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface UseSpeechDictationParams {
  lang: string;
  /** Receives the top transcript alternative of each recognition result. */
  onTranscript: (text: string) => void;
  /** Called when the browser has no SpeechRecognition implementation. */
  onUnavailable?: () => void;
}

/**
 * Single-shot voice dictation for the citizen SOS form: toggle starts one
 * recognition session and appends its best transcript via `onTranscript`.
 * The recognition instance is stopped on unmount.
 */
export function useSpeechDictation({
  lang,
  onTranscript,
  onUnavailable,
}: UseSpeechDictationParams) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const langRef = useLatestRef(lang);
  const transcriptRef = useLatestRef(onTranscript);
  const unavailableRef = useLatestRef(onUnavailable);
  const listeningRef = useLatestRef(listening);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }, []);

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
      unavailableRef.current?.();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = langRef.current;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        transcriptRef.current(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }, [langRef, listeningRef, stop, transcriptRef, unavailableRef]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  return { listening, toggle, stop };
}
