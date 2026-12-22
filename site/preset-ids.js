export const WORKSPACE_PRESET_IDS = Object.freeze([
  "draped-maxi",
  "clo-myz0571",
  "ivory-corset",
  "clo-fuz0473",
  "clo-sya0942",
  "honey-halter",
  "pink-mermaid",
  "charcoal-knit",
]);

const presets = new Set(WORKSPACE_PRESET_IDS);
const customProject = /^custom-\d{13}$/;
const directionSuffix = /__dir-[a-z]-\d{13}$/;

export function workspacePresetId(value) {
  if (typeof value !== "string") return null;
  const base = value.replace(directionSuffix, "");
  if (presets.has(base)) return base;
  return base === "custom" || customProject.test(base) ? "custom" : null;
}

export function workspaceProjectId(value) {
  return value !== "custom" && workspacePresetId(value) ? value : null;
}
