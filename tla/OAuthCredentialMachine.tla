----------------------- MODULE OAuthCredentialMachine -----------------------
EXTENDS Naturals

CONSTANT MaxWaiters

VARIABLES
  phase,            \* "unconfigured" | "valid" | "expiring_soon" | "refreshing" | "fallback_existing"
  hasCredential,    \* BOOLEAN
  hasRefreshToken,  \* BOOLEAN
  refreshInFlight,  \* BOOLEAN (single-flight lock)
  activeRefreshes,  \* 0..2 (prove <= 1 always!)
  waiters           \* 0..MaxWaiters concurrent callers awaiting single-flight refresh

vars == <<phase, hasCredential, hasRefreshToken, refreshInFlight, activeRefreshes, waiters>>

Phases == {"unconfigured", "valid", "expiring_soon", "refreshing", "fallback_existing"}

TypeOK ==
  /\ phase \in Phases
  /\ hasCredential \in BOOLEAN
  /\ hasRefreshToken \in BOOLEAN
  /\ refreshInFlight \in BOOLEAN
  /\ activeRefreshes \in 0..2
  /\ waiters \in 0..MaxWaiters

SingleFlightRefreshInv ==
  /\ activeRefreshes <= 1
  /\ refreshInFlight <=> (phase = "refreshing")
  /\ (phase = "refreshing") <=> (activeRefreshes = 1)
  /\ (phase # "refreshing") => (waiters = 0)

CredentialPresenceInv ==
  /\ (phase = "unconfigured") <=> ~hasCredential
  /\ (~hasCredential) => ~hasRefreshToken

Init ==
  /\ phase = "unconfigured"
  /\ hasCredential = FALSE
  /\ hasRefreshToken = FALSE
  /\ refreshInFlight = FALSE
  /\ activeRefreshes = 0
  /\ waiters = 0

LoadMissing ==
  /\ phase # "refreshing"
  /\ phase' = "unconfigured"
  /\ hasCredential' = FALSE
  /\ hasRefreshToken' = FALSE
  /\ refreshInFlight' = FALSE
  /\ activeRefreshes' = 0
  /\ waiters' = 0

LoadValid(withRefresh) ==
  /\ phase # "refreshing"
  /\ withRefresh \in BOOLEAN
  /\ phase' = "valid"
  /\ hasCredential' = TRUE
  /\ hasRefreshToken' = withRefresh
  /\ refreshInFlight' = FALSE
  /\ activeRefreshes' = 0
  /\ waiters' = 0

LoadExpiring(withRefresh) ==
  /\ phase # "refreshing"
  /\ withRefresh \in BOOLEAN
  /\ phase' = "expiring_soon"
  /\ hasCredential' = TRUE
  /\ hasRefreshToken' = withRefresh
  /\ refreshInFlight' = FALSE
  /\ activeRefreshes' = 0
  /\ waiters' = 0

StartRefresh ==
  /\ phase = "expiring_soon"
  /\ ~refreshInFlight
  /\ IF hasRefreshToken
     THEN /\ phase' = "refreshing"
          /\ refreshInFlight' = TRUE
          /\ activeRefreshes' = activeRefreshes + 1
          /\ waiters' = 1
          /\ UNCHANGED <<hasCredential, hasRefreshToken>>
     ELSE /\ phase' = "fallback_existing"
          /\ refreshInFlight' = FALSE
          /\ activeRefreshes' = 0
          /\ waiters' = 0
          /\ UNCHANGED <<hasCredential, hasRefreshToken>>

JoinRefreshWaiter ==
  /\ phase = "refreshing"
  /\ refreshInFlight
  /\ waiters < MaxWaiters
  /\ waiters' = waiters + 1
  /\ UNCHANGED <<phase, hasCredential, hasRefreshToken, refreshInFlight, activeRefreshes>>

RefreshSucceed ==
  /\ phase = "refreshing"
  /\ phase' = "valid"
  /\ hasCredential' = TRUE
  /\ hasRefreshToken' = TRUE
  /\ refreshInFlight' = FALSE
  /\ activeRefreshes' = 0
  /\ waiters' = 0

RefreshFail ==
  /\ phase = "refreshing"
  /\ phase' = "fallback_existing"
  /\ refreshInFlight' = FALSE
  /\ activeRefreshes' = 0
  /\ waiters' = 0
  /\ UNCHANGED <<hasCredential, hasRefreshToken>>

Next ==
  \/ LoadMissing
  \/ \E r \in BOOLEAN : LoadValid(r)
  \/ \E r \in BOOLEAN : LoadExpiring(r)
  \/ StartRefresh
  \/ JoinRefreshWaiter
  \/ RefreshSucceed
  \/ RefreshFail

Spec ==
  /\ Init
  /\ [][Next]_vars
  /\ WF_vars(RefreshSucceed \/ RefreshFail)

RefreshAlwaysCompletes ==
  (phase = "refreshing") ~> (phase \in {"valid", "fallback_existing"})

=============================================================================
