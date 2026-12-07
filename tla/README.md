# Atelier Gate TLA+ State Machine Verification Suite

Every implicit state machine across Atelier Gate (`src/`, `server/`, `api/`) has been extracted into an explicit finite state machine and modeled 1-to-1 in TLA+.

## State Machine Registry

| # | State Machine | Implementation | TLA+ Spec | Verified Properties |
|---|---|---|---|---|
| 1 | `EvaluationMachine` | `src/lib/machines/evaluationMachine.ts` | `tla/EvaluationMachine.tla` | `TypeOK`, `SafetyInv` |
| 2 | `VisualApprovalMachine` | `src/lib/machines/visualApprovalMachine.ts` | `tla/VisualApprovalMachine.tla` | `TypeOK`, `ApprovalConsistencyInv`, `StrictTwoConditionHintInv` |
| 3 | `HandoffPackMachine` | `src/lib/machines/handoffPackMachine.ts` | `tla/HandoffPackMachine.tla` | `TypeOK`, `SafetyInv`, `ReceiptFreshnessInv` |
| 4 | `CanvasPointerMachine` | `src/lib/machines/canvasPointerMachine.ts` | `tla/CanvasPointerMachine.tla` | `TypeOK`, `MutualExclusionInv`, `AlwaysReturnsToIdle` |
| 5 | `WorkspaceChromeMachine` | `src/lib/machines/workspaceChromeMachine.ts` | `tla/WorkspaceChromeMachine.tla` | `TypeOK`, `OverlayMutualExclusionInv`, `DragDepthConsistencyInv` |
| 6 | `PinboardMachine` | `src/lib/machines/pinboardMachine.ts` | `tla/PinboardMachine.tla` | `TypeOK`, `PinPlacementSafetyInv` |
| 7 | `OAuthCredentialMachine` | `server/machines/oauthMachine.mjs` | `tla/OAuthCredentialMachine.tla` | `TypeOK`, `SingleFlightRefreshInv`, `CredentialPresenceInv`, `RefreshAlwaysCompletes` |
| 8 | `GarmentGateRoutingMachine` | `server/machines/gateRoutingMachine.mjs` | `tla/GarmentGateRoutingMachine.tla` | `TypeOK`, `ReadySealOnlyWhenAllEightPassInv`, `SplitOnlyOnLowConfidenceMessageInv`, `AllGatesReadyInv` |
| 9 | `AtelierGateSystem` (Composed) | `src/App.tsx` + `src/lib/machines/*` | `tla/AtelierGateSystem.tla` | `TypeOK`, `CrossMachineEvalProjectInv`, `CrossMachineApprovalProjectInv`, `CrossMachineHandoffFreshnessInv`, `CrossMachineFencingInv` |

## Running Verification

```bash
pnpm run verify:tla
pnpm run verify:machines
pnpm run verify
```
