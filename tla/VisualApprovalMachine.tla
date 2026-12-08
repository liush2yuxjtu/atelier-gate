----------------------- MODULE VisualApprovalMachine -----------------------
EXTENDS Naturals

CONSTANT MaxSeq

VARIABLES
  phase,          \* "idle" | "generating" | "pending_review" | "approved" | "regenerating" | "error"
  genSeq,         \* 0..MaxSeq monotonic generation/fence counter
  activeSeq,      \* 0 (none) | 1..MaxSeq
  inflight,       \* subset of 1..MaxSeq
  artifactStatus, \* "none" | "pending" | "approved" | "rejected"
  candidateCount, \* 0..2 number of generated candidates in tray
  selectedIdx,    \* 0 (none) | 1..2 active candidate index
  humanApproved,  \* BOOLEAN
  viewMode,       \* "generated" | "compare"
  hasInput,       \* BOOLEAN (front photo or DXF present)
  hasBackImage,   \* BOOLEAN
  allGatesPassed, \* BOOLEAN (8/8)
  hasError        \* BOOLEAN

vars == <<phase, genSeq, activeSeq, inflight, artifactStatus, candidateCount, selectedIdx, humanApproved, viewMode, hasInput, hasBackImage, allGatesPassed, hasError>>

Phases == {"idle", "generating", "pending_review", "approved", "regenerating", "error"}
ArtifactStatuses == {"none", "pending", "approved", "rejected"}
ViewModes == {"generated", "compare"}

IsBusy == phase \in {"generating", "regenerating"}

\* Strict 2-condition hint policy selector
ImageHintKind ==
  IF ~hasInput THEN "none"
  ELSE IF ~hasBackImage THEN "missing_input"
  ELSE IF allGatesPassed /\ ~humanApproved THEN "ready_finalize"
  ELSE "none"

TypeOK ==
  /\ phase \in Phases
  /\ genSeq \in 0..MaxSeq
  /\ activeSeq \in 0..MaxSeq
  /\ inflight \subseteq (1..MaxSeq)
  /\ artifactStatus \in ArtifactStatuses
  /\ candidateCount \in 0..2
  /\ selectedIdx \in 0..2
  /\ humanApproved \in BOOLEAN
  /\ viewMode \in ViewModes
  /\ hasInput \in BOOLEAN
  /\ hasBackImage \in BOOLEAN
  /\ allGatesPassed \in BOOLEAN
  /\ hasError \in BOOLEAN

ApprovalConsistencyInv ==
  /\ (phase = "approved") <=> (humanApproved /\ artifactStatus = "approved")
  /\ (phase \in {"pending_review", "approved"}) => (candidateCount >= 1 /\ selectedIdx >= 1 /\ selectedIdx <= candidateCount)
  /\ IsBusy <=> (activeSeq > 0 /\ activeSeq = genSeq)
  /\ IsBusy => (~humanApproved /\ ~hasError)
  /\ (phase = "pending_review") => (artifactStatus = "pending" /\ ~humanApproved /\ activeSeq = 0)
  /\ (phase = "regenerating") => (artifactStatus = "rejected" /\ ~humanApproved)
  /\ (phase = "error") => (hasError /\ ~humanApproved /\ activeSeq = 0)
  /\ (phase = "idle") => (~humanApproved /\ activeSeq = 0 /\ ~hasError /\ artifactStatus = "none" /\ candidateCount = 0 /\ selectedIdx = 0)
  /\ \A s \in inflight : s <= genSeq

StrictTwoConditionHintInv ==
  /\ (~hasInput) => (ImageHintKind = "none")
  /\ (hasInput /\ ~hasBackImage) => (ImageHintKind = "missing_input")
  /\ (hasInput /\ hasBackImage /\ allGatesPassed /\ ~humanApproved) => (ImageHintKind = "ready_finalize")
  /\ (hasInput /\ hasBackImage /\ (~allGatesPassed \/ humanApproved)) => (ImageHintKind = "none")

Init ==
  /\ phase = "idle"
  /\ genSeq = 0
  /\ activeSeq = 0
  /\ inflight = {}
  /\ artifactStatus = "none"
  /\ candidateCount = 0
  /\ selectedIdx = 0
  /\ humanApproved = FALSE
  /\ viewMode = "generated"
  /\ hasInput = TRUE
  /\ hasBackImage = FALSE
  /\ allGatesPassed = FALSE
  /\ hasError = FALSE

StartGenerate ==
  /\ ~IsBusy
  /\ genSeq < MaxSeq
  /\ LET nextSeq == genSeq + 1
     IN /\ phase' = "generating"
        /\ genSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {nextSeq}
        /\ humanApproved' = FALSE
        /\ hasError' = FALSE
        /\ UNCHANGED <<artifactStatus, candidateCount, selectedIdx, viewMode, hasInput, hasBackImage, allGatesPassed>>

