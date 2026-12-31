/**
 * Shared pure DAG reachability & live-subgraph evaluator for Atelier Gate.
 *
 * Mathematical invariant (ComfyUI / Houdini / LLVM dead-code elimination):
 *   A node v is CONSIDERED (live) for target image-set sink(s) T iff:
 *     v in Reach+(S_photo)  AND  v in Reach-(T)
 *   (plus satellites attached to a live `details` node).
 *
 * Any node NOT on a directed path from a valid input `photo` to a target
 * image-set sink (`tryon` / `send`) is strictly excluded and MUST NOT affect
 * compiled choices, Try-On jobs, Handoff exports, or `liveGraphHash`.
 */

export const IMAGE_SET_SINK_KINDS = Object.freeze(["tryon", "send"]);
export const INPUT_STEP_KINDS = Object.freeze([
  "photo",
  "views",
  "fabric",
  "volume",
  "details",
]);
export const SATELLITE_NODE_KINDS = Object.freeze([
  "craft_detail",
  "pattern_2d",
  "views_controls",
  "fabric_controls",
  "volume_controls",
  "tryon_controls",
  "intent_review",
]);
export const EXCLUDE_REASONS = Object.freeze([
  "no_input_source",
  "no_image_set_target",
  "both_unwired",
  "other_image_set",
]);

const SINK_SET = new Set(IMAGE_SET_SINK_KINDS);
const INPUT_SET = new Set(INPUT_STEP_KINDS);
const SATELLITE_SET = new Set(SATELLITE_NODE_KINDS);
const REASON_SET = new Set(EXCLUDE_REASONS);

