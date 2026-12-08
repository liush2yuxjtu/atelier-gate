------------------------- MODULE DetailBatchMachine -------------------------
EXTENDS Naturals

CONSTANTS MaxSeq, NumSlots

VARIABLES
  phase,          \* "idle" | "generating" | "pending_review" | "finalized" | "error"
  batchSeq,       \* 0..MaxSeq monotonic fencing counter
  activeSeq,      \* 0 (none) | 1..MaxSeq
  inflight,       \* set of [seq |-> s, slot |-> i]
  slotStatus,     \* [1..NumSlots -> {"empty", "generating", "ready", "error"}]
  slotIncluded,   \* [1..NumSlots -> BOOLEAN]
  slotApproved,   \* [1..NumSlots -> BOOLEAN]
  finalized,      \* BOOLEAN
  staleAfterEdit, \* BOOLEAN
  hasError        \* BOOLEAN

vars == <<
  phase, batchSeq, activeSeq, inflight,
  slotStatus, slotIncluded, slotApproved,
  finalized, staleAfterEdit, hasError
>>

Slots == 1..NumSlots
Phases == {"idle", "generating", "pending_review", "finalized", "error"}
SlotStatuses == {"empty", "generating", "ready", "error"}

AnyGenerating == \E i \in Slots : slotStatus[i] = "generating"
AnyReady == \E i \in Slots : slotStatus[i] = "ready"
AnyIncludedReady == \E i \in Slots : slotStatus[i] = "ready" /\ slotIncluded[i]
AnyIncludedApproved == \E i \in Slots : slotStatus[i] = "ready" /\ slotIncluded[i] /\ slotApproved[i]
AllEmpty == \A i \in Slots : slotStatus[i] = "empty"
AllError == \A i \in Slots : slotStatus[i] = "error"

TypeOK ==
  /\ phase \in Phases
  /\ batchSeq \in 0..MaxSeq
  /\ activeSeq \in 0..MaxSeq
  /\ inflight \subseteq [seq : 1..MaxSeq, slot : Slots]
  /\ slotStatus \in [Slots -> SlotStatuses]
  /\ slotIncluded \in [Slots -> BOOLEAN]
  /\ slotApproved \in [Slots -> BOOLEAN]
  /\ finalized \in BOOLEAN
  /\ staleAfterEdit \in BOOLEAN
  /\ hasError \in BOOLEAN

