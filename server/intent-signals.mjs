export const INTENT_SIGNAL_CATEGORIES = Object.freeze([
  "dress",
  "top",
  "shirt",
  "skirt",
  "pants",
  "outerwear",
  "jumpsuit",
]);

export const INTENT_SIGNAL_SLEEVES = Object.freeze([
  "none",
  "regular",
  "puff",
  "flare",
]);

export const INTENT_SIGNAL_OCCLUDED_IDS = Object.freeze([
  "neckline",
  "sleeveShape",
  "waistShape",
  "closure",
  "hemMotion",
]);

export const INTENT_SIGNAL_THRESHOLDS = Object.freeze({
  choiceMinConfidence: 0.6,
  choiceMinMargin: 0.15,
  occludedMinProbability: 0.65,
});

export const INTENT_SIGNAL_QUESTION_NAMES = Object.freeze({
  category: "intent_signal_category",
  sleeve: "intent_signal_sleeve",
  occluded: Object.freeze({
    neckline: "intent_signal_occluded_neckline",
    sleeveShape: "intent_signal_occluded_sleeve_shape",
    waistShape: "intent_signal_occluded_waist_shape",
    closure: "intent_signal_occluded_closure",
    hemMotion: "intent_signal_occluded_hem_motion",
  }),
});

const CATEGORY_SET = new Set(INTENT_SIGNAL_CATEGORIES);
const SLEEVE_SET = new Set(INTENT_SIGNAL_SLEEVES);
const LOWER_ONLY_CATEGORIES = new Set(["skirt", "pants"]);

const CATEGORY_CHOICES = Object.freeze([
  { value: "dress", description: "One-piece dress or gown combining bodice and skirt." },
  { value: "top", description: "Upper-body tee, knit, tank, camisole, blouse, or sweater without a tailored shirt collar and front button placket." },
  { value: "shirt", description: "Tailored woven button-up shirt or structured collared shirt with a front placket." },
  { value: "skirt", description: "Lower-body skirt as the target garment." },
  { value: "pants", description: "Lower-body trousers, jeans, or shorts as the target garment." },
  { value: "outerwear", description: "Jacket, blazer, coat, trench, or cardigan worn as an outer layer." },
  { value: "jumpsuit", description: "One-piece garment combining bodice and pants or romper legs." },
  { value: "uncertain", description: "Target garment category is obscured, ambiguous, or cannot be identified reliably from the photo(s)." },
]);

const SLEEVE_CHOICES = Object.freeze([
  { value: "none", description: "Sleeveless garment (tank, straps, halter, strapless) or lower-body garment with no sleeves." },
  { value: "regular", description: "Standard straight, fitted, set-in, drop-shoulder, or raglan sleeve without strong puff or flare volume." },
  { value: "puff", description: "Voluminous puff, gathered-crown, bishop, or lantern sleeve gathered at the shoulder or cuff." },
  { value: "flare", description: "Flared, bell, trumpet, or wide-opening sleeve visibly expanding toward the cuff." },
  { value: "uncertain", description: "Sleeve silhouette is obscured, cropped out of frame, or cannot be identified reliably." },
]);

const OCCLUSION_SPECS = Object.freeze([
  {
    id: "neckline",
    questionName: INTENT_SIGNAL_QUESTION_NAMES.occluded.neckline,
    instructions:
      "Inspect the attached reference photo(s): is the garment's neckline or collar significantly obscured (by hair, scarf, jewelry, hand, shadow, or framing) so its neckline shape cannot be seen reliably?",
  },
  {
    id: "sleeveShape",
    questionName: INTENT_SIGNAL_QUESTION_NAMES.occluded.sleeveShape,
    instructions:
      "Inspect the attached reference photo(s): is the garment's sleeve or armhole silhouette significantly obscured (by pose, crossed arms, outer layer, bag, or framing) so its sleeve shape cannot be seen reliably?",
  },
  {
    id: "waistShape",
    questionName: INTENT_SIGNAL_QUESTION_NAMES.occluded.waistShape,
    instructions:
      "Inspect the attached reference photo(s): is the garment's waist area significantly obscured (by arms, bag, belt, outerwear, tucked styling, or framing) so its waist shaping cannot be seen reliably?",
  },
  {
    id: "closure",
    questionName: INTENT_SIGNAL_QUESTION_NAMES.occluded.closure,
    instructions:
      "Inspect the attached reference photo(s): is the garment's closure or entry (zipper, buttons, placket, lacing, or tie) not reliably visible because it sits on an unshown back/side view or is covered by hair, arms, or props?",
  },
  {
    id: "hemMotion",
    questionName: INTENT_SIGNAL_QUESTION_NAMES.occluded.hemMotion,
    instructions:
      "Inspect the attached reference photo(s): is the garment's bottom hem obscured (tucked into trousers/skirt/waistband, cropped out of frame, or hidden behind hands or props) so hemline shape and movement cannot be seen reliably?",
  },
]);

