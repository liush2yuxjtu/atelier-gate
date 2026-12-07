export * from "./gateRoutingMachine.mjs";
export * from "./oauthMachine.mjs";

export const SERVER_STATE_MACHINES = Object.freeze([
  {
    id: "oauth_credential",
    name: "OAuthCredentialMachine",
    tlaSpec: "tla/OAuthCredentialMachine.tla",
    sourceFile: "server/machines/oauthMachine.mjs",
    states: [
      "unconfigured",
      "valid",
      "expiring_soon",
      "refreshing",
      "fallback_existing",
    ],
  },
  {
    id: "garment_gate_routing",
    name: "GarmentGateRoutingMachine",
    tlaSpec: "tla/GarmentGateRoutingMachine.tla",
    sourceFile: "server/machines/gateRoutingMachine.mjs",
    states: [
      "blank",
      "collecting_gates",
      "split_disambiguation",
      "all_gates_ready",
    ],
  },
]);