BatchConsistencyInv ==
  /\ (phase = "generating") <=> (activeSeq > 0 /\ activeSeq = batchSeq /\ AnyGenerating)
  /\ (phase # "generating") => (activeSeq = 0 /\ ~AnyGenerating)
  /\ (phase = "generating") => (~finalized /\ ~hasError)
  /\ (phase = "idle") => (AllEmpty /\ ~finalized /\ ~hasError)
  /\ (phase = "pending_review") => (AnyReady /\ ~finalized /\ ~hasError)
  /\ (phase = "finalized") => (finalized /\ AnyIncludedApproved /\ ~hasError)
  /\ (phase = "error") => (hasError /\ AllError /\ ~finalized)
  /\ \A req \in inflight : req.seq <= batchSeq

Init ==
  /\ phase = "idle"
  /\ batchSeq = 0
  /\ activeSeq = 0
  /\ inflight = {}
  /\ slotStatus = [i \in Slots |-> "empty"]
  /\ slotIncluded = [i \in Slots |-> TRUE]
  /\ slotApproved = [i \in Slots |-> FALSE]
  /\ finalized = FALSE
  /\ staleAfterEdit = FALSE
  /\ hasError = FALSE

StartBatch ==
  /\ batchSeq < MaxSeq
  /\ LET nextSeq == batchSeq + 1
     IN /\ phase' = "generating"
        /\ batchSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {[seq |-> nextSeq, slot |-> i] : i \in Slots}
        /\ slotStatus' = [i \in Slots |-> "generating"]
        /\ slotIncluded' = [i \in Slots |-> TRUE]
        /\ slotApproved' = [i \in Slots |-> FALSE]
        /\ finalized' = FALSE
        /\ staleAfterEdit' = FALSE
        /\ hasError' = FALSE

LoadPresetBatch ==
  /\ batchSeq < MaxSeq
  /\ LET nextSeq == batchSeq + 1
     IN /\ phase' = "pending_review"
        /\ batchSeq' = nextSeq
        /\ activeSeq' = 0
        /\ slotStatus' = [i \in Slots |-> "ready"]
        /\ slotIncluded' = [i \in Slots |-> TRUE]
        /\ slotApproved' = [i \in Slots |-> FALSE]
        /\ finalized' = FALSE
        /\ staleAfterEdit' = FALSE
        /\ hasError' = FALSE
        /\ UNCHANGED inflight

PlateSucceed(req) ==
  /\ req \in inflight
  /\ inflight' = inflight \ {req}
  /\ IF phase = "generating" /\ req.seq = activeSeq
     THEN LET nextStatus == [slotStatus EXCEPT ![req.slot] = "ready"]
              stillGen == \E j \in Slots : nextStatus[j] = "generating"
          IN /\ slotStatus' = nextStatus
             /\ slotIncluded' = [slotIncluded EXCEPT ![req.slot] = TRUE]
             /\ slotApproved' = [slotApproved EXCEPT ![req.slot] = FALSE]
             /\ phase' = IF stillGen THEN "generating" ELSE "pending_review"
             /\ activeSeq' = IF stillGen THEN activeSeq ELSE 0
             /\ finalized' = FALSE
             /\ hasError' = FALSE
             /\ UNCHANGED <<batchSeq, staleAfterEdit>>
     ELSE UNCHANGED <<phase, batchSeq, activeSeq, slotStatus, slotIncluded, slotApproved, finalized, staleAfterEdit, hasError>>

PlateFail(req) ==
  /\ req \in inflight
  /\ inflight' = inflight \ {req}
  /\ IF phase = "generating" /\ req.seq = activeSeq
     THEN LET nextStatus == [slotStatus EXCEPT ![req.slot] = "error"]
              stillGen == \E j \in Slots : nextStatus[j] = "generating"
              hasReady == \E j \in Slots : nextStatus[j] = "ready"
          IN /\ slotStatus' = nextStatus
             /\ slotApproved' = [slotApproved EXCEPT ![req.slot] = FALSE]
             /\ phase' = IF stillGen THEN "generating" ELSE IF hasReady THEN "pending_review" ELSE "error"
             /\ activeSeq' = IF stillGen THEN activeSeq ELSE 0
             /\ finalized' = FALSE
             /\ hasError' = (~stillGen /\ ~hasReady)
             /\ UNCHANGED <<batchSeq, slotIncluded, staleAfterEdit>>
     ELSE UNCHANGED <<phase, batchSeq, activeSeq, slotStatus, slotIncluded, slotApproved, finalized, staleAfterEdit, hasError>>

StartSlotRegen(i) ==
  /\ i \in Slots
  /\ phase \in {"pending_review", "finalized", "error"}
  /\ activeSeq = 0
  /\ batchSeq < MaxSeq
  /\ LET nextSeq == batchSeq + 1
     IN /\ phase' = "generating"
        /\ batchSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {[seq |-> nextSeq, slot |-> i]}
        /\ slotStatus' = [slotStatus EXCEPT ![i] = "generating"]
        /\ slotApproved' = [slotApproved EXCEPT ![i] = FALSE]
        /\ finalized' = FALSE
        /\ hasError' = FALSE
        /\ UNCHANGED <<slotIncluded, staleAfterEdit>>

ToggleSlotInclude(i) ==
  /\ i \in Slots
  /\ phase \in {"pending_review", "finalized"}
  /\ activeSeq = 0
  /\ slotStatus[i] = "ready"
  /\ slotIncluded' = [slotIncluded EXCEPT ![i] = ~slotIncluded[i]]
  /\ phase' = "pending_review"
  /\ finalized' = FALSE
  /\ UNCHANGED <<batchSeq, activeSeq, inflight, slotStatus, slotApproved, staleAfterEdit, hasError>>

FinalizeBatch ==
  /\ phase = "pending_review"
  /\ activeSeq = 0
  /\ AnyIncludedReady
  /\ phase' = "finalized"
  /\ finalized' = TRUE
  /\ staleAfterEdit' = FALSE
  /\ hasError' = FALSE
  /\ slotApproved' = [i \in Slots |-> IF slotStatus[i] = "ready" /\ slotIncluded[i] THEN TRUE ELSE slotApproved[i]]
  /\ UNCHANGED <<batchSeq, activeSeq, inflight, slotStatus, slotIncluded>>

MarkStale ==
  /\ phase # "idle"
  /\ IF phase = "generating"
     THEN /\ batchSeq < MaxSeq
          /\ LET nextSeq == batchSeq + 1
             IN IF AnyReady
                THEN /\ phase' = "pending_review"
                     /\ batchSeq' = nextSeq
                     /\ activeSeq' = 0
                     /\ slotStatus' = [i \in Slots |-> IF slotStatus[i] = "generating" THEN "error" ELSE slotStatus[i]]
                     /\ finalized' = FALSE
                     /\ staleAfterEdit' = TRUE
                     /\ hasError' = FALSE
                     /\ UNCHANGED <<inflight, slotIncluded, slotApproved>>
                ELSE /\ phase' = "idle"
                     /\ batchSeq' = nextSeq
                     /\ activeSeq' = 0
                     /\ slotStatus' = [i \in Slots |-> "empty"]
                     /\ slotIncluded' = [i \in Slots |-> TRUE]
                     /\ slotApproved' = [i \in Slots |-> FALSE]
                     /\ finalized' = FALSE
                     /\ staleAfterEdit' = FALSE
                     /\ hasError' = FALSE
                     /\ UNCHANGED inflight
     ELSE /\ staleAfterEdit' = TRUE
          /\ UNCHANGED <<phase, batchSeq, activeSeq, inflight, slotStatus, slotIncluded, slotApproved, finalized, hasError>>

Reset ==
  /\ batchSeq < MaxSeq
  /\ phase' = "idle"
  /\ batchSeq' = batchSeq + 1
  /\ activeSeq' = 0
  /\ slotStatus' = [i \in Slots |-> "empty"]
  /\ slotIncluded' = [i \in Slots |-> TRUE]
  /\ slotApproved' = [i \in Slots |-> FALSE]
  /\ finalized' = FALSE
  /\ staleAfterEdit' = FALSE
  /\ hasError' = FALSE
  /\ UNCHANGED inflight

IdleStutter ==
  /\ batchSeq = MaxSeq
  /\ inflight = {}
  /\ UNCHANGED vars

Next ==
  \/ StartBatch
  \/ LoadPresetBatch
  \/ \E r \in inflight : PlateSucceed(r)
  \/ \E r \in inflight : PlateFail(r)
  \/ \E i \in Slots : StartSlotRegen(i)
  \/ \E i \in Slots : ToggleSlotInclude(i)
  \/ FinalizeBatch
  \/ MarkStale
  \/ Reset
  \/ IdleStutter

Spec == Init /\ [][Next]_vars

=============================================================================