export function buildIntentSignalQuestions() {
  return [
    {
      name: INTENT_SIGNAL_QUESTION_NAMES.category,
      type: "choice",
      instructions:
        "Inspect ONLY the attached garment reference photo(s) and classify the primary target garment category. Do not estimate numeric measurements. Pick uncertain if the garment is obscured or ambiguous.",
      choices: CATEGORY_CHOICES.map((choice) => ({ ...choice })),
    },
    {
      name: INTENT_SIGNAL_QUESTION_NAMES.sleeve,
      type: "choice",
      instructions:
        "Inspect ONLY the attached garment reference photo(s) and classify the target garment's sleeve shape. Do not estimate numeric measurements. Pick none for sleeveless or lower-body garments, and pick uncertain if sleeves are hidden or cropped.",
      choices: SLEEVE_CHOICES.map((choice) => ({ ...choice })),
    },
    ...OCCLUSION_SPECS.map(({ questionName, instructions }) => ({
      name: questionName,
      type: "predicate",
      instructions,
    })),
  ];
}

function parseUnitProbability(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric >= 0 && numeric <= 1 ? numeric : null;
  }
  return null;
}

function parseDistribution(rawProbabilities) {
  if (rawProbabilities == null) return { present: false, valid: true, entries: [] };
  const entries = [];

  if (Array.isArray(rawProbabilities)) {
    for (const item of rawProbabilities) {
      if (!item || typeof item !== "object") return { present: true, valid: false, entries: [] };
      const value = String(item.value ?? item.choice ?? item.label ?? "").trim();
      const rawProb = item.probability ?? item.confidence ?? item.score;
      const probability = parseUnitProbability(rawProb);
      if (!value || probability === null) return { present: true, valid: false, entries: [] };
      entries.push({ value, probability });
    }
  } else if (typeof rawProbabilities === "object") {
    for (const [key, rawProb] of Object.entries(rawProbabilities)) {
      const value = key.trim();
      const probability = parseUnitProbability(rawProb);
      if (!value || probability === null) return { present: true, valid: false, entries: [] };
      entries.push({ value, probability });
    }
  } else {
    return { present: true, valid: false, entries: [] };
  }

  entries.sort((left, right) => right.probability - left.probability);
  return { present: entries.length > 0, valid: true, entries };
}

function extractReliableChoice(answer, allowedSet) {
  if (!answer || typeof answer !== "object") return undefined;

  const hasExplicitConfidence = answer.confidence !== undefined || answer.probability !== undefined;
  const rawExplicitConfidence = answer.confidence !== undefined ? answer.confidence : answer.probability;
  const explicitConfidence = hasExplicitConfidence ? parseUnitProbability(rawExplicitConfidence) : null;
  if (hasExplicitConfidence && explicitConfidence === null) return undefined;

  const choice = typeof answer.choice === "string" ? answer.choice.trim() : "";
  const distribution = parseDistribution(answer.probabilities);
  if (!distribution.valid) return undefined;

  if (distribution.present) {
    const top = distribution.entries[0];
    const secondProb = distribution.entries[1]?.probability ?? 0;
    if (choice && choice !== top.value) return undefined;
    if (!allowedSet.has(top.value)) return undefined;
    const effectiveConfidence = explicitConfidence === null
      ? top.probability
      : Math.min(top.probability, explicitConfidence);
    if (effectiveConfidence < INTENT_SIGNAL_THRESHOLDS.choiceMinConfidence) return undefined;
    if (top.probability - secondProb < INTENT_SIGNAL_THRESHOLDS.choiceMinMargin) return undefined;
    return top.value;
  }

  if (!choice || !allowedSet.has(choice)) return undefined;
  if (explicitConfidence === null || explicitConfidence < INTENT_SIGNAL_THRESHOLDS.choiceMinConfidence) {
    return undefined;
  }
  return choice;
}

export function extractIntentSignalsFromAnswers(answers) {
  if (!answers || typeof answers !== "object") return undefined;

  const category = extractReliableChoice(
    answers[INTENT_SIGNAL_QUESTION_NAMES.category],
    CATEGORY_SET,
  );
  const rawSleeve = extractReliableChoice(
    answers[INTENT_SIGNAL_QUESTION_NAMES.sleeve],
    SLEEVE_SET,
  );
  const sleeve = category && LOWER_ONLY_CATEGORIES.has(category) && rawSleeve && rawSleeve !== "none"
    ? undefined
    : rawSleeve;

  const occluded = [];
  for (const { id, questionName } of OCCLUSION_SPECS) {
    const answer = answers[questionName];
    if (!answer || typeof answer !== "object") continue;
    const rawProb = answer.probability !== undefined ? answer.probability : answer.noul;
    const probability = parseUnitProbability(rawProb);
    if (probability !== null && probability >= INTENT_SIGNAL_THRESHOLDS.occludedMinProbability) {
      occluded.push(id);
    }
  }

  const signals = {};
  if (category) signals.category = category;
  if (sleeve) signals.sleeve = sleeve;
  if (occluded.length > 0) signals.occluded = occluded;
  return Object.keys(signals).length > 0 ? signals : undefined;
}
