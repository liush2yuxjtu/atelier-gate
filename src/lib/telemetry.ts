import {
  getDeveloperClaim,
  getTelemetryHeaders,
  setDeveloperClaim,
  trackTelemetry,
} from "../../site/telemetry.js";
import type { ApprovalPresetId, ElementKind, GateKey } from "./types";
import { workspacePresetId } from "../../site/preset-ids.js";

type CardContext = {
  cardKind?: Exclude<ElementKind, "source_board">;
  gateKey?: GateKey;
};

type WorkspaceEvents = {
  app_session_start: undefined;
  project_preset_select: undefined;
  project_create_new: undefined;
  project_reset_canvas: undefined;
  asset_upload_photo: { side: "front" | "back" };
  asset_upload_dxf: undefined;
  asset_canvas_drop: { fileCount: number; hasPhoto: boolean; hasDxf: boolean };
  eval_started: undefined;
  card_opened: undefined;
  card_confirmed: undefined;
  photo_pin_added: undefined;
  talk_prompt_sent: undefined;
  disambiguation_picked: undefined;
  ui_panel_toggle: { panel: "catalog" | "review" | "tray" | "tray_collapse" | "ai_strip"; open: boolean };
  gate_milestone_reached: { gatesPassed: number };
  approval_card_opened: { approvalPreset?: ApprovalPresetId };
  approval_image_requested: { approvalPreset: ApprovalPresetId };
  approval_decision: { approvalPreset: ApprovalPresetId; decision: "approved" | "rejected" };
  approval_review_sheet_exported: { approvalPreset: ApprovalPresetId };
  handoff_export_requested: { format: "zip" | "gallery" };
  handoff_pack_downloaded: { format: "zip" };
};

export { getDeveloperClaim, getTelemetryHeaders, setDeveloperClaim };

export function trackWorkspace<T extends keyof WorkspaceEvents>(
  event: T,
  projectId: string,
  ...details: WorkspaceEvents[T] extends undefined
    ? [properties?: undefined, card?: CardContext]
    : [properties: WorkspaceEvents[T], card?: CardContext]
) {
  const [properties, card] = details;
  const presetId = workspacePresetId(projectId) ?? undefined;
  trackTelemetry(event, { presetId, projectId, ...card }, properties);
}
