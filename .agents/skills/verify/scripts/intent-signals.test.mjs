import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PASSING_GATES, PNG_URL } from "./fixtures.mjs";

clearLiveConfig();
const scratch = await mkdtemp(join(tmpdir(), "atelier-gate-intent-signals-"));
process.env.ATELIER_GATE_DATA_DIR = scratch;
after(() => rm(scratch, { recursive: true, force: true }));

const { default: evaluate } = await import("../../../../api/evaluate.mjs");
const { buildEvaluationDecisionQuestions } = await import("../../../../server/core.mjs");
const {
  INTENT_SIGNAL_CATEGORIES,
  INTENT_SIGNAL_OCCLUDED_IDS,
  INTENT_SIGNAL_QUESTION_NAMES,
  INTENT_SIGNAL_SLEEVES,
  buildIntentSignalQuestions,
  extractIntentSignalsFromAnswers,
} = await import("../../../../server/intent-signals.mjs");

const BASE_EVAL_QUESTION_NAMES = buildEvaluationDecisionQuestions().map(({ name }) => name);
const BASE_PASSING_ANSWERS = [
  ...Object.keys(PASSING_GATES).map((key) => ({ name: "gate_" + key, probability: 0.96 })),
  { name: "overall_ready", probability: 0.96 },
  { name: "visual_hem_occluded", probability: 0.14 },
  { name: "visual_sheer_splicing", probability: 0.08 },
  { name: "clarity_score", score: 4 },
  { name: "next_element", choice: "ready_seal", confidence: 0.97, probabilities: { ready_seal: 0.97 } },
];

test("intent-signals questions cover only allowed enums and occlusion predicates with no numeric questions", () => {
  assert.deepEqual([...INTENT_SIGNAL_CATEGORIES], [
    "dress", "top", "shirt", "skirt", "pants", "outerwear", "jumpsuit",
  ]);
  assert.deepEqual([...INTENT_SIGNAL_SLEEVES], ["none", "regular", "puff", "flare"]);
  assert.deepEqual([...INTENT_SIGNAL_OCCLUDED_IDS], [
    "neckline", "sleeveShape", "waistShape", "closure", "hemMotion",
  ]);

  const questions = buildIntentSignalQuestions();
  assert.equal(questions.length, 7);
  for (const question of questions) {
    assert.ok(question.type === "choice" || question.type === "predicate", question.name);
    assert.ok(!BASE_EVAL_QUESTION_NAMES.includes(question.name), `Collides with base question ${question.name}`);
  }

  const categoryQuestion = questions.find(({ name }) => name === INTENT_SIGNAL_QUESTION_NAMES.category);
  assert.deepEqual(
    categoryQuestion.choices.map(({ value }) => value),
    [...INTENT_SIGNAL_CATEGORIES, "uncertain"],
  );
  const sleeveQuestion = questions.find(({ name }) => name === INTENT_SIGNAL_QUESTION_NAMES.sleeve);
  assert.deepEqual(
    sleeveQuestion.choices.map(({ value }) => value),
    [...INTENT_SIGNAL_SLEEVES, "uncertain"],
  );
});

test("evaluate appends intent-signal questions in the same provider call when opted in with a real front photo", async (t) => {
  let fetchCount = 0;
  let capturedQuestionNames = [];
  t.mock.method(globalThis, "fetch", async (url, request) => {
    fetchCount += 1;
    assert.equal(new URL(url).hostname, "ai-gateway.vercel.sh");
    const payload = JSON.parse(request.body);
    capturedQuestionNames = payload.questions.map(({ name }) => name);
    return Response.json({
      answers: [
        ...BASE_PASSING_ANSWERS,
        {
          name: INTENT_SIGNAL_QUESTION_NAMES.category,
          choice: "dress",
          confidence: 0.91,
          probabilities: { dress: 0.91, top: 0.06, uncertain: 0.03 },
        },
        {
          name: INTENT_SIGNAL_QUESTION_NAMES.sleeve,
          choice: "puff",
          confidence: 0.84,
          probabilities: [
            { value: "puff", probability: 0.84 },
            { value: "regular", probability: 0.12 },
            { value: "uncertain", probability: 0.04 },
          ],
        },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.neckline, probability: 0.12 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.sleeveShape, probability: 0.25 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.waistShape, probability: 0.79 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.closure, noul: 0.86 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.hemMotion, probability: 0.65 },
      ],
    });
  });
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";

  const garment = { ...CONFIRMED_GARMENT, frontImage: "/samples/01/missing.jpg", backImage: "" };
  const result = await call(evaluate, {
    body: {
      garment,
      frontImageDataUrl: PNG_URL,
      includeOptionHints: false,
      includeIntentSignals: true,
    },
  });

  assert.equal(result.code, 200, JSON.stringify(result.body));
  assert.equal(fetchCount, 1);
  assert.deepEqual(capturedQuestionNames.slice(0, BASE_EVAL_QUESTION_NAMES.length), BASE_EVAL_QUESTION_NAMES);
  assert.equal(capturedQuestionNames.length, BASE_EVAL_QUESTION_NAMES.length + 7);
  assert.deepEqual(result.body.intentSignals, {
    category: "dress",
    sleeve: "puff",
    occluded: ["waistShape", "closure", "hemMotion"],
  });
  assert.equal(result.body.visualSignals.hemOccluded, 0.14);
  assert.equal(result.body.clarityScore, 4);
});

