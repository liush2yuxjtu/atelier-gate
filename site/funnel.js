import { getDeveloperClaim, setDeveloperClaim } from "/telemetry.js";

const find = (id) => document.getElementById(`funnel-${id}`);
const rangeControl = find("range");
const presetControl = find("preset");
const trafficControl = find("traffic");
const devClaimButton = find("dev-claim");
const refreshButton = find("refresh");
const exportButton = find("export");
const stageList = find("stages");
const trendChart = find("trend");
const notice = find("notice");
const badge = find("connection");
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
const timeLabel = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const dayLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const series = [
  { key: "sessions", label: "Sessions", color: "#111214" },
  { key: "workspaceSessions", label: "Workspace sessions", color: "#666870", dash: "6 4" },
  { key: "evals", label: "Evaluation calls", color: "#d9381e" },
  { key: "handoffExports", label: "Handoff exports", color: "#0f7b4f" },
];
const params = new URLSearchParams(location.search);
const ranges = new Set(["24h", "7d", "30d", "all"]);
const trafficModes = new Set(["external", "developer", "all"]);
let range = ranges.has(params.get("range")) ? params.get("range") : "7d";
let preset = /^[a-z\d-]{1,30}$/.test(params.get("preset") ?? "") ? params.get("preset") : "all";
let traffic = trafficModes.has(params.get("traffic")) ? params.get("traffic") : "external";
let activeStage = 1;
let controller;
let dashboard;

const count = (value) => number.format(value);
const pct = (value) => `${count(value)}%`;
const latency = (value) => value == null ? "—" : `${count(value)} ms`;
const title = (value) => value ? value.replace(/[_-]/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) : "—";
const presetLabel = (value) => value === "all" ? "All presets" : value === "custom" ? "Custom projects" : title(value);
const trafficLabel = (value) => value === "developer" ? "Developer" : "External";
const matchingDashboard = () =>
  dashboard?.meta.range === range && dashboard.meta.preset === preset && (dashboard.meta.traffic ?? "external") === traffic;

