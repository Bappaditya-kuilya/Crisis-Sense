export interface SosMessageParts {
  message: string;
  location: string;
  peopleCount: string;
  hasInjury: boolean;
}

/**
 * Composes the citizen SOS triage message from the portal form fields,
 * appending affected-people and injury details when provided.
 */
export function composeSosMessage({
  message,
  location,
  peopleCount,
  hasInjury,
}: SosMessageParts): string {
  const parsedPeople = Number.parseInt(peopleCount, 10);
  const peoplePhrase =
    peopleCount.trim() && parsedPeople > 0 ? `${parsedPeople} people affected.` : "";
  const injuryPhrase = hasInjury ? "Injured person needs urgent medical ambulance." : "";
  return `SOS near ${location}: ${message} ${peoplePhrase} ${injuryPhrase}`.trim();
}