test("evaluate preserves existing questions and omits intentSignals unless includeIntentSignals is strictly true", async (t) => {
  const seenLengths = [];
  t.mock.method(globalThis, "fetch", async (_url, request) => {
    const payload = JSON.parse(request.body);
    seenLengths.push(payload.questions.length);
    return Response.json({
      answers: [
        ...BASE_PASSING_ANSWERS,
        { name: INTENT_SIGNAL_QUESTION_NAMES.category, choice: "shirt", confidence: 0.95 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.sleeve, choice: "regular", confidence: 0.95 },
        { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.closure, probability: 0.92 },
      ],
    });
  });
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";

  for (const flag of [undefined, false, "true", 1]) {
    const body = {
      garment: CONFIRMED_GARMENT,
      includeOptionHints: false,
      ...(flag !== undefined ? { includeIntentSignals: flag } : {}),
    };
    const result = await call(evaluate, { body });
    assert.equal(result.code, 200);
    assert.equal("intentSignals" in result.body, false, `Unexpected intentSignals for flag=${String(flag)}`);
  }
  assert.deepEqual(seenLengths, Array(4).fill(BASE_EVAL_QUESTION_NAMES.length));
});

test("evaluate omits intentSignals and skips appending questions without a resolved real front image", async (t) => {
  const seenLengths = [];
  t.mock.method(globalThis, "fetch", async (_url, request) => {
    const payload = JSON.parse(request.body);
    seenLengths.push(payload.questions.length);
    return Response.json({ answers: BASE_PASSING_ANSWERS });
  });
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";

  const noFrontGarment = { ...CONFIRMED_GARMENT, frontImage: "/samples/01/missing.jpg", backImage: "" };
  const cases = [
    { garment: noFrontGarment, includeOptionHints: false, includeIntentSignals: true },
    {
      garment: noFrontGarment,
      frontImageDataUrl: "data:image/svg+xml;base64," + Buffer.from("<svg/>").toString("base64"),
      includeOptionHints: false,
      includeIntentSignals: true,
    },
    {
      garment: noFrontGarment,
      backImageDataUrl: PNG_URL,
      includeOptionHints: false,
      includeIntentSignals: true,
    },
  ];

  for (const body of cases) {
    const result = await call(evaluate, { body });
    assert.equal(result.code, 200);
    assert.equal("intentSignals" in result.body, false);
  }
  assert.deepEqual(seenLengths, Array(cases.length).fill(BASE_EVAL_QUESTION_NAMES.length));
});

test("evaluate omits intentSignals without provider or under isolated runtime and never fabricates defaults", async (t) => {
  t.after(() => {
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.ATELIER_GATE_ISOLATED;
  });

  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.ATELIER_GATE_ISOLATED;
  const noProvider = await call(evaluate, {
    body: {
      garment: CONFIRMED_GARMENT,
      frontImageDataUrl: PNG_URL,
      includeIntentSignals: true,
    },
  });
  assert.equal(noProvider.code, 200);
  assert.equal(noProvider.body.endpoint, "local/fallback");
  assert.equal("intentSignals" in noProvider.body, false);

  process.env.AI_GATEWAY_API_KEY = "fixture-only";
  process.env.ATELIER_GATE_ISOLATED = "1";
  const isolated = await call(evaluate, {
    body: {
      garment: CONFIRMED_GARMENT,
      frontImageDataUrl: PNG_URL,
      includeIntentSignals: true,
    },
  });
  assert.equal(isolated.code, 200);
  assert.equal(isolated.body.endpoint, "local/fallback");
  assert.equal("intentSignals" in isolated.body, false);
});