function renderDevClaim() {
  if (!devClaimButton) return;
  const claim = getDeveloperClaim();
  devClaimButton.setAttribute("aria-pressed", String(claim.claimed));
  devClaimButton.dataset.mode = claim.mode;
  if (claim.mode === "manual") {
    devClaimButton.textContent = "Dev browser: Claimed";
  } else if (claim.mode === "auto") {
    devClaimButton.textContent = `Dev browser: Auto (${claim.reason})`;
  } else {
    devClaimButton.textContent = "Dev browser: Off";
  }
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function renderDefinitions(node, pairs) {
  const list = element("dl");
  for (const [label, value] of pairs) {
    const entry = element("div");
    entry.append(element("dt", "", label), element("dd", "", value));
    list.append(entry);
  }
  node.append(list);
  return list;
}

function renderTable(container, label, columns, rows, emptyText) {
  if (!rows.length) {
    container.removeAttribute("tabindex");
    container.removeAttribute("aria-label");
    container.replaceChildren(element("p", "funnel-empty", emptyText));
    return;
  }
  const table = element("table", "funnel-table");
  table.setAttribute("aria-label", label);
  const header = table.createTHead().insertRow();
  for (const [name, numeric] of columns) {
    const cell = element("th", "", name);
    cell.scope = "col";
    if (numeric) cell.dataset.number = "";
    header.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((value, index) => {
      const cell = element(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      if (columns[index][1]) cell.dataset.number = "";
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
      tr.append(cell);
    });
  }
  container.tabIndex = 0;
  container.setAttribute("aria-label", label);
  container.replaceChildren(table);
}

function renderControls(available = dashboard?.meta.availablePresets ?? []) {
  for (const button of rangeControl.children) {
    button.setAttribute("aria-pressed", String(button.dataset.range === range));
  }
  const options = ["all", ...new Set([...available.filter((id) => id !== "all"), ...(preset !== "all" ? [preset] : [])])];
  if (options.join(",") !== Array.from(presetControl.options, (option) => option.value).join(",")) {
    presetControl.replaceChildren(...options.map((id) => new Option(presetLabel(id), id)));
  }
  presetControl.value = preset;
  if (trafficControl) {
    const counts = dashboard?.meta.trafficCounts;
    const labels = counts
      ? {
          external: `External only (${count(counts.externalSessions)})`,
          all: `All traffic (${count(counts.allSessions)})`,
          developer: `Developer only (${count(counts.developerSessions)})`,
        }
      : { external: "External only", all: "All traffic", developer: "Developer only" };
    for (const option of trafficControl.options) {
      if (labels[option.value]) option.textContent = labels[option.value];
    }
    trafficControl.value = traffic;
  }
  renderDevClaim();
  exportButton.disabled = !matchingDashboard() || !dashboard.meta.supabaseConnected;
}

function setNotice(message, state = "neutral") {
  if (notice.textContent !== message) notice.textContent = message;
  notice.dataset.state = state;
  notice.hidden = !message;
}

function showUpdated(meta) {
  badge.textContent = meta.supabaseConnected
    ? meta.storageMode === "postgres" ? "Supabase · PostgreSQL" : "Supabase connected"
    : "Supabase unconfigured";
  badge.dataset.state = meta.supabaseConnected ? "ready" : "waiting";
  const updated = find("updated");
  updated.dateTime = meta.generatedAt;
  updated.textContent = `Updated ${timeLabel.format(new Date(meta.generatedAt))}`;
  updated.hidden = false;
}

function renderKpis(kpis) {
  const values = [
    [count(kpis.uniqueSessions), `${count(kpis.uniqueVisitors)} unique visitors`],
    [pct(kpis.workspaceActivationRate), `${count(kpis.workspaceSessions)} sessions opened`],
    [count(kpis.evalSessions), `${count(kpis.totalEvals)} API calls`],
    [count(kpis.allGatesSessions), `${pct(kpis.allGatesRate)} of evaluation-stage sessions`],
    [count(kpis.approvalSessions), "Sessions at the approval stage"],
    [count(kpis.handoffSessions), `${pct(kpis.handoffConversionRate)} of all sessions`],
  ];
  Array.from(find("kpis").children).forEach((cell, index) => {
    cell.querySelector("strong").textContent = values[index][0];
    cell.querySelector("p").textContent = values[index][1];
  });
}

function meter(percent) {
  const track = element("span", "funnel-meter");
  track.style.setProperty("--funnel-width", `${Math.max(0, Math.min(100, percent))}%`);
  track.setAttribute("aria-hidden", "true");
  track.append(element("span"));
  return track;
}

function selectStage(stage) {
  activeStage = stage;
  for (const button of stageList.children) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.stage) === stage));
  }
  const selected = dashboard.funnel[stage];
  const detail = find("stage-detail");
  const content = document.createDocumentFragment();
  content.append(element("h3", "", `S${stage} · ${selected.label}`), element("p", "", selected.subtitle));
  if (stage === 0) {
    renderDefinitions(content, [["Entry sessions", count(selected.sessions)]]);
  } else {
    const previous = dashboard.funnel[stage - 1];
    const median = selected.medianSecondsFromPrev;
    renderDefinitions(content, [
      ["Step conversion", previous.sessions ? pct(selected.stepConversionPct) : "—"],
      ["Drop-off", previous.sessions ? pct(selected.dropOffPct) : "—"],
      ["Median time from previous stage", median == null ? "—" : `${count(median)} s`],
    ]);
  }
  const counts = Object.entries(selected.eventCounts).sort((a, b) => b[1] - a[1]);
  if (counts.length) {
    const list = element("ul", "funnel-inline-counts");
    for (const [event, total] of counts) list.append(element("li", "", `${event} · ${count(total)}`));
    content.append(list);
  } else {
    content.append(element("p", "", "No events recorded at this stage."));
  }
  if (detail.textContent !== content.textContent) detail.replaceChildren(content);
  detail.hidden = false;
}

function renderStages(stages, totalEvents) {
  find("stage-total").textContent = `${count(totalEvents)} events`;
  const focused = stageList.contains(document.activeElement) ? document.activeElement.dataset.stage : undefined;
  stageList.replaceChildren(...stages.map(({ stage, label, pctOfTotal, sessions }) => {
    const button = element("button", "funnel-step");
    button.type = "button";
    button.dataset.stage = stage;
    button.setAttribute("aria-controls", "funnel-stage-detail");
    button.append(
      element("span", "funnel-step-code", `S${stage}`),
      element("span", "", label),
      meter(pctOfTotal),
      element("span", "funnel-step-value", count(sessions)),
      element("span", "funnel-step-share", pct(pctOfTotal)),
    );
    return button;
  }));
  selectStage(activeStage);
  if (focused !== undefined) stageList.querySelector(`[data-stage="${focused}"]`)?.focus({ preventScroll: true });
}

