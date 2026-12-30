------------------------- MODULE BranchLineageGraph ------------------------
EXTENDS Naturals

VARIABLES
  edges,
  val,
  photoValid,
  activeSink,
  preferredFabric,
  lastExcludedMutationPreserved

vars == <<edges, val, photoValid, activeSink, preferredFabric, lastExcludedMutationPreserved>>

Photos == {"p1", "p2"}
Fabrics == {"f1", "f2"}
Steps == Fabrics \cup {"v1"}
ImageSets == {"tryon", "send"}
Nodes == Photos \cup Steps \cup ImageSets
Values == {1, 2}
FabricPreferences == Fabrics \cup {"none"}

AllowedEdges ==
  {<<"p1", "f1">>, <<"p1", "f2">>, <<"p2", "f2">>,
   <<"f1", "v1">>, <<"f2", "v1">>, <<"v1", "tryon">>, <<"v1", "send">>}

Rank(n) ==
  CASE n \in Photos -> 0
    [] n \in Fabrics -> 1
    [] n = "v1" -> 2
    [] OTHER -> 3

Advance(reached, emap) ==
  reached \cup {e[2] : e \in {link \in emap : link[1] \in reached}}

\* Forward paths have at most three edges. The same bound applies in reverse.
Reach(start, emap) ==
  LET hop1 == Advance(start, emap)
      hop2 == Advance(hop1, emap)
  IN Advance(hop2, emap)

PhotoDescendants(emap, pvalid) ==
  Reach({p \in Photos : pvalid[p]}, emap)

SinkAncestors(sink, emap) ==
  Reach({sink}, {<<e[2], e[1]>> : e \in emap})

ReachFromValidPhoto(n) == n \in PhotoDescendants(edges, photoValid)

ReachToSink(n, sink) == n \in SinkAncestors(sink, edges)

Considered(sink) ==
  {n \in Nodes : ReachFromValidPhoto(n) /\ ReachToSink(n, sink)}

WinningFabric(live, pref) ==
  LET candidates == Fabrics \cap live
  IN IF pref \in candidates THEN pref
     ELSE IF "f1" \in candidates THEN "f1"
     ELSE IF "f2" \in candidates THEN "f2"
     ELSE "none"

LiveDigest(sink, vmap, emap, pvalid, pref) ==
  LET live == PhotoDescendants(emap, pvalid) \cap SinkAncestors(sink, emap)
  IN [values |-> [n \in live |-> vmap[n]], fabric |-> WinningFabric(live, pref)]

TypeOK ==
  /\ edges \subseteq AllowedEdges
  /\ val \in [Nodes -> Values]
  /\ photoValid \in [Photos -> BOOLEAN]
  /\ activeSink \in ImageSets
  /\ preferredFabric \in FabricPreferences
  /\ lastExcludedMutationPreserved \in BOOLEAN

NoCycleInv ==
  \A e \in edges : Rank(e[1]) < Rank(e[2])

\* Enumerate the model's complete paths independently of the reachability algorithm.
SourceToSinkNodes(sink) ==
  UNION {{p, f, "v1", sink} :
    <<p, f>> \in {e \in edges : e[1] \in Photos /\ photoValid[e[1]]
                               /\ <<e[2], "v1">> \in edges
                               /\ <<"v1", sink>> \in edges}}

ConsideredIffSourceToSinkInv ==
  \A sink \in ImageSets : Considered(sink) = SourceToSinkNodes(sink)

ExcludedNonInterferenceInv == lastExcludedMutationPreserved

ConflictWinnerLiveInv ==
  \A sink \in ImageSets :
    LET live == Considered(sink)
        winner == WinningFabric(live, preferredFabric)
    IN /\ (winner = "none") <=> (live \cap Fabrics = {})
       /\ winner # "none" => winner \in live \cap Fabrics
       /\ preferredFabric \in live => winner = preferredFabric
       /\ (preferredFabric \notin live /\ "f1" \in live) => winner = "f1"

Init ==
  /\ edges = {}
  /\ val = [n \in Nodes |-> 1]
  /\ photoValid = [p \in Photos |-> TRUE]
  /\ activeSink = "tryon"
  /\ preferredFabric = "none"
  /\ lastExcludedMutationPreserved = TRUE

Connect(u, v) ==
  /\ <<u, v>> \in AllowedEdges \ edges
  /\ edges' = edges \cup {<<u, v>>}
  /\ UNCHANGED <<val, photoValid, activeSink, preferredFabric, lastExcludedMutationPreserved>>

Disconnect(u, v) ==
  /\ <<u, v>> \in edges
  /\ edges' = edges \ {<<u, v>>}
  /\ UNCHANGED <<val, photoValid, activeSink, preferredFabric, lastExcludedMutationPreserved>>

TogglePhotoValid(p) ==
  /\ photoValid' = [photoValid EXCEPT ![p] = ~@]
  /\ UNCHANGED <<edges, val, activeSink, preferredFabric, lastExcludedMutationPreserved>>

MutateExcludedValue(n, newVal) ==
  /\ n \notin Considered(activeSink)
  /\ val' = [val EXCEPT ![n] = newVal]
  \* Store the observed equality for TLC to check, including a possible failure.
  /\ lastExcludedMutationPreserved' =
       (LiveDigest(activeSink, val', edges, photoValid, preferredFabric) =
        LiveDigest(activeSink, val, edges, photoValid, preferredFabric))

MutateValue(n, newVal) ==
  /\ newVal # val[n]
  \* One changed payload at a time keeps every node editable in every topology.
  /\ newVal = 1 \/ \A other \in Nodes \ {n} : val[other] = 1
  /\ IF n \in Considered(activeSink)
        THEN /\ val' = [val EXCEPT ![n] = newVal]
             /\ UNCHANGED lastExcludedMutationPreserved
        ELSE MutateExcludedValue(n, newVal)
  /\ UNCHANGED <<edges, photoValid, activeSink, preferredFabric>>

SwitchSink(s) ==
  /\ s # activeSink
  /\ activeSink' = s
  /\ UNCHANGED <<edges, val, photoValid, preferredFabric, lastExcludedMutationPreserved>>

SetPreferredFabric(f) ==
  /\ f # preferredFabric
  /\ preferredFabric' = f
  /\ UNCHANGED <<edges, val, photoValid, activeSink, lastExcludedMutationPreserved>>

Next ==
  \/ \E u, v \in Nodes : Connect(u, v)
  \/ \E u, v \in Nodes : Disconnect(u, v)
  \/ \E p \in Photos : TogglePhotoValid(p)
  \/ \E n \in Nodes, value \in Values : MutateValue(n, value)
  \/ \E s \in ImageSets : SwitchSink(s)
  \/ \E f \in FabricPreferences : SetPreferredFabric(f)

Spec == Init /\ [][Next]_vars

=============================================================================
