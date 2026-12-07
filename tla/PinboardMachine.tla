--------------------------- MODULE PinboardMachine ---------------------------
VARIABLES
  stageView,     \* "front" | "back" | "flat"
  pinPhase,      \* "inspect" | "placing"
  pinRole,       \* "none" | "craft" | "splice" | "exclude" | "color"
  hasFrontImage, \* BOOLEAN
  hasBackImage   \* BOOLEAN

vars == <<stageView, pinPhase, pinRole, hasFrontImage, hasBackImage>>

StageViews == {"front", "back", "flat"}
PinPhases == {"inspect", "placing"}
PinRoles == {"craft", "splice", "exclude", "color"}

ActiveViewHasImage ==
  IF stageView = "front" THEN hasFrontImage
  ELSE IF stageView = "back" THEN hasBackImage
  ELSE FALSE

TypeOK ==
  /\ stageView \in StageViews
  /\ pinPhase \in PinPhases
  /\ pinRole \in (PinRoles \cup {"none"})
  /\ hasFrontImage \in BOOLEAN
  /\ hasBackImage \in BOOLEAN

\* Pin placement can ONLY be armed on a non-flat view that has an image loaded
PinPlacementSafetyInv ==
  /\ (pinPhase = "placing") => (stageView # "flat" /\ ActiveViewHasImage /\ pinRole # "none")
  /\ (pinPhase = "inspect") => (pinRole = "none")

Init ==
  /\ stageView = "front"
  /\ pinPhase = "inspect"
  /\ pinRole = "none"
  /\ hasFrontImage = TRUE
  /\ hasBackImage = FALSE

SetStageView(v) ==
  /\ v \in StageViews
  /\ stageView' = v
  /\ pinPhase' = "inspect"
  /\ pinRole' = "none"
  /\ UNCHANGED <<hasFrontImage, hasBackImage>>

TogglePinRole(r) ==
  /\ r \in PinRoles
  /\ IF stageView = "flat" \/ ~ActiveViewHasImage
     THEN /\ pinPhase' = "inspect"
          /\ pinRole' = "none"
     ELSE IF pinPhase = "placing" /\ pinRole = r
          THEN /\ pinPhase' = "inspect"
               /\ pinRole' = "none"
          ELSE /\ pinPhase' = "placing"
               /\ pinRole' = r
  /\ UNCHANGED <<stageView, hasFrontImage, hasBackImage>>

CommitPin ==
  /\ pinPhase = "placing"
  /\ ActiveViewHasImage
  /\ pinPhase' = "inspect"
  /\ pinRole' = "none"
  /\ UNCHANGED <<stageView, hasFrontImage, hasBackImage>>

SyncImages(nextFront, nextBack) ==
  /\ nextFront \in BOOLEAN
  /\ nextBack \in BOOLEAN
  /\ hasFrontImage' = nextFront
  /\ hasBackImage' = nextBack
  /\ LET nextHasImg == IF stageView = "front" THEN nextFront ELSE IF stageView = "back" THEN nextBack ELSE FALSE
     IN IF pinPhase = "placing" /\ ~nextHasImg
        THEN /\ pinPhase' = "inspect"
             /\ pinRole' = "none"
        ELSE UNCHANGED <<pinPhase, pinRole>>
  /\ UNCHANGED stageView

Next ==
  \/ \E v \in StageViews : SetStageView(v)
  \/ \E r \in PinRoles : TogglePinRole(r)
  \/ CommitPin
  \/ \E f, b \in BOOLEAN : SyncImages(f, b)

Spec == Init /\ [][Next]_vars

=============================================================================