function renderGates(gates) {
  const sampled = gates.filter((gate) => gate.evalSamples > 0).sort((a, b) => a.passRatePct - b.passRatePct);
  const bottleneck = sampled[0];
  find("gate-note").textContent = bottleneck
    ? `Lowest pass rate · ${bottleneck.label} (${pct(bottleneck.passRatePct)})`
    : "No gate evaluations in this selection.";
  find("gates").replaceChildren(...gates.map((gate) => {
    const row = element("li", "funnel-gate-row");
    if (gate.gate === bottleneck?.gate) row.dataset.bottleneck = "";
    const head = element("div", "funnel-gate-top");
    head.append(
      element("strong", "", gate.label),
      element("span", "", gate.evalSamples ? pct(gate.passRatePct) : "—"),
    );
    const mean = gate.evalSamples ? ` · ${pct(gate.avgProbability * 100)} mean probability` : "";
    row.append(
      head, meter(gate.passRatePct),
      element("small", "", `${count(gate.evalSamples)} samples${mean} · ${count(gate.confirmCount)} confirms`),
    );
    return row;
  }));
}

function svgNode(tag, attrs, label) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  if (label !== undefined) node.textContent = label;
  return node;
}

function renderTrend(rows) {
  const hasActivity = rows.some((row) => row.sessions);
  find("trend-values").hidden = !hasActivity;
  if (!hasActivity) {
    trendChart.replaceChildren(element("p", "funnel-empty", "No daily activity in this selection."));
    return;
  }

  const width = Math.max(250, Math.round(trendChart.clientWidth));
  const height = 232;
  const plot = { left: 39, top: 14, right: width - 38, bottom: height - 32 };
  const peak = rows.reduce((max, row) => Math.max(max, ...series.map(({ key }) => row[key])), 0);
  const step = Math.max(1, Math.ceil(peak / 4));
  const tickCount = Math.ceil(peak / step);
  const scale = tickCount * step;
  const x = (index) => rows.length === 1 ? (plot.left + plot.right) / 2 :
    plot.left + (plot.right - plot.left) * index / (rows.length - 1);
  const y = (value) => plot.bottom - (plot.bottom - plot.top) * value / scale;
  const svg = svgNode("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "Daily time series for sessions, workspace sessions, evaluation calls, and handoff exports",
  });

  for (let value = 0; value <= scale; value += step) {
    const yy = y(value);
    svg.append(
      svgNode("line", { x1: plot.left, x2: plot.right, y1: yy, y2: yy, class: "funnel-grid-line" }),
      svgNode("text", { x: plot.left - 7, y: yy + 4, "text-anchor": "end" }, Intl.NumberFormat("en", { notation: "compact" }).format(value)),
    );
  }

  const ticks = Math.min(rows.length, Math.max(2, Math.floor(width / 91)));
  for (let tick = 0; tick < ticks; tick += 1) {
    const index = ticks === 1 ? 0 : Math.round(tick * (rows.length - 1) / (ticks - 1));
    const label = dayLabel.format(new Date(`${rows[index].date}T00:00:00Z`));
    svg.append(svgNode("text", { x: x(index), y: height - 10, "text-anchor": "middle" }, label));
  }

  // Draw workspace sessions over total sessions so coincident lines remain legible.
  for (const { key, color, dash } of [series[2], series[3], series[0], series[1]]) {
    if (!rows.some((row) => row[key])) continue;
    const attrs = { fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" };
    if (dash) attrs["stroke-dasharray"] = dash;
    svg.append(svgNode("polyline", { ...attrs, points: rows.map((row, index) => `${x(index)},${y(row[key])}`).join(" ") }));
    if (rows.length <= 10) {
      rows.forEach((row, index) => {
        if (row[key]) svg.append(svgNode("circle", { cx: x(index), cy: y(row[key]), r: 3, fill: color }));
      });
    }
  }
  trendChart.replaceChildren(svg);
}

function renderTrendTable() {
  if (!dashboard || !find("trend-values").open) return;
  renderTable(find("trend-table"), "Daily values", [["Date"], ...series.map(({ label }) => [label, true])],
    dashboard.dailyTrend.map((row) => [row.date, ...series.map(({ key }) => count(row[key]))]));
}