test("evaluate omits uncertain, split, or malformed fields and omits intentSignals when nothing is reliable", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    answers: [
      ...BASE_PASSING_ANSWERS,
      {
        name: INTENT_SIGNAL_QUESTION_NAMES.category,
        choice: "top",
        probabilities: { top: 0.56, shirt: 0.44 },
      },
      {
        name: INTENT_SIGNAL_QUESTION_NAMES.sleeve,
        choice: "flare",
        confidence: 0.88,
      },
      { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.neckline, probability: 0.55 },
      { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.hemMotion, probability: "NaN" },
    ],
  }));
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";

  const partial = await call(evaluate, {
    body: { garment: CONFIRMED_GARMENT, includeOptionHints: false, includeIntentSignals: true },
  });
  assert.equal(partial.code, 200);
  assert.deepEqual(partial.body.intentSignals, { sleeve: "flare" });

  t.mock.method(globalThis, "fetch", async () => Response.json({
    answers: [
      ...BASE_PASSING_ANSWERS,
      { name: INTENT_SIGNAL_QUESTION_NAMES.category, choice: "uncertain", confidence: 0.92 },
      { name: INTENT_SIGNAL_QUESTION_NAMES.sleeve, choice: "cap_sleeve", confidence: 0.99 },
      { name: INTENT_SIGNAL_QUESTION_NAMES.occluded.closure, probability: 0.64 },
    ],
  }));
  const empty = await call(evaluate, {
    body: { garment: CONFIRMED_GARMENT, includeOptionHints: false, includeIntentSignals: true },
  });
  assert.equal(empty.code, 200);
  assert.equal("intentSignals" in empty.body, false);
});

test("extractIntentSignalsFromAnswers enforces boundary guards and domain consistency", () => {
  assert.equal(extractIntentSignalsFromAnswers(null), undefined);
  assert.equal(extractIntentSignalsFromAnswers({}), undefined);

  // Reject out-of-range probabilities, tight margins, and choice/distribution conflicts.
  assert.equal(extractIntentSignalsFromAnswers({
    [INTENT_SIGNAL_QUESTION_NAMES.category]: {
      choice: "shirt",
      probabilities: { shirt: 1.4, top: 0.8 },
    },
    [INTENT_SIGNAL_QUESTION_NAMES.sleeve]: {
      choice: "regular",
      probabilities: { regular: 0.63, puff: 0.52 },
    },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.waistShape]: { probability: 1.2 },
  }), undefined);

  assert.equal(extractIntentSignalsFromAnswers({
    [INTENT_SIGNAL_QUESTION_NAMES.category]: {
      choice: "top",
      confidence: 0.9,
      probabilities: { dress: 0.8, top: 0.2 },
    },
  }), undefined);

  // Lower-body garments suppress contradictory sleeves without fabricating "none".
  assert.deepEqual(extractIntentSignalsFromAnswers({
    [INTENT_SIGNAL_QUESTION_NAMES.category]: { choice: "skirt", confidence: 0.89 },
    [INTENT_SIGNAL_QUESTION_NAMES.sleeve]: { choice: "puff", confidence: 0.82 },
  }), { category: "skirt" });

  // Explicit reliable "none" is preserved on lower-body garments alongside all valid occlusion ids.
  assert.deepEqual(extractIntentSignalsFromAnswers({
    [INTENT_SIGNAL_QUESTION_NAMES.category]: { choice: "pants", confidence: 0.9 },
    [INTENT_SIGNAL_QUESTION_NAMES.sleeve]: { choice: "none", confidence: 0.9 },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.neckline]: { probability: 0.7 },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.sleeveShape]: { probability: 0.72 },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.waistShape]: { probability: 0.8 },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.closure]: { noul: 0.91 },
    [INTENT_SIGNAL_QUESTION_NAMES.occluded.hemMotion]: { probability: 0.66 },
  }), {
    category: "pants",
    sleeve: "none",
    occluded: ["neckline", "sleeveShape", "waistShape", "closure", "hemMotion"],
  });
});