function fnv1aHex(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function bfsReach(startIds, adj) {
  const visited = new Set();
  const queue = [];
  for (const id of startIds) {
    if (!visited.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift();
    const nexts = adj.get(cur);
    if (!nexts) continue;
    for (const next of nexts) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

/**
 * Evaluate exact live subgraph: Reach+(valid input photos) ∩ Reach-(target image-set sinks).
 *
 * @param {object} params
 * @param {Array<{
 *   id: string,
 *   kind: string,
 *   hasInputImage?: boolean,
 *   isMain?: boolean,
 *   isSatellite?: boolean,
 *   parentDetailsId?: string,
 *   orderIndex?: number,
 *   fingerprint?: string,
 * }>} params.nodes
 * @param {Array<{ from: string, to: string }>} params.edges
 * @param {string[]} [params.sinkIds] - Specific sink IDs to evaluate (defaults to all `tryon` & `send` nodes)
 * @param {Record<string, string>} [params.preferredByStep] - Explicit conflict winner override per step
 */
export function computeLiveSubgraph({
  nodes = [],
  edges = [],
  sinkIds,
  preferredByStep = {},
} = {}) {
  const nodeById = new Map();
  for (const raw of nodes) {
    if (!raw || typeof raw.id !== "string" || !raw.id) continue;
    if (nodeById.has(raw.id)) continue;
    nodeById.set(raw.id, {
      id: raw.id,
      kind: String(raw.kind || ""),
      hasInputImage: raw.hasInputImage !== false,
      isMain: Boolean(raw.isMain),
      isSatellite: Boolean(raw.isSatellite) || SATELLITE_SET.has(String(raw.kind || "")),
      parentNodeId:
        typeof raw.parentNodeId === "string"
          ? raw.parentNodeId
          : typeof raw.parentDetailsId === "string"
            ? raw.parentDetailsId
            : undefined,
      parentDetailsId: typeof raw.parentDetailsId === "string" ? raw.parentDetailsId : undefined,
      orderIndex: typeof raw.orderIndex === "number" && Number.isFinite(raw.orderIndex) ? raw.orderIndex : 0,
      fingerprint: typeof raw.fingerprint === "string" ? raw.fingerprint : "",
    });
  }

  const allSinkIds = [];
  const sourcePhotoIds = [];
  for (const node of nodeById.values()) {
    if (SINK_SET.has(node.kind)) {
      allSinkIds.push(node.id);
    }
    if (node.kind === "photo" && node.hasInputImage) {
      sourcePhotoIds.push(node.id);
    }
  }
  sourcePhotoIds.sort();
  allSinkIds.sort();

  const activeSinkIds = Array.isArray(sinkIds) && sinkIds.length > 0
    ? Array.from(new Set(sinkIds.filter((id) => {
        const n = nodeById.get(id);
        return Boolean(n && SINK_SET.has(n.kind));
      }))).sort()
    : allSinkIds;

  const forwardAdj = new Map();
  const reverseAdj = new Map();
  const normalizedEdges = [];
  const edgeSeen = new Set();

  for (const edge of edges) {
    if (!edge || typeof edge.from !== "string" || typeof edge.to !== "string") continue;
    if (edge.from === edge.to) continue;
    if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) continue;
    const key = `${edge.from}->${edge.to}`;
    if (edgeSeen.has(key)) continue;
    edgeSeen.add(key);
    normalizedEdges.push({ from: edge.from, to: edge.to, key });

    let fList = forwardAdj.get(edge.from);
    if (!fList) {
      fList = [];
      forwardAdj.set(edge.from, fList);
    }
    fList.push(edge.to);

    let rList = reverseAdj.get(edge.to);
    if (!rList) {
      rList = [];
      reverseAdj.set(edge.to, rList);
    }
    rList.push(edge.from);
  }

  const reachFromSource = bfsReach(sourcePhotoIds, forwardAdj);
  const reachToTargetSink = bfsReach(activeSinkIds, reverseAdj);
  const reachToAnySink = bfsReach(allSinkIds, reverseAdj);

  const coreLiveSet = new Set();
  for (const node of nodeById.values()) {
    if (node.isSatellite) continue;
    if (reachFromSource.has(node.id) && reachToTargetSink.has(node.id)) {
      coreLiveSet.add(node.id);
    }
  }

  const liveSet = new Set(coreLiveSet);
  for (const node of nodeById.values()) {
    const parentId = node.parentNodeId || node.parentDetailsId;
    if (node.isSatellite && parentId && coreLiveSet.has(parentId)) {
      liveSet.add(node.id);
    }
  }

  const classifyNonSatellite = (id) => {
    const hasSrc = reachFromSource.has(id);
    const hasTarget = reachToTargetSink.has(id);
    const hasAnySink = reachToAnySink.has(id);
    if (hasSrc && hasAnySink && !hasTarget) return "other_image_set";
    if (!hasSrc && hasTarget) return "no_input_source";
    if (hasSrc && !hasTarget) return "no_image_set_target";
    return "both_unwired";
  };

  const excludedReasons = {};
  for (const node of nodeById.values()) {
    if (liveSet.has(node.id)) continue;
    if (node.isSatellite) {
      const parentId = node.parentNodeId || node.parentDetailsId;
      if (parentId && nodeById.has(parentId)) {
        excludedReasons[node.id] = classifyNonSatellite(parentId);
      } else {
        excludedReasons[node.id] = "both_unwired";
      }
    } else {
      excludedReasons[node.id] = classifyNonSatellite(node.id);
    }
  }

  const liveNodeIds = Array.from(liveSet).sort();
  const liveEdges = normalizedEdges
    .filter((e) => liveSet.has(e.from) && liveSet.has(e.to))
    .map((e) => e.key)
    .sort();

  const liveSourcePhotoIds = sourcePhotoIds.filter((id) => liveSet.has(id));

  // Diamond-merge conflict resolution per input step
  const winningByStep = {};
  const conflicts = [];
  for (const step of INPUT_STEP_KINDS) {
    const candidates = liveNodeIds
      .map((id) => nodeById.get(id))
      .filter((n) => n && n.kind === step);
    if (candidates.length === 0) continue;
    if (candidates.length === 1) {
      winningByStep[step] = candidates[0].id;
      continue;
    }
    const candidateIds = candidates.map((c) => c.id);
    const preferred = preferredByStep && typeof preferredByStep[step] === "string"
      ? preferredByStep[step]
      : undefined;
    let winnerId;
    let reason;
    if (preferred && candidateIds.includes(preferred)) {
      winnerId = preferred;
      reason = "explicit_override";
    } else {
      const mainCandidate = candidates.find((c) => c.isMain);
      if (mainCandidate) {
        winnerId = mainCandidate.id;
        reason = "mainline";
      } else {
        const sortedByOrder = [...candidates].sort(
          (a, b) => b.orderIndex - a.orderIndex || a.id.localeCompare(b.id),
        );
        winnerId = sortedByOrder[0].id;
        reason = "latest_wired";
      }
    }
    winningByStep[step] = winnerId;
    conflicts.push({
      step,
      liveCardIds: candidateIds,
      winnerId,
      overriddenIds: candidateIds.filter((id) => id !== winnerId),
      reason,
    });
  }

  // Live-only deterministic digest: strictly invariant under mutations to excluded nodes!
  const hashPayload = JSON.stringify({
    sinks: activeSinkIds,
    liveNodes: liveNodeIds.map((id) => {
      const n = nodeById.get(id);
      return [id, n.kind, n.fingerprint];
    }),
    liveEdges,
    winningByStep,
  });
  const liveGraphHash = fnv1aHex(hashPayload);

  return {
    sinkIds: activeSinkIds,
    sourcePhotoIds: liveSourcePhotoIds,
    liveNodeIds,
    liveEdges,
    excludedReasons,
    conflicts,
    winningByStep,
    liveGraphHash,
  };
}

/**
 * Server-side verifier for `body.graphLineage` passed to `/api/tryon-jobs` and
 * `/api/export-handoff-pack`. Recomputes reachability server-side when raw
 * `nodes` & `edges` are provided so clients cannot smuggle ungrounded or
 * dangling nodes past the API boundary.
 */
export function verifyGraphLineagePayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { provided: false, valid: true, lineage: null };
  }

  // Prefer authoritative server-side recomputation when graph snapshot is supplied
  if (Array.isArray(raw.nodes) && Array.isArray(raw.edges)) {
    const sinkIds = Array.isArray(raw.sinkIds)
      ? raw.sinkIds.filter((id) => typeof id === "string" && id.length > 0)
      : typeof raw.sinkId === "string" && raw.sinkId
        ? [raw.sinkId]
        : undefined;
    const preferredByStep =
      raw.preferredByStep && typeof raw.preferredByStep === "object" && !Array.isArray(raw.preferredByStep)
        ? raw.preferredByStep
        : {};
    const computed = computeLiveSubgraph({
      nodes: raw.nodes,
      edges: raw.edges,
      sinkIds,
      preferredByStep,
    });

    const excludedNodes = Object.entries(computed.excludedReasons)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, reason]) => ({ id, reason }));

    const hasValidPath =
      computed.sinkIds.length > 0 &&
      computed.sourcePhotoIds.length > 0 &&
      computed.liveNodeIds.length > 0;

    return {
      provided: true,
      valid: hasValidPath,
      reason: hasValidPath
        ? undefined
        : "Target image-set sink has no directed path from a valid input photo.",
      lineage: {
        sinkIds: computed.sinkIds,
        sourcePhotoIds: computed.sourcePhotoIds,
        liveNodeIds: computed.liveNodeIds,
        excludedNodeIds: excludedNodes.map((e) => e.id),
        excludedNodes,
        conflicts: computed.conflicts,
        winningByStep: computed.winningByStep,
        liveGraphHash: computed.liveGraphHash,
        verifiedByServer: true,
      },
    };
  }

  // Summary-only validation fallback
  const liveNodeIds = Array.isArray(raw.liveNodeIds)
    ? Array.from(new Set(raw.liveNodeIds.filter((id) => typeof id === "string" && id.length > 0))).sort()
    : [];
  const sourcePhotoIds = Array.isArray(raw.sourcePhotoIds)
    ? Array.from(new Set(raw.sourcePhotoIds.filter((id) => typeof id === "string" && id.length > 0))).sort()
    : [];
  const sinkIds = Array.isArray(raw.sinkIds)
    ? Array.from(new Set(raw.sinkIds.filter((id) => typeof id === "string" && id.length > 0))).sort()
    : typeof raw.sinkId === "string" && raw.sinkId
      ? [raw.sinkId]
      : [];

  const liveSet = new Set(liveNodeIds);
  const excludedNodes = Array.isArray(raw.excludedNodes)
    ? raw.excludedNodes
        .filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            item.id.length > 0 &&
            !liveSet.has(item.id) &&
            REASON_SET.has(String(item.reason)),
        )
        .map((item) => ({ id: item.id, reason: String(item.reason) }))
        .sort((a, b) => a.id.localeCompare(b.id))
    : [];

  const hasValidPath = sourcePhotoIds.length > 0 && liveNodeIds.length > 0;
  return {
    provided: true,
    valid: hasValidPath,
    reason: hasValidPath
      ? undefined
      : "Graph lineage must include at least one valid input photo reaching the target image-set.",
    lineage: {
      sinkIds,
      sourcePhotoIds,
      liveNodeIds,
      excludedNodeIds: excludedNodes.map((e) => e.id),
      excludedNodes,
      conflicts: Array.isArray(raw.conflicts) ? raw.conflicts : [],
      winningByStep:
        raw.winningByStep && typeof raw.winningByStep === "object" ? raw.winningByStep : {},
      liveGraphHash: typeof raw.liveGraphHash === "string" ? raw.liveGraphHash : "",
      verifiedByServer: false,
    },
  };
}