function renderDetails(data) {
  renderTable(find("cards"), "Card usage", [["Card"], ["Opens", true], ["Confirms", true], ["Rate", true]],
    data.cards.map((card) => [card.label, count(card.opens), count(card.confirms), card.opens ? pct(card.confirmRatePct) : "—"]));

  const approval = find("approval");
  const oldDetails = approval.querySelector("details");
  const pairs = [
    ["Opened", "opened"], ["Requested", "requested"], ["Generated", "generated"], ["Failed", "failed"],
    ["Approved", "approved"], ["Rejected", "rejected"], ["Review sheets", "reviewSheetExported"],
  ];
  const content = document.createDocumentFragment();
  renderDefinitions(content, pairs.map(([label, key]) => [label, count(data.approvalBreakdown[key])]))
    .className = "funnel-approval-counts";
  if (data.approvalBreakdown.byPreset.length) {
    const more = element("details", "funnel-approval-detail");
    more.open = oldDetails?.open ?? false;
    const table = element("div", "funnel-table-scroll");
    more.append(element("summary", "", "Breakdown by approval preset"), table);
    renderTable(table, "Visual approval presets", [["Preset"], ...pairs.map(([label]) => [label, true])],
      data.approvalBreakdown.byPreset.map((row) => [title(row.presetId), ...pairs.map(([, key]) => count(row[key]))]));
    content.append(more);
  }
  approval.replaceChildren(content);

  find("api-note").textContent = `API errors ${pct(data.kpis.apiErrorRate)} · recorded cost ${money.format(data.kpis.totalCostUsd)}`;
  renderTable(find("api"), "API performance",
    [["Endpoint"], ["Calls", true], ["Success", true], ["p50", true], ["p95", true], ["Cost", true]],
    data.apiPerformance.map((row) => [
      title(row.endpoint), count(row.calls), row.calls ? pct(row.successRatePct) : "—",
      row.calls ? latency(row.p50LatencyMs) : "—", row.calls ? latency(row.p95LatencyMs) : "—", money.format(row.totalCostUsd),
    ]));
}

function time(value) {
  const node = element("time", "", timeLabel.format(new Date(value)));
  node.dateTime = value;
  node.title = value;
  return node;
}

function renderLive(data) {
  const stage = (id) => `S${id} · ${data.funnel[id]?.label ?? "—"}`;
  renderTable(find("sessions"), "Recent sessions",
    [["Session"], ["Traffic"], ["Last seen"], ["Stage"], ["Preset"], ["Gates", true], ["Evaluations", true], ["Confirms", true], ["Cost", true]],
    data.recentSessions.map((row) => [
      element("code", "funnel-session-id", row.sessionId), trafficLabel(row.trafficClass), time(row.lastSeenAt),
      stage(row.furthestStage), row.lastPresetId ? presetLabel(row.lastPresetId) : "—", `${row.maxGatesPassed}/8`,
      count(row.evalCount), count(row.cardConfirmCount), money.format(row.totalCostUsd),
    ]), "No sessions in this selection.");
  renderTable(find("events"), "Recent events",
    [["Time"], ["Event"], ["Session"], ["Traffic"], ["Stage"], ["Source"], ["Preset"], ["Result"], ["Latency", true]],
    data.recentEvents.map((row) => [
      time(row.occurredAt), row.eventName, element("code", "funnel-session-id", row.sessionId),
      trafficLabel(row.trafficClass), stage(row.stage), title(row.source),
      row.presetId ? presetLabel(row.presetId) : "—",
      row.source === "server" ? row.success ? "OK" : "Failed" : "—", latency(row.latencyMs),
    ]), "No events in this selection.");
}

function render(data) {
  renderControls(data.meta.availablePresets);
  showUpdated(data.meta);
  renderKpis(data.kpis);
  renderStages(data.funnel, data.meta.totalEvents);
  renderGates(data.gates);
  renderTrend(data.dailyTrend);
  renderTrendTable();
  renderDetails(data);
  renderLive(data);
  const devHidden = data.meta.traffic === "external" ? data.meta.trafficCounts?.developerSessions ?? 0 : 0;
  setNotice(!data.meta.supabaseConnected
    ? "Telemetry storage is unconfigured."
    : !data.meta.totalEvents
      ? devHidden > 0
        ? `No external telemetry in this selection. ${count(devHidden)} developer session${devHidden === 1 ? "" : "s"} hidden by Traffic filter.`
        : "No telemetry in this selection. Try a wider range, all presets, or another traffic view."
      : devHidden > 0
        ? `Showing external traffic. ${count(devHidden)} developer session${devHidden === 1 ? "" : "s"} excluded.`
        : "");
}

