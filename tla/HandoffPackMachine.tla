------------------------- MODULE HandoffPackMachine -------------------------
EXTENDS Naturals

CONSTANT MaxSeq

VARIABLES
  phase,          \* "empty" | "packing" | "ready" | "error"
  packSeq,        \* 0..MaxSeq monotonic fence counter
  activeSeq,      \* 0 (none) | 1..MaxSeq
  garmentVer,     \* 0..MaxSeq version of garment
  receiptVer,     \* 0..MaxSeq version captured in cached receipt
  inflight,       \* set of [seq |-> s, ver |-> v]
  pendingAction,  \* "none" | "zip" | "gallery"
  hasReceipt,     \* BOOLEAN
  hasError        \* BOOLEAN

vars == <<phase, packSeq, activeSeq, garmentVer, receiptVer, inflight, pendingAction, hasReceipt, hasError>>

Phases == {"empty", "packing", "ready", "error"}
Actions == {"none", "zip", "gallery"}

TypeOK ==
  /\ phase \in Phases
  /\ packSeq \in 0..MaxSeq
  /\ activeSeq \in 0..MaxSeq
  /\ garmentVer \in 0..MaxSeq
  /\ receiptVer \in 0..MaxSeq
  /\ inflight \subseteq [seq : 1..MaxSeq, ver : 0..MaxSeq]
  /\ pendingAction \in Actions
  /\ hasReceipt \in BOOLEAN
  /\ hasError \in BOOLEAN

SafetyInv ==
  /\ (phase = "packing") <=> (activeSeq > 0 /\ activeSeq = packSeq /\ pendingAction # "none")
  /\ (phase = "packing") => (~hasReceipt /\ ~hasError)
  /\ (phase = "ready") <=> (hasReceipt /\ activeSeq = 0 /\ ~hasError /\ pendingAction = "none")
  /\ (phase = "empty") => (~hasReceipt /\ ~hasError /\ activeSeq = 0 /\ pendingAction = "none")
  /\ (phase = "error") => (hasError /\ ~hasReceipt /\ activeSeq = 0 /\ pendingAction = "none")
  /\ \A r \in inflight : r.seq <= packSeq /\ r.ver <= garmentVer

\* Critical freshness property: a cached handoff receipt NEVER reflects an outdated garment version!
ReceiptFreshnessInv ==
  (phase = "ready") => (hasReceipt /\ receiptVer = garmentVer)

Init ==
  /\ phase = "empty"
  /\ packSeq = 0
  /\ activeSeq = 0
  /\ garmentVer = 0
  /\ receiptVer = 0
  /\ inflight = {}
  /\ pendingAction = "none"
  /\ hasReceipt = FALSE
  /\ hasError = FALSE

StartPack(act) ==
  /\ act \in {"zip", "gallery"}
  /\ phase \in {"empty", "error"}
  /\ packSeq < MaxSeq
  /\ LET nextSeq == packSeq + 1
     IN /\ phase' = "packing"
        /\ packSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {[seq |-> nextSeq, ver |-> garmentVer]}
        /\ pendingAction' = act
        /\ hasReceipt' = FALSE
        /\ hasError' = FALSE
        /\ UNCHANGED <<garmentVer, receiptVer>>

PackSucceed(req) ==
  /\ req \in inflight
  /\ inflight' = inflight \ {req}
  /\ IF phase = "packing" /\ req.seq = activeSeq
     THEN /\ phase' = "ready"
          /\ activeSeq' = 0
          /\ receiptVer' = req.ver
          /\ pendingAction' = "none"
          /\ hasReceipt' = TRUE
          /\ hasError' = FALSE
          /\ UNCHANGED <<packSeq, garmentVer>>
     ELSE UNCHANGED <<phase, packSeq, activeSeq, garmentVer, receiptVer, pendingAction, hasReceipt, hasError>>

PackFail(req) ==
  /\ req \in inflight
  /\ inflight' = inflight \ {req}
  /\ IF phase = "packing" /\ req.seq = activeSeq
     THEN /\ phase' = "error"
          /\ activeSeq' = 0
          /\ pendingAction' = "none"
          /\ hasReceipt' = FALSE
          /\ hasError' = TRUE
          /\ UNCHANGED <<packSeq, garmentVer, receiptVer>>
     ELSE UNCHANGED <<phase, packSeq, activeSeq, garmentVer, receiptVer, pendingAction, hasReceipt, hasError>>

MutateGarmentAndInvalidate ==
  /\ packSeq < MaxSeq
  /\ garmentVer < MaxSeq
  /\ phase' = "empty"
  /\ packSeq' = packSeq + 1
  /\ activeSeq' = 0
  /\ garmentVer' = garmentVer + 1
  /\ pendingAction' = "none"
  /\ hasReceipt' = FALSE
  /\ hasError' = FALSE
  /\ UNCHANGED <<receiptVer, inflight>>

IdleStutter ==
  /\ packSeq = MaxSeq
  /\ inflight = {}
  /\ UNCHANGED vars

Next ==
  \/ \E act \in {"zip", "gallery"} : StartPack(act)
  \/ \E req \in inflight : PackSucceed(req)
  \/ \E req \in inflight : PackFail(req)
  \/ MutateGarmentAndInvalidate
  \/ IdleStutter

Spec == Init /\ [][Next]_vars

=============================================================================
