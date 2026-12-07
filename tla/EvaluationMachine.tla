------------------------- MODULE EvaluationMachine -------------------------
EXTENDS Naturals

CONSTANT MaxSeq

VARIABLES
  phase,          \* "idle" | "evaluating" | "evaluated" | "error"
  requestSeq,     \* 0..MaxSeq monotonic request/fence counter
  activeSeq,      \* 0 (none) | 1..MaxSeq currently awaited seq
  inflight,       \* subset of 1..MaxSeq representing in-flight HTTP /api/evaluate calls
  hasEvaluation,  \* BOOLEAN
  passedCount,    \* 0..8
  routingOutcome, \* "none" | "split_disambiguation" | "specialist_routed" | "next_gate" | "ready_seal"
  hasError        \* BOOLEAN

vars == <<phase, requestSeq, activeSeq, inflight, hasEvaluation, passedCount, routingOutcome, hasError>>

Phases == {"idle", "evaluating", "evaluated", "error"}
Outcomes == {"none", "split_disambiguation", "specialist_routed", "next_gate", "ready_seal"}

TypeOK ==
  /\ phase \in Phases
  /\ requestSeq \in 0..MaxSeq
  /\ activeSeq \in 0..MaxSeq
  /\ inflight \subseteq (1..MaxSeq)
  /\ hasEvaluation \in BOOLEAN
  /\ passedCount \in 0..8
  /\ routingOutcome \in Outcomes
  /\ hasError \in BOOLEAN

SafetyInv ==
  /\ (phase = "evaluating") <=> (activeSeq > 0 /\ activeSeq = requestSeq)
  /\ (phase = "evaluating") => ~hasError
  /\ (phase = "idle") => (~hasEvaluation /\ ~hasError /\ passedCount = 0 /\ routingOutcome = "none" /\ activeSeq = 0)
  /\ (phase = "evaluated") => (hasEvaluation /\ ~hasError /\ activeSeq = 0 /\ routingOutcome # "none")
  /\ (phase = "error") => (hasError /\ activeSeq = 0)
  /\ (routingOutcome = "ready_seal") => (passedCount = 8)
  /\ \A s \in inflight : s <= requestSeq

Init ==
  /\ phase = "idle"
  /\ requestSeq = 0
  /\ activeSeq = 0
  /\ inflight = {}
  /\ hasEvaluation = FALSE
  /\ passedCount = 0
  /\ routingOutcome = "none"
  /\ hasError = FALSE

StartEval ==
  /\ requestSeq < MaxSeq
  /\ LET nextSeq == requestSeq + 1
     IN /\ phase' = "evaluating"
        /\ requestSeq' = nextSeq
        /\ activeSeq' = nextSeq
        /\ inflight' = inflight \cup {nextSeq}
        /\ hasError' = FALSE
        /\ UNCHANGED <<hasEvaluation, passedCount, routingOutcome>>

SucceedEval(s, gatesPassed, outcome) ==
  /\ s \in inflight
  /\ gatesPassed \in {0, 4, 8}
  /\ outcome \in (IF gatesPassed = 8 THEN {"ready_seal", "split_disambiguation"} ELSE {"next_gate", "specialist_routed", "split_disambiguation"})
  /\ inflight' = inflight \ {s}
  /\ IF phase = "evaluating" /\ s = activeSeq
     THEN /\ phase' = "evaluated"
          /\ activeSeq' = 0
          /\ hasEvaluation' = TRUE
          /\ passedCount' = gatesPassed
          /\ routingOutcome' = outcome
          /\ hasError' = FALSE
          /\ UNCHANGED requestSeq
     ELSE UNCHANGED <<phase, requestSeq, activeSeq, hasEvaluation, passedCount, routingOutcome, hasError>>

FailEval(s) ==
  /\ s \in inflight
  /\ inflight' = inflight \ {s}
  /\ IF phase = "evaluating" /\ s = activeSeq
     THEN /\ phase' = "error"
          /\ activeSeq' = 0
          /\ hasError' = TRUE
          /\ UNCHANGED <<requestSeq, hasEvaluation, passedCount, routingOutcome>>
     ELSE UNCHANGED <<phase, requestSeq, activeSeq, hasEvaluation, passedCount, routingOutcome, hasError>>

ResetEval ==
  /\ requestSeq < MaxSeq
  /\ phase' = "idle"
  /\ requestSeq' = requestSeq + 1
  /\ activeSeq' = 0
  /\ hasEvaluation' = FALSE
  /\ passedCount' = 0
  /\ routingOutcome' = "none"
  /\ hasError' = FALSE
  /\ UNCHANGED inflight

IdleStutter ==
  /\ requestSeq = MaxSeq
  /\ inflight = {}
  /\ UNCHANGED vars

Next ==
  \/ StartEval
  \/ \E s \in inflight, g \in {0, 4, 8}, o \in Outcomes : SucceedEval(s, g, o)
  \/ \E s \in inflight : FailEval(s)
  \/ ResetEval
  \/ IdleStutter

Spec == Init /\ [][Next]_vars

=============================================================================
