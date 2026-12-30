import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const panels = readFileSync(
  new URL("../../../../src/components/workspace/UnifiedStagePanels.tsx", import.meta.url),
  "utf8",
);
const app = readFileSync(new URL("../../../../src/App.tsx", import.meta.url), "utf8");

test("workspace panels contain no dynamic costing code", () => {
  assert.doesNotMatch(
    panels,
    /\b(?:CraftCostingStage|buildDynamicCraftOps|CraftOpRow|applyQualityTierToSpec|smv|totalSmv|unitPrice)\b|act\.craft|["']craft\.|¥/,
  );
});

test("the app does not render a costing stage or act button", () => {
  assert.doesNotMatch(app, /\bCraftCostingStage\b|\[\s*["']craft["']|\bact\.craft\b/);
});

test("WorkspaceAct supports only clarify and fit3d", () => {
  assert.match(panels, /\btype\s+WorkspaceAct\s*=\s*"clarify"\s*\|\s*"fit3d"\s*;/);
});