function updateLocation() {
  const next = new URL(location.href);
  next.searchParams.set("range", range);
  if (preset === "all") next.searchParams.delete("preset");
  else next.searchParams.set("preset", preset);
  if (traffic === "external") next.searchParams.delete("traffic");
  else next.searchParams.set("traffic", traffic);
  history.replaceState(history.state, "", next);
}

async function refresh({ automatic = false } = {}) {
  if (automatic && (controller || document.hidden)) return;
  controller?.abort();
  const request = new AbortController();
  controller = request;
  const deadline = setTimeout(() => request.abort(), 17_000);
  const query = new URLSearchParams({ range, preset, traffic });
  renderControls();
  if (!automatic && !matchingDashboard()) setNotice("Loading telemetry…");
  refreshButton.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(`/api/telemetry/funnel?${query}`, { cache: "no-store", signal: request.signal });
    if (!response.ok) throw new Error("Unavailable");
    const data = await response.json();
    if (request !== controller) return;
    range = data.meta.range;
    preset = data.meta.preset;
    traffic = data.meta.traffic ?? traffic;
    dashboard = data;
    updateLocation();
    render(data);
  } catch {
    if (request !== controller) return;
    badge.textContent = "Supabase unavailable";
    badge.dataset.state = "error";
    const stale = dashboard ? " Showing the last successful snapshot." : "";
    setNotice(`Telemetry could not load. Select Refresh to retry.${stale}`, "error");
  } finally {
    clearTimeout(deadline);
    if (controller === request) {
      controller = undefined;
      refreshButton.removeAttribute("aria-busy");
    }
  }
}

rangeControl.addEventListener("click", (event) => {
  const selected = event.target.closest("button[data-range]")?.dataset.range;
  if (!selected || selected === range) return;
  range = selected;
  void refresh();
});
presetControl.addEventListener("change", () => {
  preset = presetControl.value;
  void refresh();
});
trafficControl?.addEventListener("change", () => {
  traffic = trafficControl.value;
  void refresh();
});
devClaimButton?.addEventListener("click", () => {
  const current = getDeveloperClaim();
  setDeveloperClaim(!current.manual);
  renderDevClaim();
});
refreshButton.addEventListener("click", () => void refresh());
exportButton.addEventListener("click", () => {
  if (!matchingDashboard()) return;
  const { meta } = dashboard;
  const json = new Blob([JSON.stringify(dashboard, null, 2), "\n"], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(json);
  const link = document.createElement("a");
  link.href = url;
  const trafficSuffix = meta.traffic && meta.traffic !== "external" ? `-${meta.traffic}` : "";
  link.download = `atelier-gate-funnel-${meta.range}-${meta.preset}${trafficSuffix}-${meta.generatedAt.slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

stageList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-stage]");
  if (button) selectStage(Number(button.dataset.stage));
});
stageList.addEventListener("keydown", (event) => {
  if (!["ArrowUp", "ArrowDown"].includes(event.key) || !event.target.dataset.stage) return;
  event.preventDefault();
  const next = Math.min(6, Math.max(0, Number(event.target.dataset.stage) + (event.key === "ArrowDown" ? 1 : -1)));
  selectStage(next);
  stageList.children[next].focus();
});

find("trend-legend").replaceChildren(...series.map(({ key, label, color }) => {
  const entry = element("li");
  entry.dataset.series = key;
  const line = element("span");
  line.style.setProperty("--funnel-series", color);
  line.setAttribute("aria-hidden", "true");
  entry.append(line, label);
  return entry;
}));
find("trend-values").addEventListener("toggle", renderTrendTable);

let previousChartWidth = 0;
new ResizeObserver(() => {
  const width = trendChart.clientWidth;
  if (width === previousChartWidth) return;
  previousChartWidth = width;
  if (dashboard) renderTrend(dashboard.dailyTrend);
}).observe(trendChart);

const autoToggle = find("auto");
let refreshTimer = null;

function stopAutoRefresh() {
  if (refreshTimer !== null) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

function syncAutoRefresh() {
  stopAutoRefresh();
  if (!autoToggle.checked) return;
  refreshTimer = setInterval(() => {
    void refresh({ automatic: true });
  }, 15_000);
}

autoToggle.addEventListener("change", syncAutoRefresh);
window.addEventListener("pagehide", stopAutoRefresh);
window.addEventListener("pageshow", syncAutoRefresh);

syncAutoRefresh();
void refresh();
