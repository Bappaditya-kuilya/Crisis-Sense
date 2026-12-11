import { useCallback, useEffect, useRef, useState } from "react";
import type { SimulateNightMessage } from "../types/incident";

interface UseSimulationReplayParams {
  onDispatchMessage: (msg: SimulateNightMessage) => Promise<unknown>;
}

export function useSimulationReplay({ onDispatchMessage }: UseSimulationReplayParams) {
  const [simMessages, setSimMessages] = useState<SimulateNightMessage[]>([]);
  const [simRunning, setSimRunning] = useState(false);
  const [simIndex, setSimIndex] = useState(0);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const simBusyRef = useRef(false);

  const stepSimulation = useCallback(async () => {
    if (simBusyRef.current) return;
    if (simIndex >= simMessages.length) {
      setSimRunning(false);
      return;
    }
    simBusyRef.current = true;
    try {
      const msg = simMessages[simIndex];
      await onDispatchMessage(msg);
      setSimIndex((prev) => prev + 1);
      if (simIndex + 1 >= simMessages.length) {
        setSimRunning(false);
      }
    } catch {
      setSimRunning(false);
    } finally {
      simBusyRef.current = false;
    }
  }, [simIndex, simMessages, onDispatchMessage]);

  useEffect(() => {
    if (!simRunning) return;
    if (simIndex >= simMessages.length) return;
    const delayMs = simSpeed === 2 ? 1200 : 2500;
    const timer = setTimeout(() => {
      void stepSimulation();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [simRunning, simIndex, simMessages.length, simSpeed, stepSimulation]);

  const togglePlay = useCallback(() => {
    setSimRunning((running) => !running);
  }, []);

  const startIfIdle = useCallback(() => {
    if (!simRunning && simIndex < simMessages.length) {
      setSimRunning(true);
    }
  }, [simRunning, simIndex, simMessages.length]);

  const resetSimulation = useCallback(() => {
    setSimRunning(false);
    setSimIndex(0);
  }, []);

  return {
    simMessages,
    setSimMessages,
    simRunning,
    simIndex,
    simSpeed,
    setSimSpeed,
    stepSimulation,
    togglePlay,
    startIfIdle,
    resetSimulation,
  };
}
