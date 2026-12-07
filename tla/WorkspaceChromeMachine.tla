----------------------- MODULE WorkspaceChromeMachine -----------------------
EXTENDS Naturals

CONSTANT MaxDragDepth

VARIABLES
  activeOverlay,    \* "none" | "catalog" | "review_panel"
  tourPhase,        \* "dismissed" | "step_tray" | "step_ai"
  fileDropPhase,    \* "idle" | "dragging"
  fileDragDepth,    \* 0..MaxDragDepth
  desktopTrayPhase, \* "closed" | "expanded" | "collapsed"
  aiStripPhase      \* "open" | "closed"

vars == <<activeOverlay, tourPhase, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

Overlays == {"none", "catalog", "review_panel"}
TourPhases == {"dismissed", "step_tray", "step_ai"}
DropPhases == {"idle", "dragging"}
TrayPhases == {"closed", "expanded", "collapsed"}
StripPhases == {"open", "closed"}

TypeOK ==
  /\ activeOverlay \in Overlays
  /\ tourPhase \in TourPhases
  /\ fileDropPhase \in DropPhases
  /\ fileDragDepth \in 0..MaxDragDepth
  /\ desktopTrayPhase \in TrayPhases
  /\ aiStripPhase \in StripPhases

\* Catalog drawer and Luna review modal can never overlap
OverlayMutualExclusionInv ==
  ~((activeOverlay = "catalog") /\ (activeOverlay = "review_panel"))

DragDepthConsistencyInv ==
  (fileDropPhase = "dragging") <=> (fileDragDepth > 0)

Init ==
  /\ activeOverlay = "none"
  /\ tourPhase = "dismissed"
  /\ fileDropPhase = "idle"
  /\ fileDragDepth = 0
  /\ desktopTrayPhase = "closed"
  /\ aiStripPhase = "open"

ToggleCatalog ==
  /\ activeOverlay' = IF activeOverlay = "catalog" THEN "none" ELSE "catalog"
  /\ UNCHANGED <<tourPhase, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

OpenReviewPanel ==
  /\ activeOverlay' = "review_panel"
  /\ UNCHANGED <<tourPhase, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

CloseOverlay ==
  /\ activeOverlay' = "none"
  /\ UNCHANGED <<tourPhase, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

ToggleDesktopTray ==
  /\ desktopTrayPhase' = IF desktopTrayPhase = "closed" THEN "expanded" ELSE "closed"
  /\ UNCHANGED <<activeOverlay, tourPhase, fileDropPhase, fileDragDepth, aiStripPhase>>

ToggleTrayCollapse ==
  /\ desktopTrayPhase' = IF desktopTrayPhase = "collapsed" THEN "expanded" ELSE "collapsed"
  /\ UNCHANGED <<activeOverlay, tourPhase, fileDropPhase, fileDragDepth, aiStripPhase>>

ToggleAiStrip ==
  /\ aiStripPhase' = IF aiStripPhase = "open" THEN "closed" ELSE "open"
  /\ UNCHANGED <<activeOverlay, tourPhase, fileDropPhase, fileDragDepth, desktopTrayPhase>>

StartTour ==
  /\ tourPhase' = "step_tray"
  /\ UNCHANGED <<activeOverlay, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

TourNext ==
  /\ tourPhase' = IF tourPhase = "step_tray" THEN "step_ai" ELSE "dismissed"
  /\ UNCHANGED <<activeOverlay, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

TourDismiss ==
  /\ tourPhase' = "dismissed"
  /\ UNCHANGED <<activeOverlay, fileDropPhase, fileDragDepth, desktopTrayPhase, aiStripPhase>>

FileDragEnter ==
  /\ fileDragDepth < MaxDragDepth
  /\ fileDragDepth' = fileDragDepth + 1
  /\ fileDropPhase' = "dragging"
  /\ UNCHANGED <<activeOverlay, tourPhase, desktopTrayPhase, aiStripPhase>>

FileDragLeave ==
  /\ LET nextDepth == IF fileDragDepth > 0 THEN fileDragDepth - 1 ELSE 0
     IN /\ fileDragDepth' = nextDepth
        /\ fileDropPhase' = IF nextDepth > 0 THEN "dragging" ELSE "idle"
  /\ UNCHANGED <<activeOverlay, tourPhase, desktopTrayPhase, aiStripPhase>>

FileDropFinish ==
  /\ fileDragDepth' = 0
  /\ fileDropPhase' = "idle"
  /\ UNCHANGED <<activeOverlay, tourPhase, desktopTrayPhase, aiStripPhase>>

Next ==
  \/ ToggleCatalog
  \/ OpenReviewPanel
  \/ CloseOverlay
  \/ ToggleDesktopTray
  \/ ToggleTrayCollapse
  \/ ToggleAiStrip
  \/ StartTour
  \/ TourNext
  \/ TourDismiss
  \/ FileDragEnter
  \/ FileDragLeave
  \/ FileDropFinish

Spec == Init /\ [][Next]_vars

=============================================================================
