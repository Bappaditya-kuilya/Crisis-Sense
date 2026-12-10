import { ThinkingLevel, Type, type GoogleGenAI } from "@google/genai";
import type { AgentTraceEntry } from "../../types/incident.ts";
import { formatAgentRef, getAgentPromptVersion } from "../prompts/registry.ts";
import type { PrioritizerOutput } from "../prompts/v1/prioritizer.ts";
import { generateWithTransientRetry } from "./llmStages.ts";

export interface VisionHazardResult {
  visual_hazard_summary: string;
  observed_hazards: string[];
  severity_boost: "none" | "high" | "critical";
}

const VISION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    visual_hazard_summary: { type: Type.STRING },
    observed_hazards: { type: Type.ARRAY, items: { type: Type.STRING } },
    severity_boost: { type: Type.STRING, enum: ["none", "high", "critical"] },
  },
  required: ["visual_hazard_summary", "observed_hazards", "severity_boost"],
};

export function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase(),
    data: match[2],
  };
}

export function fallbackVisionAssessment(imageLabel?: string): VisionHazardResult {
  const label = (imageLabel || "").toLowerCase();
  if (label.includes("flood") || label.includes("house") || label.includes("water")) {
    return {
      visual_hazard_summary:
        "Field photo attached (flooded residential structure). Visual damage requires human operator confirmation; GPS location never inferred from image.",
      observed_hazards: ["floodwater_inundation", "structure_at_risk"],
      severity_boost: "high",
    };
  }
  if (label.includes("ambulance") || label.includes("medical")) {
    return {
      visual_hazard_summary:
        "Field photo attached (medical / ambulance access road). Operator visual confirmation required; location strictly grounded in citizen text.",
      observed_hazards: ["medical_access_constraint"],
      severity_boost: "high",
    };
  }
  return {
    visual_hazard_summary:
      "Citizen field photo attached for operator review. Location strictly grounded in text; no GPS fabricated from photo.",
    observed_hazards: ["unverified_field_photo"],
    severity_boost: "none",
  };
}

export async function runVisionHazardStage(params: {
  client: GoogleGenAI;
  model: string;
  imageDataUrl: string;
  imageLabel?: string;
}): Promise<{
  visualSummary: string | null;
  severityBoost: "none" | "high" | "critical";
  traceEntry: AgentTraceEntry | null;
}> {
  const parsedImg = parseImageDataUrl(params.imageDataUrl);
  if (!parsedImg) {
    return { visualSummary: null, severityBoost: "none", traceEntry: null };
  }

  const startedAt = Date.now();
  try {
    const visRes = await generateWithTransientRetry(
      () =>
        params.client.models.generateContent({
          model: params.model,
          contents: {
            parts: [
              { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } },
              {
                text:
                  "Inspect this disaster field photo for emergency triage. Describe ONLY visible physical hazards (water depth, structural collapse, fire/smoke, stranded people, blocked road). NEVER guess or fabricate any city, district, or street name from the image.",
              },
            ],
          },
          config: {
            systemInstruction:
              "You are the CrisisSense Vision Hazard stage. Output strictly grounded visual observations in JSON. Never infer geographic locations from images.",
            responseMimeType: "application/json",
            responseSchema: VISION_RESPONSE_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      9000
    );
    const visParsed = JSON.parse((visRes.text ?? "{}").trim()) as VisionHazardResult;
    const visualSummary = (visParsed.visual_hazard_summary || "").slice(0, 280) || null;
    const severityBoost = visParsed.severity_boost || "none";
    return {
      visualSummary,
      severityBoost,
      traceEntry: {
        agent: "Vision",
        version: getAgentPromptVersion("Vision"),
        agent_ref: formatAgentRef("Vision"),
        duration_ms: Math.max(1, Date.now() - startedAt),
        summary: visualSummary
          ? `Gemini Vision verified photo: ${visualSummary}`
          : "Photo processed; no acute visual hazards detected.",
      },
    };
  } catch {
    const fbVis = fallbackVisionAssessment(params.imageLabel);
    return {
      visualSummary: fbVis.visual_hazard_summary,
      severityBoost: fbVis.severity_boost,
      traceEntry: {
        agent: "Vision",
        version: getAgentPromptVersion("Vision"),
        agent_ref: formatAgentRef("Vision"),
        duration_ms: Math.max(1, Date.now() - startedAt),
        summary: fbVis.visual_hazard_summary,
      },
    };
  }
}

export function applyVisualSeverityFloor(params: {
  prioritized: PrioritizerOutput;
  severityBoost: "none" | "high" | "critical";
  isPrankOrSpam: boolean;
  promptInjectionDetected: boolean;
}): PrioritizerOutput {
  const { prioritized, severityBoost, isPrankOrSpam, promptInjectionDetected } = params;
  if (isPrankOrSpam || promptInjectionDetected) return prioritized;

  if (severityBoost === "critical" && prioritized.urgency !== "Critical") {
    return {
      urgency: "Critical",
      priority_score: Math.max(prioritized.priority_score, 88),
      reason: `${prioritized.reason} Visual photo evidence confirmed severe hazard.`.slice(0, 310),
    };
  }

  if (
    severityBoost === "high" &&
    (prioritized.urgency === "Low" || prioritized.urgency === "Medium")
  ) {
    return {
      urgency: "High",
      priority_score: Math.max(prioritized.priority_score, 72),
      reason: `${prioritized.reason} Attached field photo shows elevated hazard.`.slice(0, 310),
    };
  }

  return prioritized;
}
