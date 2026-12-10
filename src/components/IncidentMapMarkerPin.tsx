import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Urgency } from "../types/incident";
import { getMarkerEntranceConfig, getMarkerSelectionConfig } from "../utils/markerArrival";

interface IncidentMapMarkerPinProps {
  clusterId: string;
  urgency: Urgency;
  reportCount: number;
  isRouted: boolean;
  isSelected?: boolean;
  isNewArrival: boolean;
  staggerIndex: number;
}

const URGENCY_THEME: Record<
  Urgency,
  { pinBg: string; ringBorder: string; badgeBg: string; symbol: string }
> = {
  Critical: {
    pinBg: "bg-[#E54D3D]",
    ringBorder: "border-[#E54D3D]",
    badgeBg: "bg-[#E54D3D]",
    symbol: "!",
  },
  High: {
    pinBg: "bg-[#F59E0B]",
    ringBorder: "border-[#F59E0B]",
    badgeBg: "bg-[#D97706]",
    symbol: "!",
  },
  Medium: {
    pinBg: "bg-[#3B82F6]",
    ringBorder: "border-[#3B82F6]",
    badgeBg: "bg-[#2563EB]",
    symbol: "✓",
  },
  Low: {
    pinBg: "bg-[#94A3B8]",
    ringBorder: "border-[#94A3B8]",
    badgeBg: "bg-slate-600",
    symbol: "✓",
  },
};

