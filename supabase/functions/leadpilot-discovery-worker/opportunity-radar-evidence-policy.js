import { matchSourceLocationEvidence } from "./location-evidence-policy.js";

/**
 * Keep opportunity-radar evidence inside the same locality boundary as buyer
 * qualification. Search-query text is deliberately not accepted as evidence.
 */
export function filterOpportunityRadarEvidence(items = [], configuredServiceAreas = []) {
  const rows = Array.isArray(items) ? items : [];
  const areas = Array.isArray(configuredServiceAreas)
    ? configuredServiceAreas.map((area) => typeof area === "string" ? area : [area?.city, area?.state].filter(Boolean).join(", ")).filter(Boolean)
    : [];
  if (!areas.length) return rows;
  return rows.filter((item) => {
    const sourceText = [item?.title, item?.description].filter(Boolean).join(" ");
    return matchSourceLocationEvidence(sourceText, areas).matched;
  });
}
