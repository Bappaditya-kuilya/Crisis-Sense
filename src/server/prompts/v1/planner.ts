import type { ResourceSuggestion, Urgency } from "../../../types/incident.ts";
import type { ExtractorOutput } from "./extractor.ts";

export const PROMPT_VERSION = "v1.0.0";

export function buildSuggestedResources(
  extracted: ExtractorOutput,
  urgency: Urgency,
  maskedMessage: string,
): ResourceSuggestion[] {
  if (extracted.is_prank_or_spam) {
    return [
      {
        rank: 1,
        team_or_resource: "Operator Verification Desk — No Field Dispatch",
        rationale:
          "Suspected prank or spam report. Verify and reject without allocating field units.",
        suggestion_only: true,
        operator_approved: false,
      },
    ];
  }

  const lower =
    `${maskedMessage} ${extracted.resources_needed.join(" ")} ${extracted.injuries ?? ""}`.toLowerCase();
  const suggestions: ResourceSuggestion[] = [];

  const pushUnique = (team_or_resource: string, rationale: string) => {
    if (suggestions.some((s) => s.team_or_resource === team_or_resource)) return;
    suggestions.push({
      rank: suggestions.length + 1,
      team_or_resource,
      rationale,
      suggestion_only: true,
      operator_approved: false,
    });
  };

  if (/(live wire|electric|current|shock|transformer|bijli)/i.test(lower)) {
    pushUnique(
      "WBSEDCL Electrical Isolation Crew (1 Rapid Utility Unit)",
      "De-energize reported live electrical hazard before rescue boats or foot teams enter water.",
    );
  }

  if (
    /(boat|nouka|naav|gala obdi|flood|jol|paani|trapped|atke|phase|fase|submerged|chhat)/i.test(
      lower,
    )
  ) {
    const boatCount = (extracted.people_count ?? 0) >= 8 ? 2 : 1;
    pushUnique(
      `NDRF Inflatable Rescue Boat (${boatCount} boat${boatCount > 1 ? "s" : ""}, ${boatCount * 3} crew)`,
      `${extracted.people_count ? `${extracted.people_count} people` : "Citizens"} reported in floodwater requiring safe water evacuation.`,
    );
  }

  if (
    extracted.injuries ||
    /(ambulance|bleeding|hurt|injured|chot|oxygen|unconscious|pregnant|doctor|medical|insulin)/i.test(
      lower,
    )
  ) {
    pushUnique(
      "108 Emergency Medical Ambulance & Trauma Kit",
      `Reported medical distress (${extracted.injuries ?? "injury/medical need"}) requires paramedic stabilization.`,
    );
  }

  if (/(drinking water|food|ration|baby food|milk|shelter|tarpaulin|medicine)/i.test(lower)) {
    pushUnique(
      "Relief Supply Kit (Clean Water, Dry Rations & First Aid)",
      "Citizen report indicates urgent essential supplies depletion.",
    );
  }

  if (/(tree|road block|embankment|breach|bridge|collapse|wall)/i.test(lower)) {
    pushUnique(
      "SDRF Debris Clearance & Embankment Engineering Team",
      "Clear obstructed access corridors or inspect reported embankment/structural hazard.",
    );
  }

  if (suggestions.length === 0) {
    if (urgency === "Critical" || urgency === "High") {
      pushUnique(
        "District Quick Response Team (QRT Reconnaissance Unit)",
        "High-priority citizen alert requires rapid field assessment after operator confirmation.",
      );
    } else {
      pushUnique(
        "Local Control Room Monitoring & Callback Verification",
        "Non-critical or incomplete report; monitor status and verify details with local ward focal point.",
      );
    }
  }

  return suggestions.slice(0, 4);
}
