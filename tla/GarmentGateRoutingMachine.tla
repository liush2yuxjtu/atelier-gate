--------------------- MODULE GarmentGateRoutingMachine ---------------------
EXTENDS Naturals, FiniteSets

Gates == {"views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern"}
GateCards == {"view_pair", "color_sampling", "fabric_drape", "landmark_pins", "sleeve_armhole", "silhouette_stage", "closure_studio", "dxf_frame"}
Phases == {"blank", "collecting_gates", "split_disambiguation", "all_gates_ready"}
ConfClasses == {"none", "low", "high"}

VARIABLES
  hasInput,        \* BOOLEAN
  passedGates,     \* subset of Gates
  hasMessage,      \* BOOLEAN
  confidenceClass, \* "none" | "low" | "high"
  phase,           \* Phases
  nextElement      \* GateCards \cup {"ready_seal"}

vars == <<hasInput, passedGates, hasMessage, confidenceClass, phase, nextElement>>

AllEightPassed == passedGates = Gates

FirstUnpassedCard(pg) ==
  IF "views" \notin pg THEN "view_pair"
  ELSE IF "color" \notin pg THEN "color_sampling"
  ELSE IF "fabric" \notin pg THEN "fabric_drape"
  ELSE IF "trim" \notin pg THEN "landmark_pins"
  ELSE IF "sleeve" \notin pg THEN "sleeve_armhole"
  ELSE IF "silhouette" \notin pg THEN "silhouette_stage"
  ELSE IF "closure" \notin pg THEN "closure_studio"
  ELSE IF "pattern" \notin pg THEN "dxf_frame"
  ELSE "ready_seal"

TypeOK ==
  /\ hasInput \in BOOLEAN
  /\ passedGates \subseteq Gates
  /\ hasMessage \in BOOLEAN
  /\ confidenceClass \in ConfClasses
  /\ phase \in Phases
  /\ nextElement \in (GateCards \cup {"ready_seal"})

ReadySealOnlyWhenAllEightPassInv ==
  (hasInput /\ AllEightPassed) <=> (nextElement = "ready_seal")

SplitOnlyOnLowConfidenceMessageInv ==
  (phase = "split_disambiguation") <=> (hasInput /\ hasMessage /\ confidenceClass = "low")

AllGatesReadyInv ==
  (phase = "all_gates_ready") => (hasInput /\ AllEightPassed /\ nextElement = "ready_seal" /\ ~(hasMessage /\ confidenceClass = "low"))

Init ==
  /\ hasInput = FALSE
  /\ passedGates = {}
  /\ hasMessage = FALSE
  /\ confidenceClass = "none"
  /\ phase = "blank"
  /\ nextElement = "view_pair"

ProvideInput ==
  /\ ~hasInput
  /\ hasInput' = TRUE
  /\ passedGates' = {}
  /\ hasMessage' = FALSE
  /\ confidenceClass' = "none"
  /\ phase' = "collecting_gates"
  /\ nextElement' = "view_pair"

ConfirmGate(g) ==
  /\ hasInput
  /\ g \in (Gates \ passedGates)
  /\ LET nextPassed == passedGates \cup {g}
         nextEl == FirstUnpassedCard(nextPassed)
     IN /\ passedGates' = nextPassed
        /\ hasMessage' = FALSE
        /\ confidenceClass' = "none"
        /\ nextElement' = nextEl
        /\ phase' = IF nextPassed = Gates THEN "all_gates_ready" ELSE "collecting_gates"
        /\ UNCHANGED hasInput

SendMessage(conf) ==
  /\ hasInput
  /\ conf \in {"low", "high"}
  /\ hasMessage' = TRUE
  /\ confidenceClass' = conf
  /\ phase' = IF conf = "low"
              THEN "split_disambiguation"
              ELSE IF passedGates = Gates
                   THEN "all_gates_ready"
                   ELSE "collecting_gates"
  /\ UNCHANGED <<hasInput, passedGates, nextElement>>

ResetBlank ==
  /\ hasInput' = FALSE
  /\ passedGates' = {}
  /\ hasMessage' = FALSE
  /\ confidenceClass' = "none"
  /\ phase' = "blank"
  /\ nextElement' = "view_pair"

Next ==
  \/ ProvideInput
  \/ \E g \in Gates : ConfirmGate(g)
  \/ \E c \in {"low", "high"} : SendMessage(c)
  \/ ResetBlank

Spec == Init /\ [][Next]_vars

=============================================================================
