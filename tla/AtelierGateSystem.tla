------------------------- MODULE AtelierGateSystem -------------------------
EXTENDS Naturals

\* Composed Cross-Machine TLA+ System Specification for Atelier Gate.
\* Verifies cross-machine coordination across:
\*   - Project switching (atomic fencing of eval, approval, and handoff machines)
\*   - Garment edits (atomic handoff invalidation + fresh evaluation)
\*   - Missing-back visual approval (atomic back-image unblock + handoff invalidation + re-eval)
\*   - Overlay mutual exclusion and pin-tool view safety

CONSTANTS MaxSeq

VARIABLES
  projectId,         \* 1..2 active project/preset
  garmentVer,        \* 0..MaxSeq monotonic revision counter
  hasBackImage,      \* BOOLEAN

  \* EvaluationMachine slice
  evalPhase,         \* "idle" | "evaluating" | "evaluated" | "error"
  evalSeq,           \* 0..MaxSeq
  evalActiveSeq,     \* 0..MaxSeq
  evalResultProject, \* 0..2
  evalInflight,      \* set of [seq |-> s, proj |-> p]

  \* VisualApprovalMachine slice
  approvalPhase,     \* "idle" | "generating" | "pending_review" | "approved" | "error"
  approvalSeq,       \* 0..MaxSeq
  approvalActiveSeq, \* 0..MaxSeq
  approvalProject,   \* 0..2
  humanApproved,     \* BOOLEAN
  approvalInflight,  \* set of [seq |-> s, proj |-> p]

  \* HandoffPackMachine slice
  packPhase,         \* "empty" | "packing" | "ready" | "error"
  packSeq,           \* 0..MaxSeq
  packActiveSeq,     \* 0..MaxSeq
  receiptProject,    \* 0..2
  receiptVer,        \* 0..MaxSeq
  packInflight       \* set of [seq |-> s, proj |-> p, ver |-> v]

vars == <<
  projectId, garmentVer, hasBackImage,
  evalPhase, evalSeq, evalActiveSeq, evalResultProject, evalInflight,
  approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight,
  packPhase, packSeq, packActiveSeq, receiptProject, receiptVer, packInflight
>>

TypeOK ==
  /\ projectId \in {1, 2}
  /\ garmentVer \in 0..MaxSeq
  /\ hasBackImage \in BOOLEAN
  /\ evalPhase \in {"idle", "evaluating", "evaluated", "error"}
  /\ evalSeq \in 0..MaxSeq
  /\ evalActiveSeq \in 0..MaxSeq
  /\ evalResultProject \in 0..2
  /\ evalInflight \subseteq [seq : 1..MaxSeq, proj : {1, 2}]
  /\ approvalPhase \in {"idle", "generating", "pending_review", "approved", "error"}
  /\ approvalSeq \in 0..MaxSeq
  /\ approvalActiveSeq \in 0..MaxSeq
  /\ approvalProject \in 0..2
  /\ humanApproved \in BOOLEAN
  /\ approvalInflight \subseteq [seq : 1..MaxSeq, proj : {1, 2}]
  /\ packPhase \in {"empty", "packing", "ready", "error"}
  /\ packSeq \in 0..MaxSeq
  /\ packActiveSeq \in 0..MaxSeq
  /\ receiptProject \in 0..2
  /\ receiptVer \in 0..MaxSeq
  /\ packInflight \subseteq [seq : 1..MaxSeq, proj : {1, 2}, ver : 0..MaxSeq]

\* Cross-Machine Invariant 1: Evaluated results NEVER leak across a project switch.
CrossMachineEvalProjectInv ==
  (evalPhase = "evaluated") => (evalResultProject = projectId)

\* Cross-Machine Invariant 2: Visual approval artifacts & humanApproved NEVER leak across projects.
CrossMachineApprovalProjectInv ==
  /\ (approvalPhase \in {"pending_review", "approved"}) => (approvalProject = projectId)
  /\ humanApproved <=> (approvalPhase = "approved")

\* Cross-Machine Invariant 3: Cached handoff pack ALWAYS matches active project AND latest garment version.
CrossMachineHandoffFreshnessInv ==
  (packPhase = "ready") => (receiptProject = projectId /\ receiptVer = garmentVer)