export function IncidentMapMarkerPin({
  clusterId,
  urgency,
  reportCount,
  isRouted,
  isSelected = false,
  isNewArrival,
  staggerIndex,
}: IncidentMapMarkerPinProps) {
  const prefersReducedMotion = useReducedMotion();
  const theme = URGENCY_THEME[urgency];
  const cfg = getMarkerEntranceConfig(urgency, isNewArrival, staggerIndex);
  const selectionCfg = getMarkerSelectionConfig(urgency);
  const shockwaves = Array.from({ length: cfg.shockwaveCount }, (_, idx) => idx);

  const pinAnimate = prefersReducedMotion
    ? { opacity: 1 }
    : isSelected
      ? { opacity: 1, y: selectionCfg.liftY, scale: selectionCfg.selectedScale }
      : { opacity: 1, y: 0, scale: 1 };

  const pinTransition = prefersReducedMotion
    ? { duration: 0.18 }
    : isSelected
      ? {
          type: "spring" as const,
          stiffness: 360,
          damping: 20,
          mass: 0.72,
          delay: 0,
        }
      : {
          type: "spring" as const,
          stiffness: cfg.stiffness,
          damping: cfg.damping,
          mass: cfg.mass,
          delay: cfg.delaySec,
        };

  return (
    <div
      data-testid="incident-marker-pin"
      data-marker-id={clusterId}
      data-marker-arrival={isNewArrival ? "new" : "existing"}
      data-marker-selected={isSelected ? "true" : "false"}
      data-marker-urgency={urgency}
      className="relative flex flex-col items-center justify-center w-[28px] h-[34px] select-none"
    >
      {/* Selected Marker Multi-Layer Glowing Ring Effect */}
      <AnimatePresence>
        {isSelected && (
          <motion.div
            key="selection-glow-group"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.12 : 0.24 }}
            className="pointer-events-none absolute top-[12px] left-[14px] -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
            aria-hidden="true"
          >
            {/* Soft breathing radiant ambient aura */}
            <motion.span
              data-testid="marker-selection-glow"
              initial={
                prefersReducedMotion ? { opacity: 0.9, scale: 1 } : { opacity: 0, scale: 0.45 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 0.9, scale: 1 }
                  : {
                      opacity: [0.72, 1, 0.72],
                      scale: [0.95, 1.15, 0.95],
                    }
              }
              exit={{ opacity: 0, scale: 0.5 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.15 }
                  : {
                      opacity: {
                        duration: selectionCfg.pulseDurationSec,
                        repeat: Infinity,
                        ease: "easeInOut",
                      },
                      scale: {
                        duration: selectionCfg.pulseDurationSec,
                        repeat: Infinity,
                        ease: "easeInOut",
                      },
                    }
              }
              className="absolute w-[68px] h-[68px] rounded-full"
              style={{
                background: `radial-gradient(circle, ${selectionCfg.haloFillRgba} 0%, ${selectionCfg.outerGlowRgba} 48%, rgba(0,0,0,0) 74%)`,
                boxShadow: `0 0 26px 6px ${selectionCfg.outerGlowRgba}`,
              }}
            />

            {/* Crisp luminous lock-on ring */}
            <motion.span
              data-testid="marker-selection-ring"
              initial={
                prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.45 }
              }
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.55 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.15 }
                  : { type: "spring", stiffness: 350, damping: 22 }
              }
              className="absolute w-[50px] h-[50px] rounded-full"
              style={{
                border: `2.5px solid ${selectionCfg.ringHex}`,
                boxShadow: `0 0 16px 3px ${selectionCfg.glowRgba}, inset 0 0 10px ${selectionCfg.outerGlowRgba}`,
              }}
            />

            {/* Expanding outer luminous glow wave */}
            {!prefersReducedMotion && (
              <motion.span
                data-testid="marker-selection-ripple"
                initial={{ scale: 0.95, opacity: 0.9 }}
                animate={{ scale: selectionCfg.rippleScale, opacity: 0 }}
                transition={{
                  duration: selectionCfg.pulseDurationSec,
                  repeat: Infinity,
                  repeatDelay: 0.25,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="absolute w-[44px] h-[44px] rounded-full"
                style={{
                  border: `2px solid ${selectionCfg.ringHex}`,
                  boxShadow: `0 0 14px 2px ${selectionCfg.glowRgba}`,
                }}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating "NEW" callout tag for newly arrived emergency markers */}
      <AnimatePresence>
        {isNewArrival && (
          <motion.span
            key="new-arrival-tag"
            data-testid="new-marker-badge"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.65 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: isSelected ? -5 : 0, scale: 1 }
            }
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -5, scale: 0.8 }}
            transition={{
              type: "spring",
              stiffness: 460,
              damping: 22,
              delay: prefersReducedMotion ? 0 : 0.12,
            }}
            className={`pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-md ${theme.badgeBg} text-white font-mono text-[9px] font-extrabold tracking-wider uppercase shadow-md border border-white/85 whitespace-nowrap z-20`}
          >
            NEW
          </motion.span>
        )}
      </AnimatePresence>

      {/* Expanding Framer Motion attention shockwave rings on new arrival */}
      {!prefersReducedMotion &&
        isNewArrival &&
        shockwaves.map((waveIdx) => (
          <motion.span
            key={`shockwave-${waveIdx}`}
            data-testid="marker-shockwave-ring"
            initial={{ scale: 0.65, opacity: 0.92 }}
            animate={{ scale: cfg.shockwaveScale, opacity: 0 }}
            transition={{
              duration: cfg.shockwaveDurationSec,
              delay: waveIdx * 0.34,
              repeat: 2,
              repeatDelay: 0.35,
              ease: [0.16, 1, 0.3, 1],
            }}
            className={`pointer-events-none absolute top-0 left-0 w-[28px] h-[28px] rounded-full border-[2.5px] ${theme.ringBorder}`}
            aria-hidden="true"
          />
        ))}

      {/* Persistent radar pulse for Critical P0 or actively routed incident (yields cleanly when selected) */}
      {(urgency === "Critical" || isRouted) && !isSelected && !prefersReducedMotion && (
        <span
          className={`p0-radar-ring pointer-events-none absolute top-0 left-0 w-[28px] h-[28px] rounded-full border-[2.5px] ${theme.ringBorder}`}
          aria-hidden="true"
        />
      )}

      {/* Main animated teardrop pin */}
      <motion.div
        initial={
          prefersReducedMotion
            ? { opacity: 0 }
            : { opacity: 0, y: -cfg.dropDistancePx, scale: cfg.initialScale }
        }
        animate={pinAnimate}
        whileHover={
          prefersReducedMotion
            ? undefined
            : {
                scale: isSelected ? selectionCfg.selectedScale : 1.09,
                y: isSelected ? selectionCfg.liftY : -2,
              }
        }
        transition={pinTransition}
        className="relative flex flex-col items-center origin-bottom z-10"
      >
        <div
          className={`w-[28px] h-[28px] rounded-full rounded-bl-none -rotate-45 ${theme.pinBg} border-[2.5px] border-white flex items-center justify-center transition-shadow duration-200`}
          style={{
            boxShadow: isSelected
              ? `0 0 0 2px rgba(255,255,255,0.92), 0 0 18px 4px ${selectionCfg.glowRgba}, 0 6px 16px rgba(0,0,0,0.5)`
              : "0 4px 12px rgba(0,0,0,0.45)",
          }}
        >
          <span
            className="rotate-45 text-white flex items-center justify-center"
            aria-hidden="true"
          >
            {theme.symbol === "!" ? (
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M6 2.2v4.3"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <circle cx="6" cy="9.4" r="1.15" fill="currentColor" />
              </svg>
            ) : (
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M2.5 6.3l2.3 2.3 4.7-4.8"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </span>
        </div>

        {/* Merged report counter pill (pops softly whenever reportCount increments) */}
        {reportCount > 1 && (
          <motion.span
            key={reportCount}
            initial={prefersReducedMotion ? false : { scale: 0.6 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 20 }}
            className="absolute -top-1.5 -right-2 bg-[#0F172A] text-white text-[10px] font-bold rounded-full px-1.5 py-[1px] border-[1.5px] border-white leading-tight font-mono tabular-nums"
          >
            {reportCount}
          </motion.span>
        )}
      </motion.div>
    </div>
  );
}
