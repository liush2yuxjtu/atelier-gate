------------------------ MODULE CanvasPointerMachine ------------------------
CONSTANT Nodes

VARIABLES
  phase,      \* "idle" | "panning" | "dragging_node"
  activeNode  \* "none" | n \in Nodes

vars == <<phase, activeNode>>

Phases == {"idle", "panning", "dragging_node"}

TypeOK ==
  /\ phase \in Phases
  /\ activeNode \in (Nodes \cup {"none"})

MutualExclusionInv ==
  /\ (phase = "dragging_node") <=> (activeNode # "none")
  /\ (phase = "panning") => (activeNode = "none")
  /\ (phase = "idle") => (activeNode = "none")

Init ==
  /\ phase = "idle"
  /\ activeNode = "none"

StartPan ==
  /\ phase = "idle"
  /\ phase' = "panning"
  /\ activeNode' = "none"

StartNodeDrag(n) ==
  /\ n \in Nodes
  /\ phase = "idle"
  /\ phase' = "dragging_node"
  /\ activeNode' = n

PointerEnd ==
  /\ phase # "idle"
  /\ phase' = "idle"
  /\ activeNode' = "none"

Next ==
  \/ StartPan
  \/ \E n \in Nodes : StartNodeDrag(n)
  \/ PointerEnd

Spec == Init /\ [][Next]_vars /\ WF_vars(PointerEnd)

AlwaysReturnsToIdle == (phase # "idle") ~> (phase = "idle")

=============================================================================