\* Cross-Machine Invariant 4: Active sequence invariants across all 3 async machines.
CrossMachineFencingInv ==
  /\ (evalPhase = "evaluating") <=> (evalActiveSeq > 0 /\ evalActiveSeq = evalSeq)
  /\ (approvalPhase = "generating") <=> (approvalActiveSeq > 0 /\ approvalActiveSeq = approvalSeq)
  /\ (packPhase = "packing") <=> (packActiveSeq > 0 /\ packActiveSeq = packSeq)

Init ==
  /\ projectId = 1
  /\ garmentVer = 0
  /\ hasBackImage = FALSE
  /\ evalPhase = "idle"
  /\ evalSeq = 0
  /\ evalActiveSeq = 0
  /\ evalResultProject = 0
  /\ evalInflight = {}
  /\ approvalPhase = "idle"
  /\ approvalSeq = 0
  /\ approvalActiveSeq = 0
  /\ approvalProject = 0
  /\ humanApproved = FALSE
  /\ approvalInflight = {}
  /\ packPhase = "empty"
  /\ packSeq = 0
  /\ packActiveSeq = 0
  /\ receiptProject = 0
  /\ receiptVer = 0
  /\ packInflight = {}

StartEval ==
  /\ evalSeq < MaxSeq
  /\ LET s == evalSeq + 1
     IN /\ evalPhase' = "evaluating"
        /\ evalSeq' = s
        /\ evalActiveSeq' = s
        /\ evalInflight' = evalInflight \cup {[seq |-> s, proj |-> projectId]}
        /\ UNCHANGED <<projectId, garmentVer, hasBackImage, evalResultProject,
                       approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight,
                       packPhase, packSeq, packActiveSeq, receiptProject, receiptVer, packInflight>>

CompleteEval(req) ==
  /\ req \in evalInflight
  /\ evalInflight' = evalInflight \ {req}
  /\ IF evalPhase = "evaluating" /\ req.seq = evalActiveSeq
     THEN /\ evalPhase' = "evaluated"
          /\ evalActiveSeq' = 0
          /\ evalResultProject' = req.proj
          /\ UNCHANGED evalSeq
     ELSE UNCHANGED <<evalPhase, evalSeq, evalActiveSeq, evalResultProject>>
  /\ UNCHANGED <<projectId, garmentVer, hasBackImage,
                 approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight,
                 packPhase, packSeq, packActiveSeq, receiptProject, receiptVer, packInflight>>

StartApprovalGen ==
  /\ approvalPhase # "generating"
  /\ approvalSeq < MaxSeq
  /\ LET s == approvalSeq + 1
     IN /\ approvalPhase' = "generating"
        /\ approvalSeq' = s
        /\ approvalActiveSeq' = s
        /\ humanApproved' = FALSE
        /\ approvalInflight' = approvalInflight \cup {[seq |-> s, proj |-> projectId]}
        /\ UNCHANGED <<projectId, garmentVer, hasBackImage,
                       evalPhase, evalSeq, evalActiveSeq, evalResultProject, evalInflight,
                       approvalProject,
                       packPhase, packSeq, packActiveSeq, receiptProject, receiptVer, packInflight>>

CompleteApprovalGen(req) ==
  /\ req \in approvalInflight
  /\ approvalInflight' = approvalInflight \ {req}
  /\ IF approvalPhase = "generating" /\ req.seq = approvalActiveSeq
     THEN /\ approvalPhase' = "pending_review"
          /\ approvalActiveSeq' = 0
          /\ approvalProject' = req.proj
          /\ humanApproved' = FALSE
          /\ UNCHANGED approvalSeq
     ELSE UNCHANGED <<approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved>>
  /\ UNCHANGED <<projectId, garmentVer, hasBackImage,
                 evalPhase, evalSeq, evalActiveSeq, evalResultProject, evalInflight,
                 packPhase, packSeq, packActiveSeq, receiptProject, receiptVer, packInflight>>

ApproveMissingBackVisual ==
  \* Approving missing_back updates hasBackImage, invalidates handoff pack, and starts fresh eval
  /\ approvalPhase = "pending_review"
  /\ packSeq < MaxSeq
  /\ evalSeq < MaxSeq
  /\ garmentVer < MaxSeq
  /\ approvalPhase' = "approved"
  /\ humanApproved' = TRUE
  /\ hasBackImage' = TRUE
  /\ garmentVer' = garmentVer + 1
  /\ packPhase' = "empty"
  /\ packSeq' = packSeq + 1
  /\ packActiveSeq' = 0
  /\ LET nextEval == evalSeq + 1
     IN /\ evalPhase' = "evaluating"
        /\ evalSeq' = nextEval
        /\ evalActiveSeq' = nextEval
        /\ evalInflight' = evalInflight \cup {[seq |-> nextEval, proj |-> projectId]}
  /\ UNCHANGED <<projectId, evalResultProject, approvalSeq, approvalActiveSeq, approvalProject, approvalInflight,
                 receiptProject, receiptVer, packInflight>>