RejectAndRegenerate ==
  /\ ~IsBusy
  /\ artifactStatus # "none"
  /\ genSeq < MaxSeq
  /\ LET nextSeq == genSeq + 1
     IN /\ phase' = "regenerating"
        /\ genSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {nextSeq}
        /\ artifactStatus' = "rejected"
        /\ humanApproved' = FALSE
        /\ hasError' = FALSE
        /\ UNCHANGED <<candidateCount, selectedIdx, viewMode, hasInput, hasBackImage, allGatesPassed>>

GenerateSucceed(s, count) ==
  /\ s \in inflight
  /\ count \in 1..2
  /\ inflight' = inflight \ {s}
  /\ IF IsBusy /\ s = activeSeq
     THEN /\ phase' = "pending_review"
          /\ activeSeq' = 0
          /\ artifactStatus' = "pending"
          /\ candidateCount' = count
          /\ selectedIdx' = 1
          /\ humanApproved' = FALSE
          /\ viewMode' = "generated"
          /\ hasError' = FALSE
          /\ UNCHANGED <<genSeq, hasInput, hasBackImage, allGatesPassed>>
     ELSE UNCHANGED <<phase, genSeq, activeSeq, artifactStatus, candidateCount, selectedIdx, humanApproved, viewMode, hasInput, hasBackImage, allGatesPassed, hasError>>

GenerateFail(s) ==
  /\ s \in inflight
  /\ inflight' = inflight \ {s}
  /\ IF IsBusy /\ s = activeSeq
     THEN /\ phase' = "error"
          /\ activeSeq' = 0
          /\ humanApproved' = FALSE
          /\ hasError' = TRUE
          /\ UNCHANGED <<genSeq, artifactStatus, candidateCount, selectedIdx, viewMode, hasInput, hasBackImage, allGatesPassed>>
     ELSE UNCHANGED <<phase, genSeq, activeSeq, artifactStatus, candidateCount, selectedIdx, humanApproved, viewMode, hasInput, hasBackImage, allGatesPassed, hasError>>

SelectCandidate(idx) ==
  /\ ~IsBusy
  /\ phase \in {"pending_review", "approved"}
  /\ idx \in 1..candidateCount
  /\ IF phase = "approved" /\ idx = selectedIdx
     THEN UNCHANGED vars
     ELSE /\ phase' = "pending_review"
          /\ artifactStatus' = "pending"
          /\ selectedIdx' = idx
          /\ humanApproved' = FALSE
          /\ hasError' = FALSE
          /\ UNCHANGED <<genSeq, activeSeq, inflight, candidateCount, viewMode, hasInput, hasBackImage, allGatesPassed>>

Approve ==
  /\ phase = "pending_review"
  /\ artifactStatus = "pending"
  /\ candidateCount >= 1
  /\ selectedIdx \in 1..candidateCount
  /\ phase' = "approved"
  /\ artifactStatus' = "approved"
  /\ humanApproved' = TRUE
  /\ hasError' = FALSE
  /\ hasBackImage' = TRUE
  /\ UNCHANGED <<genSeq, activeSeq, inflight, candidateCount, selectedIdx, viewMode, hasInput, allGatesPassed>>

ToggleViewMode ==
  /\ ~IsBusy
  /\ artifactStatus # "none"
  /\ viewMode' = IF viewMode = "generated" THEN "compare" ELSE "generated"
  /\ UNCHANGED <<phase, genSeq, activeSeq, inflight, artifactStatus, candidateCount, selectedIdx, humanApproved, hasInput, hasBackImage, allGatesPassed, hasError>>

GatesBecomeReady ==
  /\ hasInput /\ hasBackImage /\ ~allGatesPassed
  /\ allGatesPassed' = TRUE
  /\ UNCHANGED <<phase, genSeq, activeSeq, inflight, artifactStatus, candidateCount, selectedIdx, humanApproved, viewMode, hasInput, hasBackImage, hasError>>

ResetProject(nextInput, nextBack) ==
  /\ genSeq < MaxSeq
  /\ nextInput \in BOOLEAN
  /\ nextBack \in BOOLEAN
  /\ phase' = "idle"
  /\ genSeq' = genSeq + 1
  /\ activeSeq' = 0
  /\ artifactStatus' = "none"
  /\ candidateCount' = 0
  /\ selectedIdx' = 0
  /\ humanApproved' = FALSE
  /\ viewMode' = "generated"
  /\ hasInput' = nextInput
  /\ hasBackImage' = nextBack
  /\ allGatesPassed' = FALSE
  /\ hasError' = FALSE
  /\ UNCHANGED inflight

IdleStutter ==
  /\ genSeq = MaxSeq
  /\ inflight = {}
  /\ UNCHANGED vars

Next ==
  \/ StartGenerate
  \/ RejectAndRegenerate
  \/ \E s \in inflight, c \in 1..2 : GenerateSucceed(s, c)
  \/ \E s \in inflight : GenerateFail(s)
  \/ \E idx \in 1..2 : SelectCandidate(idx)
  \/ Approve
  \/ ToggleViewMode
  \/ GatesBecomeReady
  \/ \E i, b \in BOOLEAN : ResetProject(i, b)
  \/ IdleStutter

Spec == Init /\ [][Next]_vars

=============================================================================