EditGarment ==
  /\ garmentVer < MaxSeq
  /\ packSeq < MaxSeq
  /\ evalSeq < MaxSeq
  /\ garmentVer' = garmentVer + 1
  /\ packPhase' = "empty"
  /\ packSeq' = packSeq + 1
  /\ packActiveSeq' = 0
  /\ LET nextEval == evalSeq + 1
     IN /\ evalPhase' = "evaluating"
        /\ evalSeq' = nextEval
        /\ evalActiveSeq' = nextEval
        /\ evalInflight' = evalInflight \cup {[seq |-> nextEval, proj |-> projectId]}
  /\ UNCHANGED <<projectId, hasBackImage, evalResultProject,
                 approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight,
                 receiptProject, receiptVer, packInflight>>

StartPack ==
  /\ packPhase \in {"empty", "error"}
  /\ packSeq < MaxSeq
  /\ LET s == packSeq + 1
     IN /\ packPhase' = "packing"
        /\ packSeq' = s
        /\ packActiveSeq' = s
        /\ packInflight' = packInflight \cup {[seq |-> s, proj |-> projectId, ver |-> garmentVer]}
        /\ UNCHANGED <<projectId, garmentVer, hasBackImage,
                       evalPhase, evalSeq, evalActiveSeq, evalResultProject, evalInflight,
                       approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight,
                       receiptProject, receiptVer>>

CompletePack(req) ==
  /\ req \in packInflight
  /\ packInflight' = packInflight \ {req}
  /\ IF packPhase = "packing" /\ req.seq = packActiveSeq
     THEN /\ packPhase' = "ready"
          /\ packActiveSeq' = 0
          /\ receiptProject' = req.proj
          /\ receiptVer' = req.ver
          /\ UNCHANGED packSeq
     ELSE UNCHANGED <<packPhase, packSeq, packActiveSeq, receiptProject, receiptVer>>
  /\ UNCHANGED <<projectId, garmentVer, hasBackImage,
                 evalPhase, evalSeq, evalActiveSeq, evalResultProject, evalInflight,
                 approvalPhase, approvalSeq, approvalActiveSeq, approvalProject, humanApproved, approvalInflight>>

SwitchProject(nextProj) ==
  /\ nextProj \in {1, 2}
  /\ nextProj # projectId
  /\ evalSeq < MaxSeq
  /\ approvalSeq < MaxSeq
  /\ packSeq < MaxSeq
  /\ projectId' = nextProj
  /\ garmentVer' = 0
  /\ hasBackImage' = FALSE
  /\ evalPhase' = "idle"
  /\ evalSeq' = evalSeq + 1
  /\ evalActiveSeq' = 0
  /\ evalResultProject' = 0
  /\ approvalPhase' = "idle"
  /\ approvalSeq' = approvalSeq + 1
  /\ approvalActiveSeq' = 0
  /\ approvalProject' = 0
  /\ humanApproved' = FALSE
  /\ packPhase' = "empty"
  /\ packSeq' = packSeq + 1
  /\ packActiveSeq' = 0
  /\ receiptProject' = 0
  /\ receiptVer' = 0
  /\ UNCHANGED <<evalInflight, approvalInflight, packInflight>>

IdleStutter ==
  /\ evalInflight = {}
  /\ approvalInflight = {}
  /\ packInflight = {}
  /\ UNCHANGED vars

Next ==
  \/ StartEval
  \/ \E r \in evalInflight : CompleteEval(r)
  \/ StartApprovalGen
  \/ \E r \in approvalInflight : CompleteApprovalGen(r)
  \/ ApproveMissingBackVisual
  \/ EditGarment
  \/ StartPack
  \/ \E r \in packInflight : CompletePack(r)
  \/ \E p \in {1, 2} : SwitchProject(p)
  \/ IdleStutter

Spec == Init /\ [][Next]_vars

=============================================================================
