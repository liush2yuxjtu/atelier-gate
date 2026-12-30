import { readFile, writeFile } from "node:fs/promises";
import { decodeRasterBase64, TMP_CODEX_AUTH_CACHE } from "./images.mjs";
import { isIsolatedRuntime } from "./runtime.mjs";
import { responseEvents } from "./responseEvents.mjs";
import {
  applyV2GateRequirements,
  hasLockedV2Measurements,
  hasReadyV2Fabric,
  predictLocalVolumeHint,
  TOPOLOGY_OPTIONS,
} from "../shared/garment-spec.mjs";
import { buildGarmentClarification } from "../shared/module01-clarifier.mjs";
export { resolveLocalImageBuffer, resolveSampleImageDataUrl, TMP_GENERATED_DIR, TMP_HANDOFFS_DIR } from "./images.mjs";
import {
  SERVER_STATE_MACHINES,
  evaluateGateRoutingTransition,
  classifyCredentialFreshness,
  createInitialOAuthState,
  oauthTransition,
} from "./machines/index.mjs";
import {
  isOAuthStoreConfigured,
  readPersistedOAuthCredential,
  withOAuthRefreshLock,
  writePersistedOAuthCredential,
} from "./oauthStore.mjs";

export { SERVER_STATE_MACHINES };

export const LUNA_DECISIONS_URL = "https://ai-gateway.vercel.sh/v1/decisions";
export const LUNA_MODEL = "openai/gpt-6-luna-decisions";
export const CODEX_RESPONSES_URL =
  "https://chatgpt.com/backend-api/codex/responses";
export const CODEX_TOKEN_URL = "https://auth.openai.com/oauth/token";
export const CODEX_OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
export const CODEX_IMAGE_MODEL = "gpt-6-luna";

let cachedCodexAuth = null;

export const PROVIDER_MODELS = {
  "luna-decisions": {
    id: LUNA_MODEL,
    label: "Luna Decisions",
    vendor: "OpenAI GPT-6 Luna Decisions (Multimodal /v1/decisions)",
  },
};

export const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

export function resolveGatewayKey() {
  if (isIsolatedRuntime()) return null;
  const key = process.env.AI_GATEWAY_API_KEY || "";
  if (key && !key.startsWith("!")) return key;
  return null;
}

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Atelier-Session-Id, X-Atelier-Visitor-Id, X-Atelier-Dev");
}

export async function readJsonBody(req) {
  const maxBytes = 12 * 1024 * 1024;
  function parse(text) {
    if (Buffer.byteLength(text) > maxBytes) throw new Error("Request body too large");
    return text.length ? JSON.parse(text.toString()) : {};
  }

  if (typeof req.body === "string" || Buffer.isBuffer(req.body)) return parse(req.body);
  if (req.body !== undefined) return req.body;

  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new Error("Request body too large");
    chunks.push(buffer);
  }
  return parse(Buffer.concat(chunks));
}

export function criteriaToChoices(criteriaObj) {
  return Object.entries(criteriaObj).map(([value, description]) => ({
    value,
    description,
  }));
}

export const FIXED_PRESET_ROUTING_CRITERIA = {
  view_pair:
    "Missing back photo, angled or occluded reference image, or separating excluded styling items (jeans, skirt, belt, hair, jewelry).",
  color_sampling:
    "Base garment RGB/Hex color sampling, washed/shadow brightness calibration, highlight exclusion, or solid base color fidelity.",
  silhouette_stage:
    "Bodice/torso ease, overall silhouette shape, waist looseness, garment length, or skirt slit height.",
  hem_occlusion:
    "Hem shape (level, curved, high-low, asymmetric) or resolving tucked-in and waistband-concealed hems obscured by trousers or skirts.",
  sleeve_armhole:
    "Sleeve type (set-in, drop-shoulder, raglan, bishop, sleeveless), sleeve length, cuff opening, armhole depth, or forearm clipping.",
  strap_shoulder:
    "Shoulder straps, off-shoulder slip, halter neck support, strapless stay-up tension, or shoulder seam slide.",
  landmark_pins:
    "Neckline shape (stand collar, boat, sweetheart, square, V-neck, U-scoop, cowl drape, criss-cross cutouts) or neckband binding.",
  corset_shaping:
    "Structured corset boning channels, bustier cup contour, rigid waist cinching, or princess-seam bust darts.",
  ruching_pleats:
    "Ruching gathers, center-front or side elastic shirring channels, box/accordion pleats, tie-gather knots, or draped fold density.",
  fabric_drape:
    "Base fabric class, weight, drape, stretch recovery, matte/sheen finish, or inner lining opacity.",
  surface_splicing:
    "Multi-fabric zoning or splicing (sheer mesh sleeves/yokes joined to opaque bodice), lace overlay zones, or placed floral/leopard prints.",
  closure_studio:
    "Garment entry and hardware: half-zipper, center/side invisible zipper, front placket/buttons, corset lace-up back, tie-back bow, rings, or pull-on.",
  dxf_frame:
    "Base avatar size chart (US 0 to M / US 10), Mia A-pose vs reference pose limits, DXF pattern upload, or 2D seam-length truing.",
};

export function buildIntentDecisionQuestions() {
  return [
    {
      name: "route_preset",
      type: "choice",
      instructions:
        "Route the designer message to the single best fixed Preset UI card from the 13 converged Atelier Gate buckets.",
      choices: criteriaToChoices(FIXED_PRESET_ROUTING_CRITERIA),
    },
    {
      name: "intent_area",
      type: "choice",
      instructions:
        "Identify the primary garment design verification topic the designer message addresses.",
      choices: criteriaToChoices({
        views: "Adding, checking, or confirming front or back reference photos.",
        color: "Sampling or locking base garment RGB/Hex color or brightness.",
        silhouette: "Adjusting fit, ease, waist shaping, hem occlusion, length, or sleeves.",
        fabric: "Specifying fabric handfeel, drape, stretch, lining, or sheer/print splicing.",
        closure: "Specifying back opening, invisible zip, half-zip, lace-up corset, tie strap, or pull-on entry.",
        trim: "Specifying neckline curve, collar, straps, ruching, pleats, lace edge, or hem finish.",
        pattern: "Specifying DXF pattern pieces, base avatar size, or pattern alignment.",
        approve: "Confirming everything looks right or asking to run a full final check.",
      }),
    },
    {
      name: "silhouette_value",
      type: "choice",
      instructions:
        "If the designer message mentions a silhouette or fit preference, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        bodycon: "Tight, bodycon, sculpted, second-skin, or close-fitted silhouette.",
        skimming: "Softly tailored, semi-fitted, skimming, or gently contoured silhouette.",
        draped: "Flowing, fluid, draped, ruched, or bias-cut movement.",
        architectural: "Structured, boned, crisp A-line, corset, or sculptural volume.",
        unchanged: "Message does not specify silhouette or fit.",
      }),
    },
    {
      name: "fabric_value",
      type: "choice",
      instructions:
        "If the designer message mentions a fabric type or drape feel, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        satin: "Liquid satin, silk charmeuse, glossy drape, or bias satin.",
        jersey: "Soft stretch jersey, modal knit, slinky elastic knit.",
        twill: "Structured woven twill, crisp cotton, boned corset fabric.",
        lace_mesh: "Sheer mesh, floral lace overlay, tulle, or lace trim.",
        heavy_knit: "Thick rib knit, heavy sweater knit, cozy structured jersey.",
        unchanged: "Message does not specify fabric.",
      }),
    },
    {
      name: "closure_value",
      type: "choice",
      instructions:
        "If the designer message specifies a garment closure or back construction, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        invisible_zip: "Center back or side invisible zipper.",
        lace_up: "Corset lacing, eyelets, ribbon tie-up back.",
        open_tie: "Open back with halter tie, knot strap, or draped tie.",
        pull_on: "No zipper, elastic pull-on stretch entry.",
        unchanged: "Message does not specify closure.",
      }),
    },
    {
      name: "neckline_value",
      type: "choice",
      instructions:
        "If the designer message mentions a neckline shape, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        boat: "Boat neck, slash neck, or off-shoulder horizontal line.",
        sweetheart: "Sweetheart, curved bustier, or bandeau neckline.",
        square: "Soft square neck, corset square front.",
        halter: "Halter neck, tie behind neck, or high draped collar.",
        unchanged: "Message does not specify neckline.",
      }),
    },
    {
      name: "finish_value",
      type: "choice",
      instructions:
        "If the designer message mentions an edge trim or surface detail, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        ruched: "Gathered ruching, tie-gather, or draped pleats.",
        lace_trim: "Scalloped lace edge, embroidered lace trim, or sheer border.",
        clean_faced: "Clean turned hem, invisible facing, minimal topstitch.",
        boned_seam: "Exposed boning channels, corset seams, or structured piping.",
        unchanged: "Message does not specify edge finish.",
      }),
    },
    {
      name: "size_value",
      type: "choice",
      instructions:
        "If the designer message mentions a base fit size or avatar size, pick it; otherwise pick unchanged.",
      choices: criteriaToChoices({
        "US 0": "XS, US 0, or petite sample model size.",
        "US 4": "S or US 4 sample size.",
        "US 8": "Medium-small or US 8 size.",
        "M / US 10": "Standard M, 40, or US 10 base block.",
        unchanged: "Message does not specify size.",
      }),
    },
  ];
}

export function buildEvaluationState(garment, message, { front, back }) {
  const spec = garment.garmentSpec?.schemaVersion === 2 ? garment.garmentSpec : null;
  return {
    ...(spec ? { garment_spec_v2: spec } : {}),
    garment_title: garment.title || "Untitled Garment",
    views_scope: {
      has_front_photo: Boolean(front),
      has_back_photo: Boolean(back),
      views_confirmed: Boolean(front && back && garment.viewsConfirmed === true),
      scope_target: garment.scopeTarget || "top_only",
      exclude_lower: garment.excludeLowerGarment !== false,
      exclude_accessories: garment.excludeAccessories !== false,
      back_note: garment.backNote || "none",
    },
    color_sampling: {
      base_color_hex: garment.baseColorHex || "unspecified",
      base_color_name: garment.baseColorName || "unspecified",
      surface_finish: garment.surfaceFinish || "matte",
      secondary_color_hex: garment.secondaryColorHex || "none",
      confirmed: Boolean(garment.colorConfirmed),
    },
    fabric_splicing: {
      chosen: garment.fabric || "unspecified",
      surface_splicing: garment.surfaceSplicing || "solid_uniform",
      drape_level: garment.drapeLevel ?? null,
      stretch_level: garment.stretchLevel ?? null,
      gsm_weight: garment.gsmWeight ?? 220,
      sheer_opacity: garment.sheerOpacity ?? 0,
      confirmed: spec ? hasReadyV2Fabric(spec) : Boolean(garment.fabricConfirmed),
    },
    neckline_strap: {
      neckline: garment.neckline || "unspecified",
      edge_finish: garment.edgeFinish || "unspecified",
      strap_style: garment.strapStyle || "unspecified",
      ruching_style: garment.ruchingStyle || "smooth",
      ruching_zone: garment.ruchingZone || "side_waist",
      pins_placed: Array.isArray(garment.pins) ? garment.pins.length : 0,
      confirmed: Boolean(garment.trimConfirmed),
    },
    sleeve_shoulder: {
      sleeve_style: garment.sleeveStyle || "unspecified",
      sleeve_cut: garment.sleeveCut || "set_in",
      cuff_finish: garment.cuffFinish || "straight_hem",
      armhole_ease: garment.armholeEase ?? null,
      confirmed: Boolean(garment.sleeveConfirmed),
    },
    torso_hem: {
      chosen: garment.silhouette || "unspecified",
      garment_length: garment.garmentLength || "hip",
      hem_occlusion: garment.hemOcclusion || "visible_level",
      hem_finish: garment.hemFinish || "twin_needle",
      ease_level: garment.easeLevel ?? null,
      confirmed: Boolean(garment.silhouetteConfirmed),
    },
    closure_hardware: {
      chosen: garment.closure || "unspecified",
      closure_location: garment.closureLocation || "none",
      hardware_finish: garment.hardwareFinish || "none",
      confirmed: Boolean(garment.closureConfirmed),
    },
    pattern_avatar: {
      size_base: garment.sizeBase || "unspecified",
      avatar_standard: garment.avatarStandard || "mia_apose",
      garment_length_cm: garment.garmentLengthCm ?? null,
      chest_ease_cm: garment.chestEaseCm ?? null,
      has_dxf: Boolean(garment.dxfName),
      dxf_entities: garment.dxfEntityCount || 0,
      confirmed: spec ? hasLockedV2Measurements(spec) : Boolean(garment.patternConfirmed),
    },
    designer_latest_message: message || "none",
  };
}

export function buildEvaluationDecisionQuestions() {
  return [
    {
      name: "gate_views",
      type: "predicate",
      instructions:
        "Return true ONLY if views_scope.has_front_photo is true, views_scope.has_back_photo is true, AND views_scope.views_confirmed is true.",
    },
    {
      name: "gate_color",
      type: "predicate",
      instructions:
        "Return true ONLY if color_sampling.base_color_hex is specified (not unspecified) AND color_sampling.confirmed is true.",
    },
    {
      name: "gate_fabric",
      type: "predicate",
      instructions:
        "Return true ONLY if fabric_splicing.chosen is specified (not unspecified) AND fabric_splicing.confirmed is true.",
    },
    {
      name: "gate_trim",
      type: "predicate",
      instructions:
        "Return true ONLY if neckline_strap.neckline is not unspecified, neckline_strap.edge_finish is not unspecified, AND neckline_strap.confirmed is true.",
    },
    {
      name: "gate_sleeve",
      type: "predicate",
      instructions:
        "Return true ONLY if sleeve_shoulder.sleeve_style is specified (not unspecified), sleeve_shoulder.armhole_ease is provided, AND sleeve_shoulder.confirmed is true.",
    },
    {
      name: "gate_silhouette",
      type: "predicate",
      instructions:
        "Return true ONLY if torso_hem.chosen is specified (not unspecified) AND torso_hem.confirmed is true.",
    },
    {
      name: "gate_closure",
      type: "predicate",
      instructions:
        "Return true ONLY if closure_hardware.chosen is specified (not unspecified) AND closure_hardware.confirmed is true.",
    },
    {
      name: "gate_pattern",
      type: "predicate",
      instructions:
        "Return true ONLY if pattern_avatar.size_base is specified (not unspecified) AND pattern_avatar.confirmed is true.",
    },
    {
      name: "overall_ready",
      type: "predicate",
      instructions:
        "Return true ONLY if ALL EIGHT gate sections (views_scope, color_sampling, fabric_splicing, neckline_strap, sleeve_shoulder, torso_hem, closure_hardware, pattern_avatar) are specified and confirmed.",
    },
    {
      name: "visual_hem_occluded",
      type: "predicate",
      instructions:
        "Inspect the attached reference photo(s): is the garment's bottom hem tucked into or concealed by trousers, a skirt, or a waistband?",
    },
    {
      name: "visual_sheer_splicing",
      type: "predicate",
      instructions:
        "Inspect the attached reference photo(s): does this garment combine sheer mesh/lace zones with opaque fabric panels or placed surface prints?",
    },
    {
      name: "clarity_score",
      type: "score",
      instructions:
        "Rate overall designer intake completeness across the eight converged verification gates from 0 (incomplete) to 4 (all eight gates confirmed and pattern-ready).",
      levels: [
        { label: "0_incomplete" },
        { label: "1_early_draft" },
        { label: "2_half_verified" },
        { label: "3_nearly_ready" },
        { label: "4_pattern_ready" },
      ],
    },
    {
      name: "next_element",
      type: "choice",
      instructions:
        "Select the single highest-priority pre-saved interactive UI card to spawn on the infinite canvas next based on the first unconfirmed gate. If all eight gates are confirmed, choose ready_seal.",
      choices: criteriaToChoices({
        view_pair: "Front or back reference view is missing or views_scope.views_confirmed is false.",
        color_sampling: "Views are confirmed, and color_sampling.confirmed is false.",
        fabric_drape: "fabric_splicing.confirmed is false.",
        landmark_pins: "neckline_strap.confirmed is false.",
        sleeve_armhole: "sleeve_shoulder.confirmed is false.",
        silhouette_stage: "torso_hem.confirmed is false.",
        closure_studio: "closure_hardware.confirmed is false.",
        dxf_frame: "pattern_avatar.confirmed is false.",
        ready_seal: "All eight gates are confirmed and ready to issue the Pattern-Ready Atelier Seal.",
      }),
    },
  ];
}

export const OPTION_HINT_THRESHOLDS = {
  abstainBelow: 0.45,
  primaryMin: 0.6,
  splitSecondMin: 0.25,
  splitUpperCap: 0.7,
  splitMarginMax: 0.2,
  splitWeakSecondMin: 0.2,
};

const BACK_DEPENDENT_HINT_FIELDS = new Set([
  "closure",
  "closureLocation",
  "hardwareFinish",
  "topology_dart",
  "topology_splicing",
]);

const TOPOLOGY_CHOICE_DESCRIPTIONS = {
  separate_collar: "Collar made from a separately cut piece with a join seam.",
  integrated_collar: "Stand collar continuous with a body piece.",
  bound_collar: "Neckline finished by a narrow binding instead of a collar piece.",
  set_in: "Separate sleeve sewn into a conventional armhole seam.",
  raglan: "Sleeve seam runs diagonally toward the neckline.",
  kimono: "Sleeve cut in one piece with the bodice.",
  sleeveless_cutout: "Sleeveless armhole or exposed shoulder cutout.",
  no_dart: "No body darts or shaping divisions visible.",
  bust_waist_dart: "Visible bust or waist darts that end inside the panel.",
  underbust_seam: "Horizontal underbust division across the bodice.",
  princess_seam: "Long curved seams travelling vertically over the bust.",
  single_fabric: "The construction uses one fabric across all panels.",
  spliced_panels: "Separate panels visibly use different materials.",
  single_fold: "Single turned fabric edge.",
  binding: "Separate narrow binding enclosing the edge.",
  facing_rib: "Facing or a rib band finishes the edge.",
};

const VOLUME_CHOICE_DESCRIPTIONS = {
  fitted: "Close-fitted or straight column silhouette (~1.00x fullness, minimal flare or gathers).",
  soft_a: "Gentle soft A-line or subtle ease flare (~1.30x fullness, light drape waves).",
  balloon: "Voluminous gathered, puff, lantern, or sculpted mid-fullness (~1.80x fullness, distinct soft folds).",
  full_flare: "Generous full flare, heavy pleats, or sweeping cascading volume (~2.20x-3.00x fullness, deep rhythmic folds).",
};

const FRONT_VISIBLE_CLOSURE_VALUES = new Set([
  "front_half_zip",
  "front_full_zip",
  "button_placket",
  "center_front",
]);

export function buildOptionHintQuestionBatches() {
  const batchA = [
    {
      name: "scopeTarget",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and identify the primary target garment scope to draft.",
      choices: criteriaToChoices({
        top_only: "A top, blouse, tee, corset top, or sweater worn alone or paired with separate bottoms.",
        dress_only: "A one-piece dress, mini/midi/maxi gown, or bodysuit dress.",
        full_set: "A coordinated matching two-piece set (matching top and bottom in the same fabric).",
        bottom_only: "Pants, trousers, shorts, or skirt as the sole focus garment.",
      }),
    },
    {
      name: "silhouette",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and classify the garment's overall torso fit and silhouette.",
      choices: criteriaToChoices({
        bodycon: "Skin-tight, sculpted, bodycon, or tightly fitted close to the body.",
        skimming: "Semi-fitted, softly tailored, gently skimming the torso without heavy cling.",
        draped: "Fluid, relaxed, draped, gathered, or flowing soft volume.",
        architectural: "Crisp, rigid, boned, tailored, or structured A-line / sculptural volume.",
      }),
    },
    {
      name: "garmentLength",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and classify the garment's vertical length.",
      choices: criteriaToChoices({
        crop: "Cropped above the natural waist or showing midriff.",
        waist: "Ends right at the natural waistline.",
        hip: "Standard top length ending around upper-to-mid hip.",
        tunic: "Long top extending past the hips or covering seat.",
        mini: "Short dress or skirt ending well above the knee.",
        midi: "Dress or skirt ending below the knee to mid-calf.",
        maxi: "Full-length dress or skirt reaching the ankle or floor.",
        high_slit: "Midi or maxi dress/skirt featuring a prominent high leg slit.",
      }),
    },
    {
      name: "fabric",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and identify the primary base fabric class.",
      choices: criteriaToChoices({
        satin: "Glossy or liquid satin, silk charmeuse, or smooth luminous woven drape.",
        jersey: "Smooth stretch knit jersey, modal, or slinky elastic knit.",
        rib_knit: "Visible vertical ribbed knit texture with elastic recovery.",
        twill: "Crisp woven twill, suiting, or structured mid-weight woven cotton blend.",
        poplin: "Crisp lightweight plain-weave cotton shirt poplin.",
        denim: "Heavy twill denim with indigo or washed jeans texture.",
        lace_mesh: "Sheer mesh, tulle, powernet, or patterned floral lace fabric.",
        chiffon: "Airy translucent lightweight chiffon, georgette, or sheer woven drape.",
        heavy_knit: "Chunky sweater knit, thick brushed knit, or plush heavy gauge knitwear.",
        french_terry: "Thick sweatshirt fleece or looped-back French terry knit.",
      }),
    },
    {
      name: "lining",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and judge the garment's lining / opacity construction.",
      choices: criteriaToChoices({
        full_lined: "Completely opaque lined construction throughout the entire garment.",
        half_lined: "Opaque lined bodice/core combined with sheer unlined sleeves, yoke, or lower hem.",
        unlined_sheer: "Single-layer unlined construction or visibly translucent/sheer body.",
      }),
    },
    {
      name: "neckline",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and classify the primary neckline shape.",
      choices: criteriaToChoices({
        crew: "Classic round crew neck or shallow scoop.",
        v_neck: "Angled V-shaped front neckline.",
        boat: "Wide horizontal boat/bateau neckline across the collarbone.",
        square: "Structured straight-across square neckline with corner angles.",
        sweetheart: "Curved heart-shaped bustier sweetheart neckline.",
        stand_collar: "High mock neck, turtleneck, or upright stand collar.",
        polo_collar: "Folded shirt collar, lapel, or polo collar.",
        halter: "Straps wrapping around the back of the neck (halter).",
        criss_cross: "Overlapping cross-front wrap bands or criss-cross neckline.",
        cowl_off: "Soft draped cowl folds or wide off-shoulder/cold-shoulder drape.",
      }),
    },
    {
      name: "edgeFinish",
      type: "choice",
      instructions:
        "Inspect the neckline and key edges in the photo(s) and identify the dominant edge/trim finish.",
      choices: criteriaToChoices({
        clean_faced: "Clean turned edge or internal facing with minimal visible trim.",
        rib_binding: "Ribbed knit collar band or visible bound neckband.",
        lace_trim: "Scalloped lace trim or embroidered lace edging.",
        lettuce_ruffle: "Wavy lettuce-edge merrow or delicate ruffled trim.",
        ruched: "Gathered ruching, pleated band, or twisted knot detail along the edge.",
        boned_seam: "Visible structural seam channels, corset boning, or topstitched casings.",
        piping_bound: "Contrast or self-fabric piping cord / bias tape binding.",
        raw_fringe: "Intentional raw distressed edge or fringed hem.",
      }),
    },
    {
      name: "sleeveStyle",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and classify the sleeve length.",
      choices: criteriaToChoices({
        sleeveless: "No sleeves (tank, strap, halter, or strapless).",
        cap_sleeve: "Tiny cap sleeve barely covering the shoulder cap.",
        short_cap: "Standard short sleeve ending above the elbow.",
        three_quarter: "Mid-forearm 3/4 sleeve ending below the elbow.",
        wrist_long: "Full-length long sleeve reaching the wrist.",
      }),
    },
    {
      name: "sleeveCut",
      type: "choice",
      instructions:
        "Inspect the shoulder seam and sleeve volume in the photo(s) and classify the sleeve cut.",
      choices: criteriaToChoices({
        set_in: "Standard fitted set-in armhole right at the shoulder point.",
        drop_shoulder: "Relaxed shoulder seam sitting noticeably below the natural shoulder.",
        raglan: "Diagonal sleeve seam running from underarm up to the neckline.",
        bishop_puff: "Voluminous bishop, lantern, or puff sleeve gathered into a narrower cuff.",
        bell_flare: "Flared bell or trumpet sleeve widening toward the wrist opening.",
        dolman: "Wide batwing or dolman sleeve cut continuously with the bodice.",
      }),
    },
    {
      name: "cuffFinish",
      type: "choice",
      instructions:
        "Inspect the sleeve ends in the photo(s) and identify the cuff construction.",
      choices: criteriaToChoices({
        straight_hem: "Clean straight hemmed sleeve opening with no band or gather.",
        rib_cuff: "Fitted ribbed knit cuff band.",
        elastic_gather: "Elasticized gathered wrist or ruffled elastic cuff.",
        button_cuff: "Tailored band cuff or shirt cuff (with or without visible button).",
        slit_thumbhole: "Split cuff opening, vent slit, or thumbhole cuff.",
      }),
    },
    {
      name: "surfaceFinish",
      type: "choice",
      instructions:
        "Inspect the garment surface reflection in the photo(s) and classify its sheen/finish.",
      choices: criteriaToChoices({
        matte: "Flat matte fabric surface with negligible specular sheen.",
        soft_sheen: "Subtle silk-like or fine-knit soft luster.",
        glossy_satin: "High-gloss liquid satin or metallic reflective luster.",
        washed_vintage: "Washed, faded, acid-wash, or garment-dyed matte patina.",
      }),
    },
  ];

  const batchB = [
    {
      name: "strapStyle",
      type: "choice",
      instructions:
        "Inspect the shoulder support in the photo(s) and classify the strap or off-shoulder anchor.",
      choices: criteriaToChoices({
        spaghetti: "Thin spaghetti straps or standard shoulder straps.",
        halter_tie: "Straps converging behind the neck or tied halter neck.",
        off_shoulder: "Off-shoulder or cold-shoulder open shoulder cutout line.",
        strapless_grip: "Completely strapless bandeau or sweetheart top with no straps.",
      }),
    },
    {
      name: "corsetBoning",
      type: "choice",
      instructions:
        "Inspect the torso front in the photo(s) for structured corset boning or cup darts.",
      choices: criteriaToChoices({
        none: "Natural unboned torso without visible corset channels or structured cups.",
        front_twin: "Two vertical front boning channels or princess-line stays.",
        full_boned: "Multiple structured corset boning channels around the bodice.",
        cup_darts: "Underwire or sculpted bust cup seams and curved darts.",
      }),
    },
    {
      name: "ruchingStyle",
      type: "choice",
      instructions:
        "Inspect the garment surface in the photo(s) for ruching, gathers, or pleats.",
      choices: criteriaToChoices({
        smooth: "Predominantly smooth flat panels with no intentional ruching or pleats.",
        side_gather: "Diagonal or horizontal ruching gathered along side seams or wrap folds.",
        center_drawstring: "Center-front ruched channel or adjustable drawstring gather.",
        elastic_shirred: "Smocked or multi-row elastic shirring.",
        box_pleat: "Wide crisp box pleats or inverted pleats.",
        accordion_pleat: "Fine continuous knife or accordion pleats.",
      }),
    },
    {
      name: "ruchingZone",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) and identify where folds, gathers, or pleats concentrate.",
      choices: criteriaToChoices({
        center_bust: "Centered across the bust, wrap chest, or front neckline.",
        side_waist: "Concentrated along the side waist, hip, or torso sides.",
        shoulder_cap: "Concentrated at the shoulder cap, sleeve head, or upper cuff.",
        all_over: "Distributed evenly across the full garment body or skirt.",
      }),
    },
    {
      name: "hemOcclusion",
      type: "choice",
      instructions:
        "Inspect the bottom hem in the reference photo(s) for shape and waistband occlusion.",
      choices: criteriaToChoices({
        visible_level: "Bottom hem is fully visible and runs straight/level across.",
        visible_curved: "Bottom hem is visible with a curved, rounded, or contoured hemline.",
        tucked_estimate: "Bottom hem is tucked into or hidden by trousers, skirt, or a waistband.",
        split_asymmetric: "Bottom hem is visibly asymmetric, high-low, or features a side/front split.",
      }),
    },
    {
      name: "hemFinish",
      type: "choice",
      instructions:
        "Inspect the bottom hem edge (if visible) and identify its finishing technique.",
      choices: criteriaToChoices({
        twin_needle: "Standard coverstitch / twin-needle flat hem.",
        rib_band: "Ribbed knit waistband or wide elastic bottom band.",
        drawcord_hem: "Cased hem with drawstring cord or toggle.",
        blind_rolled: "Delicate narrow rolled hem or invisible blind hem.",
      }),
    },
    {
      name: "surfaceSplicing",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) for multi-fabric zoning, sheer splicing, or prints.",
      choices: criteriaToChoices({
        solid_uniform: "Single uniform solid-color fabric across the whole garment.",
        sheer_sleeves_opaque_body: "Sheer mesh/chiffon sleeves or upper yoke spliced with an opaque bodice.",
        lace_yoke_trim: "Lace overlay panels, lace yoke, or lace trim spliced onto solid fabric.",
        contrast_collar_cuff: "Color-blocked contrast collar, cuffs, or panels.",
        chest_placed_graphic: "Single localized graphic, logo, or motif placed on the chest.",
        allover_placed_print: "Repeating all-over floral, animal, stripe, or patterned print.",
      }),
    },
    {
      name: "closure",
      type: "choice",
      instructions:
        "Inspect the reference photo(s) ONLY for visibly evidenced garment entry/closure. If the back is missing and no front zipper/buttons are visible, keep probabilities honest and uncertain.",
      choices: criteriaToChoices({
        pull_on: "No zipper or buttons; elastic pull-on stretch entry.",
        invisible_zip: "Center-back invisible zipper.",
        side_zip: "Side-seam concealed zipper.",
        front_half_zip: "Visible center-front half-zipper at the neckline/chest.",
        front_full_zip: "Visible full-length center-front zipper.",
        button_placket: "Visible front button placket or hook-and-eye row.",
        lace_up: "Corset lace-up back or eyelet ribbon lacing.",
        open_tie: "Open back or front self-tie bow straps.",
      }),
    },
    {
      name: "closureLocation",
      type: "choice",
      instructions:
        "Identify where the garment closure sits based strictly on visible evidence in the photo(s).",
      choices: criteriaToChoices({
        none: "No opening hardware (pull-on stretch garment).",
        center_front: "Opening clearly visible down the center front.",
        center_back: "Opening located along the center back.",
        left_side: "Concealed opening located along the left side seam.",
      }),
    },
    {
      name: "hardwareFinish",
      type: "choice",
      instructions:
        "Identify the visible zipper, button, eyelet, or buckle hardware finish in the photo(s).",
      choices: criteriaToChoices({
        none: "No visible metallic or plastic closure hardware.",
        dyed_to_match: "Color-matched invisible zipper pull or dyed-to-match buttons.",
        silver_metal: "Polished silver or chrome metal hardware.",
        matte_black: "Matte black or gunmetal dark hardware.",
        antique_brass: "Gold, bronze, or antique brass hardware.",
      }),
    },
  ];

  return [batchA, batchB];
}

export function classifyOptionHintAnswer(
  answer,
  { backMissing = false, backDependent = false } = {},
) {
  if (!answer || typeof answer !== "object") return null;

  let entries = [];
  if (Array.isArray(answer.probabilities)) {
    entries = answer.probabilities.map((item) => ({
      value: String(item?.value ?? item?.choice ?? item?.label ?? ""),
      probability: Number(item?.probability ?? item?.confidence ?? item?.score ?? 0),
    }));
  } else if (answer.probabilities && typeof answer.probabilities === "object") {
    entries = Object.entries(answer.probabilities).map(([value, prob]) => ({
      value: String(value),
      probability: Number(prob),
    }));
  }

  if (entries.length === 0 && answer.choice) {
    entries = [
      {
        value: String(answer.choice),
        probability: Number(answer.confidence ?? answer.probability ?? 0),
      },
    ];
  }

  const sorted = entries
    .filter(
      (entry) =>
        entry.value.length > 0 &&
        Number.isFinite(entry.probability) &&
        entry.probability >= 0,
    )
    .sort((a, b) => b.probability - a.probability)
    .map((entry) => ({
      value: entry.value,
      probability: Number(entry.probability.toFixed(4)),
    }));

  if (sorted.length === 0 || sorted[0].probability === 0) return null;

  const p1 = sorted[0].probability;
  const p2 = sorted[1]?.probability ?? 0;
  const margin = p1 - p2;
  const distribution = sorted.slice(0, 4);

  if (
    backMissing &&
    backDependent &&
    !FRONT_VISIBLE_CLOSURE_VALUES.has(sorted[0].value)
  ) {
    return {
      status: "abstain",
      top: [],
      distribution,
      maxProbability: p1,
      reasonCode: "missing_back",
    };
  }

  if (p1 < OPTION_HINT_THRESHOLDS.abstainBelow) {
    return {
      status: "abstain",
      top: [],
      distribution,
      maxProbability: p1,
      reasonCode: "low_confidence",
    };
  }

  const isSplit =
    sorted.length >= 2 &&
    ((p2 >= OPTION_HINT_THRESHOLDS.splitSecondMin &&
      (p1 < OPTION_HINT_THRESHOLDS.splitUpperCap ||
        margin < OPTION_HINT_THRESHOLDS.splitMarginMax)) ||
      (p1 < OPTION_HINT_THRESHOLDS.primaryMin &&
        p2 >= OPTION_HINT_THRESHOLDS.splitWeakSecondMin));

  if (isSplit) {
    return {
      status: "split",
      top: [sorted[0], sorted[1]],
      distribution,
      maxProbability: p1,
    };
  }

  return {
    status: "primary",
    top: [sorted[0]],
    distribution,
    maxProbability: p1,
  };
}

export function parseOptionHintsFromAnswers(
  answersMap,
  { hasBackPhoto = false } = {},
) {
  const hints = {};
  if (!answersMap || typeof answersMap !== "object") return hints;
  for (const [field, answer] of Object.entries(answersMap)) {
    const classified = classifyOptionHintAnswer(answer, {
      backMissing: !hasBackPhoto,
      backDependent: BACK_DEPENDENT_HINT_FIELDS.has(field),
    });
    if (classified) {
      hints[field] = classified;
    }
  }
  return hints;
}

export async function evaluateOptionHintsWithLuna({
  frontResolved,
  backResolved,
  apiKey,
  topology,
  garment,
}) {
  const imageDataUrls = [];
  if (frontResolved) imageDataUrls.push(frontResolved);
  if (backResolved) imageDataUrls.push(backResolved);
  if (!apiKey || imageDataUrls.length === 0) {
    const localVolume = garment ? predictLocalVolumeHint(garment) : null;
    return {
      optionHints: localVolume ? { feel_volume: localVolume } : {},
      costUsd: 0,
      latencyMs: 0,
    };
  }

  const hasBackPhoto = Boolean(backResolved);
  const promptText = [
    "You are Atelier Gate's visual garment attribute observer providing non-binding probability hints for designers.",
    `Attached reference photos: ${frontResolved ? "front view" : "no front view"}${hasBackPhoto ? " + back view" : " (BACK VIEW MISSING — do NOT assume hidden back-only closures or back details with high certainty)"}.`,
    "Inspect ONLY the attached garment photo(s) carefully and score each multiple-choice attribute truthfully. Reflect genuine visual uncertainty whenever fabric, hem, or back details are occluded or ambiguous.",
  ].join("\n\n");

  const [batchA, batchB] = buildOptionHintQuestionBatches();
  const calls = [
    callLunaDecisions({ promptText, imageDataUrls, questions: batchA, apiKey }),
    callLunaDecisions({ promptText, imageDataUrls, questions: batchB, apiKey }),
  ];
  const fastConfirmed = {};
  const fastQuestions = [];
  if (topology) {
    for (const [field, choices] of Object.entries(TOPOLOGY_OPTIONS)) {
      if (choices.includes(topology[field])) {
        fastConfirmed[field] = topology[field];
        continue;
      }
      fastQuestions.push({
        name: "topology_" + field,
        type: "choice",
        instructions: "Identify " + field + " from visible garment construction. Keep probabilities low when seams or views are obscured.",
        choices: criteriaToChoices(Object.fromEntries(choices.map((value) => [value, TOPOLOGY_CHOICE_DESCRIPTIONS[value]]))),
      });
    }
  }
  fastQuestions.push({
    name: "feel_volume",
    type: "choice",
    instructions:
      "Inspect visible garment fullness, gathers, pleats, and hem or sleeve expansion in the reference photo(s). Classify fullness ratio from fitted (1.0x) to full_flare (2.2x-3.0x). Keep probabilities low when silhouette or volume is occluded.",
    choices: criteriaToChoices(VOLUME_CHOICE_DESCRIPTIONS),
  });
  calls.push(callLunaDecisions({
    promptText:
      Object.keys(fastConfirmed).length > 0
        ? promptText + "\nUse these explicit selections as context only: " + JSON.stringify(fastConfirmed)
        : promptText,
    imageDataUrls,
    questions: fastQuestions,
    apiKey,
    timeoutMs: 950,
  }));
  const settled = await Promise.allSettled(calls);

  const mergedAnswers = {};
  let costUsd = 0;
  let latencyMs = 0;
  for (const res of settled) {
    if (res.status === "fulfilled" && res.value) {
      Object.assign(mergedAnswers, res.value.answers || {});
      costUsd += Number(res.value.costUsd || 0);
      latencyMs = Math.max(latencyMs, Number(res.value.latencyMs || 0));
    }
  }

  const parsedHints = parseOptionHintsFromAnswers(mergedAnswers, { hasBackPhoto });
  if (!parsedHints.feel_volume && garment) {
    const localVolume = predictLocalVolumeHint({
      ...garment,
      frontImage: frontResolved ? (garment.frontImage || "present") : "",
      backImage: backResolved ? (garment.backImage || "present") : null,
    });
    if (localVolume) parsedHints.feel_volume = localVolume;
  }

  return {
    optionHints: parsedHints,
    costUsd,
    latencyMs,
  };
}

export async function callLunaDecisions({
  promptText,
  imageDataUrls = [],
  questions,
  apiKey,
  timeoutMs = 35_000,
}) {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const content = [{ type: "input_text", text: promptText }];
    for (const url of imageDataUrls) {
      if (typeof url === "string" && url.startsWith("data:image/")) {
        content.push({ type: "input_image", image_url: url });
      }
    }

    const response = await fetch(LUNA_DECISIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: LUNA_MODEL,
        input: [{ role: "user", content }],
        questions,
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
    if (!response.ok) {
      throw new Error(
        `Luna Decisions (${LUNA_MODEL}) HTTP ${response.status}: ${payload?.error?.message || payload?.message || text.slice(0, 240)}`,
      );
    }

    const answersMap = {};
    if (Array.isArray(payload.answers)) {
      for (const a of payload.answers) {
        if (a && a.name) answersMap[a.name] = a;
      }
    }
    const gwMeta = payload?.provider_metadata?.gateway || {};
    return {
      latencyMs: Date.now() - startedAt,
      model: payload.model || LUNA_MODEL,
      answers: answersMap,
      usage: payload.usage || null,
      costUsd: Number(gwMeta.cost || 0),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function evaluateDeterministicFallback(garment, { front, back }, visionCount, locale = "zh-CN") {
  const spec = garment.garmentSpec;
  const fabricConfirmed = spec ? hasReadyV2Fabric(spec) : garment.fabric && garment.fabricConfirmed;
  const patternConfirmed = spec ? hasLockedV2Measurements(spec) : garment.sizeBase && garment.patternConfirmed;
  const gates = applyV2GateRequirements({
    views: front && back && garment.viewsConfirmed === true ? 0.99 : front || back ? 0.35 : 0.02,
    color:
      Boolean(garment.baseColorHex) && Boolean(garment.colorConfirmed)
        ? 0.99
        : 0.12,
    fabric: fabricConfirmed ? 0.99 : 0.12,
    trim:
      Boolean(garment.neckline) &&
      Boolean(garment.edgeFinish) &&
      Boolean(garment.trimConfirmed)
        ? 0.99
        : 0.15,
    sleeve:
      Boolean(garment.sleeveStyle) &&
      garment.armholeEase != null &&
      Boolean(garment.sleeveConfirmed)
        ? 0.99
        : 0.15,
    silhouette:
      Boolean(garment.silhouette) && Boolean(garment.silhouetteConfirmed)
        ? 0.99
        : 0.15,
    closure:
      Boolean(garment.closure) && Boolean(garment.closureConfirmed)
        ? 0.99
        : 0.12,
    pattern: patternConfirmed ? 0.99 : 0.12,
  }, garment);
  const routing = evaluateGateRoutingTransition(null, { hasInput: visionCount > 0, gates });
  const passed = routing.passedGateCount;
  const fallbackOptionHints = {};
  if (front || back) {
    const localVolume = predictLocalVolumeHint({
      ...garment,
      frontImage: front ? (garment.frontImage || "present") : "",
      backImage: back ? (garment.backImage || "present") : null,
    });
    if (localVolume) fallbackOptionHints.feel_volume = localVolume;
  }
  return {
    provider: "luna-decisions",
    model: "atelier-deterministic-fallback",
    label: "Atelier Gate Rules",
    endpoint: "local/fallback",
    visionAttachedCount: visionCount,
    costUsd: 0,
    visualSignals: {
      hemOccluded: garment.hemOcclusion === "tucked_estimate" ? 0.88 : 0.12,
      sheerSplicing:
        garment.surfaceSplicing && garment.surfaceSplicing !== "solid_uniform"
          ? 0.9
          : 0.12,
    },
    latencyMs: 8,
    usage: null,
    gates,
    overallReady: passed === 8 ? 0.99 : Number((passed / 8) * 0.65),
    clarityScore: Math.round((passed / 8) * 4),
    nextElement: routing.nextElement,
    gateRoutingPhase: routing.phase,
    nextElementConfidence: 0.94,
    nextElementProbs: {},
    routedPreset: null,
    routedConfidence: 0,
    uncertainSplit: false,
    topCandidates: [],
    intentPatch: {},
    intentMeta: null,
    optionHints: fallbackOptionHints,
    optionHintsLatencyMs: 1,
    clarification: buildGarmentClarification(garment, {
      gates,
      hasFront: Boolean(front),
      hasBack: Boolean(back),
      locale,
    }),
    timestamp: Date.now(),
  };
}

export function decodeJwtPayload(accessToken) {
  try {
    const parts = String(accessToken || "").split(".");
    if (parts.length !== 3) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function decodeJwtAccountId(accessToken) {
  const payload = decodeJwtPayload(accessToken);
  return payload?.["https://api.openai.com/auth"]?.chatgpt_account_id || null;
}

export function decodeJwtExpiresMs(accessToken) {
  const payload = decodeJwtPayload(accessToken);
  if (typeof payload?.exp === "number" && Number.isFinite(payload.exp)) {
    return payload.exp * 1000;
  }
  return 0;
}

function normalizeCodexCredential(cred) {
  if (!cred || typeof cred.access !== "string" || cred.access.length === 0) {
    return null;
  }
  const jwtExp = decodeJwtExpiresMs(cred.access);
  const rawExp =
    typeof cred.expires === "number" && Number.isFinite(cred.expires)
      ? cred.expires
      : 0;
  const expires = rawExp > 0 ? rawExp : jwtExp;
  return {
    type: cred.type || "oauth",
    access: cred.access,
    refresh: typeof cred.refresh === "string" ? cred.refresh : "",
    expires,
    accountId: cred.accountId || decodeJwtAccountId(cred.access) || "",
  };
}

function pickBestCredential(candidates, rejectedAccess = null) {
  const validCandidates = candidates
    .map((c) => normalizeCodexCredential(c))
    .filter(Boolean);
  if (validCandidates.length === 0) return null;

  const nonRejected = rejectedAccess
    ? validCandidates.filter((c) => c.access !== rejectedAccess)
    : validCandidates;
  const pool = nonRejected.length > 0 ? nonRejected : validCandidates;
  pool.sort((a, b) => (b.expires || 0) - (a.expires || 0));
  return pool[0];
}

function readEnvCodexOAuth() {
  const rawJson = (process.env.PI_CODEX_OAUTH_JSON || "").trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      const cred = parsed?.["openai-codex"] || parsed;
      const normalized = normalizeCodexCredential(cred);
      if (normalized) return normalized;
    } catch {
      // ignore malformed JSON env var
    }
  }

  const access = (process.env.PI_CODEX_ACCESS_TOKEN || "").trim();
  if (access) {
    const expiresRaw = Number(process.env.PI_CODEX_EXPIRES || 0);
    return normalizeCodexCredential({
      type: "oauth",
      access,
      refresh: (process.env.PI_CODEX_REFRESH_TOKEN || "").trim(),
      expires: Number.isFinite(expiresRaw) ? expiresRaw : 0,
      accountId: (process.env.PI_CODEX_ACCOUNT_ID || "").trim(),
    });
  }

  return null;
}

let oauthMachineState = createInitialOAuthState();
let oauthResolutionFlight = null;

export function getOAuthMachinePhase() {
  return isIsolatedRuntime() ? "unconfigured" : oauthMachineState.phase;
}

export function getOAuthHealthMeta() {
  const cred = isIsolatedRuntime() ? null : oauthMachineState.credential || cachedCodexAuth;
  const expires =
    cred && typeof cred.expires === "number" && cred.expires > 0
      ? cred.expires
      : null;
  return {
    phase: getOAuthMachinePhase(),
    persistenceMode: isOAuthStoreConfigured() ? "postgres" : "tmp-only",
    tokenExpiresAt: expires ? new Date(expires).toISOString() : null,
    tokenExpired: expires ? Date.now() >= expires : false,
    lastRefreshError: cred ? oauthMachineState.lastRefreshError || null : null,
  };
}

function sanitizeOAuthError(status, rawText) {
  let code = "";
  try {
    const parsed = JSON.parse(rawText);
    const errField = parsed?.error;
    if (typeof errField === "string") code = errField;
    else if (errField && typeof errField.code === "string") code = errField.code;
    else if (errField && typeof errField.type === "string") code = errField.type;
  } catch {
    // non-JSON error body
  }
  const safeCode = code.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 48);
  return safeCode ? `HTTP ${status} (${safeCode})` : `HTTP ${status}`;
}

export function resolvePiCodexOAuth(options = {}) {
  if (isIsolatedRuntime()) return Promise.resolve(null);
  if (oauthResolutionFlight) {
    const flight = oauthResolutionFlight;
    return flight.promise.then((credential) => {
      if (options.forceRefresh && !flight.forceRefresh &&
          (!options.rejectedAccess || credential?.access === options.rejectedAccess)) {
        return resolvePiCodexOAuth(options);
      }
      return credential;
    });
  }
  const promise = loadOrRefreshOAuth(options).finally(() => { oauthResolutionFlight = null; });
  oauthResolutionFlight = { promise, forceRefresh: options.forceRefresh === true };
  return promise;
}

async function loadOrRefreshOAuth({ forceRefresh = false, rejectedAccess = null }) {
  let diskCred = null;
  if (!cachedCodexAuth || forceRefresh) {
    try {
      const disk = JSON.parse(await readFile(TMP_CODEX_AUTH_CACHE, "utf8"));
      diskCred = normalizeCodexCredential(disk);
    } catch {
      // ignore missing cache
    }
  }

  const envCred = readEnvCodexOAuth();
  const localBest = pickBestCredential(
    [cachedCodexAuth, diskCred, envCred],
    rejectedAccess,
  );

  // On cold start, forceRefresh, or expiring local credential, consult durable Postgres store.
  let dbCred = null;
  const needsDbRead =
    isOAuthStoreConfigured() &&
    (!cachedCodexAuth ||
      forceRefresh ||
      classifyCredentialFreshness(localBest, Date.now()) !== "valid");
  if (needsDbRead) {
    dbCred = normalizeCodexCredential(
      await readPersistedOAuthCredential("openai-codex"),
    );
  }

  const cred = pickBestCredential(
    [cachedCodexAuth, diskCred, envCred, dbCred],
    rejectedAccess,
  );

  // If a newer credential was deployed via env var, seed durable Postgres store so all instances converge.
  if (
    envCred &&
    needsDbRead &&
    (!dbCred || envCred.expires > (dbCred.expires || 0))
  ) {
    await writePersistedOAuthCredential(envCred, "openai-codex").catch(
      () => {},
    );
  }

  const freshness = classifyCredentialFreshness(cred, Date.now());
  if (freshness === "unconfigured") {
    oauthMachineState = oauthTransition(oauthMachineState, {
      type: "LOAD_MISSING",
    });
    return null;
  }

  const normalized = cred;
  cachedCodexAuth = normalized;

  const usableWithoutRefresh =
    freshness === "valid" &&
    (!forceRefresh || (rejectedAccess && normalized.access !== rejectedAccess));

  if (usableWithoutRefresh) {
    oauthMachineState = oauthTransition(oauthMachineState, {
      type: "LOAD_VALID",
      credential: normalized,
    });
    return oauthMachineState.credential;
  }

  oauthMachineState = oauthTransition(oauthMachineState, {
    type: "LOAD_EXPIRING",
    credential: normalized,
  });
  oauthMachineState = oauthTransition(oauthMachineState, {
    type: "START_REFRESH",
  });

  if (oauthMachineState.phase !== "refreshing") {
    return normalized.access === rejectedAccess || normalized.expires <= Date.now() ? null : normalized;
  }

  try {
    const refreshed = await withOAuthRefreshLock("openai-codex", async ({ readLatest, saveLatest }) => {
      const latestDb = normalizeCodexCredential(await readLatest());
      if (
        classifyCredentialFreshness(latestDb, Date.now()) === "valid" &&
        (!forceRefresh || (rejectedAccess && latestDb.access !== rejectedAccess))
      ) return latestDb;

      const source = latestDb?.refresh && latestDb.expires >= normalized.expires ? latestDb : normalized;
      const tokenRes = await fetch(CODEX_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: CODEX_OAUTH_CLIENT_ID,
          refresh_token: source.refresh,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const text = await tokenRes.text();
      if (!tokenRes.ok) throw new Error(sanitizeOAuthError(tokenRes.status, text));
      const json = JSON.parse(text);
      if (typeof json?.access_token !== "string" || !json.access_token ||
          !Number.isFinite(json.expires_in) || json.expires_in <= 0) {
        throw new Error("Invalid OAuth refresh response");
      }
      const next = {
        type: "oauth",
        access: json.access_token,
        refresh: json.refresh_token || source.refresh,
        expires: Date.now() + json.expires_in * 1000,
        accountId: decodeJwtAccountId(json.access_token) || source.accountId || "",
      };
      await saveLatest(next, { force: true });
      return next;
    });
    cachedCodexAuth = refreshed;
    await writeFile(TMP_CODEX_AUTH_CACHE, JSON.stringify(refreshed), { mode: 0o600 }).catch(() => {});
    oauthMachineState = oauthTransition(oauthMachineState, { type: "REFRESH_SUCCEED", credential: refreshed });
  } catch {
    oauthMachineState = oauthTransition(oauthMachineState, { type: "REFRESH_FAIL", error: "OAuth refresh unavailable" });
  }
  const credential = oauthMachineState.credential;
  return credential?.access === rejectedAccess || credential?.expires <= Date.now() ? null : credential;
}

export function normalizeServerLocale(input, fallback = "zh-CN") {
  if (!input || typeof input !== "string") return fallback;
  const parts = input
    .split(",")
    .map((part) => part.split(";")[0]?.trim().toLowerCase().replace(/_/g, "-"))
    .filter(Boolean);
  for (const tag of parts) {
    if (tag === "zh" || tag.startsWith("zh-")) return "zh-CN";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return fallback;
}

export function resolveRequestLocale(req, body, fallback = "zh-CN") {
  if (typeof body?.locale === "string" && body.locale.trim()) {
    return normalizeServerLocale(body.locale, fallback);
  }
  const acceptLang =
    req?.headers?.["accept-language"] || req?.headers?.["Accept-Language"];
  if (typeof acceptLang === "string" && acceptLang.trim()) {
    return normalizeServerLocale(acceptLang, fallback);
  }
  return fallback;
}

export const APPROVAL_PRESETS = {
  // A: Different angles, missing views & de-occlusion (US-01..US-04 + VA-01)
  missing_back: {
    group: "missing_view",
    specRole: "different_angle",
    storyCode: "US-01",
    label: "补齐同款背面图",
    labelEn: "Generate Matching Back View",
    framing:
      "Clean studio BACK-VIEW photograph of the exact same garment shown in the reference front photo. Keep identical garment category, color, fabric texture, silhouette, hem length, sleeve cut, and hem finish while clearly revealing the back neckline depth, shoulder anchoring, and back closure construction.",
  },
  unoccluded_front: {
    group: "missing_view",
    specRole: "different_angle",
    storyCode: "US-02",
    label: "无遮挡标准正视图",
    labelEn: "Unoccluded Standard Front View",
    framing:
      "Clean front-facing studio approval photograph with hair neatly tied up behind the head and arms relaxed slightly away from the torso so the entire neckline curve, shoulder straps, armholes, waist shaping, and side seams are 100% unobstructed.",
  },
  front_straighten: {
    group: "missing_view",
    specRole: "different_angle",
    storyCode: "US-03",
    label: "斜拍转正面平视定版",
    labelEn: "Straighten Angled Front Pose",
    framing:
      "Straight-on, eye-level front symmetrical studio photograph transforming the angled reference pose into a neutral balanced front stance so left-right symmetry, hem balance, and garment proportions are unmistakably clear.",
  },
  sketch_to_real: {
    group: "missing_view",
    specRole: "different_angle",
    storyCode: "US-04",
    label: "线稿渲染真实面料图",
    labelEn: "Render Sketch into Real Fabric",
    framing:
      "Photorealistic couture studio photograph translating the garment silhouette and construction seams into real tactile fabric on a neutral fashion model with natural gravity drape and realistic seam shading.",
  },
  untucked_hem_angle: {
    group: "missing_view",
    specRole: "different_angle",
    storyCode: "VA-01",
    label: "去遮挡 3/4 侧前下摆视角",
    labelEn: "Untucked 3/4 Hem Angle",
    framing:
      "Clean three-quarter (3/4) front-side standing studio photograph from chin to mid-thigh, removing all trousers or skirts that hide the hem so the top is worn completely untucked over minimal neutral fitted studio leggings, making the exact hem length, side seam profile, and waist ease 100% unobstructed.",
  },

  // B: Local edit & different-angle composite preview (US-05..US-08)
  fabric_silhouette: {
    group: "composite_edit",
    specRole: "different_angle",
    storyCode: "US-05",
    label: "换料与廓形总览",
    labelEn: "Fabric & Silhouette Overview",
    framing:
      "Full-length front studio approval photograph combining the updated fabric handfeel, specular sheen, drape gravity, lining opacity, and overall silhouette fit while preserving the garment's core identity.",
  },
  sleeve_proportion: {
    group: "composite_edit",
    specRole: "different_angle",
    storyCode: "US-06",
    label: "袖长与袖口比例",
    labelEn: "Sleeve Length & Cuff Proportion",
    framing:
      "Three-quarter studio approval view with arms softly lowered to clearly show the updated sleeve length, armhole ease, forearm fit, and clean cuff finish without bunching.",
  },
  length_slit: {
    group: "composite_edit",
    specRole: "different_angle",
    storyCode: "US-07",
    label: "裙长与开衩重心",
    labelEn: "Length & Slit Balance",
    framing:
      "Full-length studio standing photograph emphasizing the updated garment length, hem flare, and leg slit height and placement in natural movement balance.",
  },
  neckline_strap_edit: {
    group: "composite_edit",
    specRole: "zoom_in",
    storyCode: "US-08",
    label: "改领与肩带支撑",
    labelEn: "Neckline & Strap Support",
    framing:
      "Front macro focused on the neckline edge: magnify a lapel fold, its hidden facing, or the point where a strap meets the neckline. Fill the frame with these construction details and adjacent fabric.",
  },

  // C: High-craft key-part zoom-in macro approval (ZS-01..ZS-02 + US-09..US-14)
  collar_shoulder_zoom: {
    group: "part_macro",
    specRole: "zoom_in",
    storyCode: "ZS-01",
    label: "高领与开肩细节特写",
    labelEn: "Collar & Cutout Zoom-In",
    framing:
      "Front macro focused where the collar fold meets the shoulder seam or cutout edge. Show the fabric grain and edge finish. Keep any hair off the fabric and out of the crop.",
  },
  back_neck_hairup_zoom: {
    group: "part_macro",
    specRole: "zoom_in",
    referenceView: "back",
    storyCode: "ZS-02",
    label: "盘发后领穿脱特写",
    labelEn: "Hair-Up Back-Neck Zoom-In",
    framing:
      "Rear macro of the back neckline seam and entry edge. Magnify the adjacent collar fold or binding and its stitches. Keep hair out of the crop.",
  },
  ruching_knot_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    storyCode: "US-09",
    label: "腰侧抽褶结饰特写",
    labelEn: "Side-Waist Ruching & Knot Macro",
    framing:
      "Macro of the selected gather anchor or knot, with a few adjacent folds magnified enough to see their texture and seam attachment.",
  },
  corset_boning_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    storyCode: "US-10",
    label: "鱼骨与胸杯省道特写",
    labelEn: "Corset Boning & Cup Darts Macro",
    framing:
      "Macro of one boning channel or cup dart. Magnify the stitched lines, fabric texture, and the construction near their junction.",
  },
  lace_sheer_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    storyCode: "US-11",
    label: "蕾丝花边与网纱透度特写",
    labelEn: "Lace Trim & Sheer Opacity Macro",
    framing:
      "Macro of one lace motif or sheer mesh junction. Magnify the edge stitches and the boundary with the adjacent fabric or lining.",
  },
  front_closure_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    referenceView: "front",
    storyCode: "US-13",
    label: "前门襟开合与五金特写",
    labelEn: "Front Closure & Hardware Macro",
    framing:
      "Front macro of a short section of the center-front placket. Magnify one or two fasteners, their buttonhole or zipper tape, and the adjacent placket stitching. The fabric and placket continue beyond the crop.",
  },
  side_closure_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    storyCode: "US-14",
    label: "侧缝开合与五金特写",
    labelEn: "Side Closure & Hardware Macro",
    framing:
      "Side-on macro of the selected side-seam fastening. Magnify the fastener and a short run of its seam and stitching. Keep surrounding garment panels outside the crop.",
  },
  back_closure_macro: {
    group: "part_macro",
    specRole: "zoom_in",
    referenceView: "back",
    storyCode: "US-12",
    label: "后背绑带与拉链特写",
    labelEn: "Back Closure & Lacing Macro",
    framing:
      "Rear macro focused on a short section of the center-back fastening. Magnify the selected zipper pull and seam, a few lacing eyelets, or the tie anchor. Frame only the closure and the fabric directly around it.",
  },

  // E: Final sign-off & 2D/3D handoff (US-17..US-20)
  final_signoff: {
    group: "final_handoff",
    specRole: "different_angle",
    storyCode: "US-17",
    label: "定稿总图人工签核",
    labelEn: "Final Full-Garment Sign-Off",
    framing:
      "Definitive full-length couture studio approval photograph synthesizing every confirmed garment attribute into one crisp final sign-off reference ready for 2D pattern drafting.",
  },
  style3d_target: {
    group: "final_handoff",
    specRole: "different_angle",
    storyCode: "US-18",
    label: "3D仿真纯白靶标图",
    labelEn: "3D Simulation Pure-White Target",
    framing:
      "Ultra-clean pure-white seamless studio backdrop, neutral standing A-pose, hair neatly tied away, zero props and zero cast shadows, engineered as a golden target reference for Style3D 3D garment comparison.",
  },
  size_base_fit: {
    group: "final_handoff",
    specRole: "different_angle",
    storyCode: "US-19",
    label: "按选定基码体型试穿",
    labelEn: "Base-Size Fit Check",
    framing:
      "Full-length front studio fit-check photograph accurately reflecting the selected base avatar size proportions, waist ease, hip balance, and overall garment drape on that specific size.",
  },
  external_review_sheet: {
    group: "final_handoff",
    specRole: "different_angle",
    storyCode: "US-20",
    label: "外部审稿定版图",
    labelEn: "External Review Sheet Render",
    framing:
      "Editorial gallery-grade full-length studio approval photograph with crisp fabric texture and clear construction lines suitable for buyer or client visual sign-off.",
  },
};

export function buildApprovalCandidateDirectives(presetId) {
  switch (presetId) {
    case "collar_shoulder_zoom":
      return [
        {
          variantLabel: "A",
          optionTitle: "双层折回软褶高领 · 暗包边开肩",
          optionTitleEn: "Double-Layer Folded Turtleneck · Clean Faced Cutout",
          directive:
            "OPTION A: Plush DOUBLE-LAYER folded turtleneck collar with soft horizontal knit folds and visible folded top rim; smooth concealed turned-edge finish along cutout openings with zero visible topstitching.",
        },
        {
          variantLabel: "B",
          optionTitle: "单层贴颈平顺薄领 · 细滚条开肩",
          optionTitleEn: "Single-Layer Flat Mock Neck · Bound Cutout Edge",
          directive:
            "OPTION B: Crisp SINGLE-LAYER flat smooth mock-neck stand collar with no bulky fold; distinct narrow self-fabric bound trim band tracing the diagonal shoulder cutout edges.",
        },
      ];
    case "untucked_hem_angle":
      return [
        {
          variantLabel: "A",
          optionTitle: "盖过裤腰常规下摆（3/4 侧前）",
          optionTitleEn: "Hip-Covering Regular Hem (3/4 Side-Front)",
          directive:
            "OPTION A: Untucked regular hip-covering top length extending cleanly below the waist over the upper hip with a straight twin-needle hem.",
        },
        {
          variantLabel: "B",
          optionTitle: "齐腰短款净边下摆（3/4 侧前）",
          optionTitleEn: "Cropped Waist-Level Hem (3/4 Side-Front)",
          directive:
            "OPTION B: Untucked cropped waist-length hem stopping crisply right at the natural waistline above the hip with a clean level hem.",
        },
      ];
    case "front_closure_macro":
    case "side_closure_macro":
    case "back_closure_macro":
      return [
        {
          variantLabel: "A",
          optionTitle: "正对开合缝",
          optionTitleEn: "Straight-On Fastener Detail",
          directive:
            "OPTION A: Aim straight at the chosen fastening. Preserve the fastener, its position and finish. Highlight how the two edges meet.",
        },
        {
          variantLabel: "B",
          optionTitle: "斜光看开合缝",
          optionTitleEn: "Fastener Detail in Raking Light",
          directive:
            "OPTION B: Use gentle raking light on the same fastening to reveal the edge profile, stitches and hardware texture. Preserve the fastener, its position and finish.",
        },
      ];
    case "back_neck_hairup_zoom":
      return [
        {
          variantLabel: "A",
          optionTitle: "盘发无开口 · 高弹直接套头",
          optionTitleEn: "Hair-Up Seamless Pull-On Stretch Back",
          directive:
            "OPTION A: Completely smooth seamless high-stretch pull-on back neckline with zero center-back slit, zero zipper, and zero buttons.",
        },
        {
          variantLabel: "B",
          optionTitle: "盘发后领开衩 · 细绳暗扣",
          optionTitleEn: "Hair-Up Back Keyhole Slit & Loop Buttons",
          directive:
            "OPTION B: Crisp small vertical center-back keyhole slit below the back collar fastened at the top edge with delicate self-fabric loop and matte dyed-to-match buttons.",
        },
      ];
    case "missing_back":
      return [
        {
          variantLabel: "A",
          optionTitle: "方案 A · 简洁净面套穿后背",
          optionTitleEn: "Option A · Clean Seamless Pull-On Back",
          directive:
            "OPTION A: Clean uninterrupted back bodice matching the front neckline depth, seamless high-stretch pull-on construction.",
        },
        {
          variantLabel: "B",
          optionTitle: "方案 B · 后中隐拉 / 精工收省后背",
          optionTitleEn: "Option B · Center-Back Invisible Zip & Shaped Seams",
          directive:
            "OPTION B: Clean center-back seam with concealed dyed-to-match invisible zipper and subtle tailored waist shaping.",
        },
      ];
    default:
      return [
        {
          variantLabel: "A",
          optionTitle: "方案 A · 柔顺贴合净边做法",
          optionTitleEn: "Option A · Soft Clean-Faced Construction",
          directive:
            "OPTION A: Soft fluid drape with clean concealed faced edges and minimal visible stitching.",
        },
        {
          variantLabel: "B",
          optionTitle: "方案 B · 挺括清晰结构做法",
          optionTitleEn: "Option B · Crisp Structured Construction",
          directive:
            "OPTION B: Slightly crisper structured contour with clearly defined edge binding and seam lines.",
        },
      ];
  }
}

export const LEGACY_FOCUS_TO_PRESET = {
  full_garment: "final_signoff",
  neckline_strap: "neckline_strap_edit",
  sleeve_ruching: "ruching_knot_macro",
  back_closure: "back_closure_macro",
};

const QUALITATIVE_MAP = {
  scopeTarget: {
    top_only:
      "UPPER-BODY TOP ONLY — strictly preserve the exact top category and hip/upper-thigh hem length shown in the front reference; NEVER lengthen a top into a dress or one-piece skirt",
    dress_only:
      "ONE-PIECE DRESS ONLY — preserve the dress silhouette and exclude coats or outerwear",
    full_set:
      "FULL COORDINATED SET — matching upper and lower garments together",
    bottom_only:
      "LOWER-BODY GARMENT ONLY — trousers or skirt as the sole target piece",
  },
  silhouette: {
    bodycon: "close-fitted bodycon sculpted silhouette",
    skimming: "softly tailored skimming silhouette",
    draped: "fluid draped silhouette with gentle movement",
    architectural: "structured architectural tailored silhouette",
  },
  length: {
    crop: "cropped waist-above top length",
    waist: "regular waist-length top",
    hip: "standard hip-covering top length",
    tunic: "relaxed mid-thigh tunic top length",
    mini: "mini length above mid-thigh",
    midi: "midi length below the knee",
    maxi: "floor-skimming maxi length",
    high_slit: "maxi length with a clean high leg slit",
  },
  fabric: {
    satin: "liquid silk satin with soft specular drape",
    jersey: "soft stretch jersey knit with smooth recovery",
    rib_knit: "textured ribbed knit fabric",
    twill: "crisp structured woven cotton twill",
    poplin: "crisp woven cotton poplin shirting",
    denim: "structured woven denim",
    lace_mesh: "delicate floral lace and sheer stretch mesh",
    chiffon: "airy lightweight sheer chiffon",
    heavy_knit: "substantial textured sweater rib knit",
    french_terry: "soft structured French terry fleece",
  },
  lining: {
    full_lined: "fully lined opaque interior",
    half_lined: "half-lined bodice with airy lower drape",
    unlined_sheer: "single-layer unlined construction",
  },
  closure: {
    invisible_zip: "clean center-back invisible zipper closure",
    side_zip: "clean left side-seam invisible zipper closure",
    front_half_zip: "center-front half-zip placket",
    front_full_zip: "full center-front zipper placket",
    button_placket: "clean front button placket",
    lace_up: "corset eyelet ribbon lace-up back closure",
    open_tie: "open back with knotted tie straps",
    pull_on: "seamless pull-on back with no exposed hardware",
  },
  neckline: {
    crew: "classic round crew neckline",
    v_neck: "clean V-neckline",
    boat: "wide horizontal boat neckline",
    sweetheart: "curved sweetheart neckline",
    square: "clean soft square neckline",
    stand_collar: "structured stand mock collar",
    polo_collar: "turn-down polo shirt collar",
    halter: "halter neckline tied cleanly at the back neck",
    criss_cross: "criss-cross wrapped neckline",
    cowl_off: "soft draped cowl or off-shoulder neckline",
  },
  edgeFinish: {
    ruched: "gathered ruching and knot drape trim",
    lace_trim: "delicate scalloped lace border trim",
    lettuce_ruffle: "delicate lettuce-edge ruffled hem trim",
    rib_binding: "clean ribbed knit neckline binding",
    clean_faced: "clean invisible faced edge with minimal stitching",
    boned_seam: "structured visible boning seam channels",
    piping_bound: "contrast or self-fabric piped edge finish",
    raw_fringe: "textured raw frayed edge finish",
  },
  sleeve: {
    sleeveless: "sleeveless clean-finished armhole",
    cap_sleeve: "short cap sleeves covering shoulder edge",
    short_cap: "relaxed short sleeves",
    three_quarter: "three-quarter sleeves",
    wrist_long: "long wrist-length sleeves",
  },
  strap: {
    spaghetti: "slender spaghetti shoulder straps",
    halter_tie: "halter tie neck straps",
    off_shoulder: "off-shoulder draped band",
    strapless_grip: "clean strapless sculpted upper edge",
  },
  corset: {
    none: "soft unboned bodice",
    front_twin: "subtle twin front boning channels",
    full_boned: "structured full corset boning channels",
    cup_darts: "sculpted contoured bust cup darts",
  },
  ruching: {
    smooth: "smooth flat surface without gathers",
    side_gather: "focused side-waist gathered ruching folds",
    center_drawstring: "center-front drawstring gathered ruching",
    elastic_shirred: "fine elastic shirred channel gathers",
    box_pleat: "crisp box pleated folds",
    accordion_pleat: "crisp accordion pleated folds",
  },
  ruchingZone: {
    center_bust: "concentrated at center bust",
    side_waist: "concentrated along the side waist seams",
    shoulder_cap: "concentrated at the shoulder caps",
    all_over: "distributed across the bodice",
  },
  surfaceFinish: {
    matte: "matte low-luster surface finish",
    soft_sheen: "soft subtle satin-like sheen",
    glossy_satin: "high-gloss liquid specular sheen",
    washed_vintage: "soft washed vintage surface patina",
  },
  surfaceSplicing: {
    solid_uniform: "uniform solid single-fabric body",
    sheer_sleeves_opaque_body: "sheer mesh sleeves spliced cleanly onto an opaque main bodice",
    lace_yoke_trim: "delicate floral lace spliced across the upper yoke and shoulder zone",
    contrast_collar_cuff: "contrast-colored collar and cuff panels",
    chest_placed_graphic: "centered placed graphic motif on the upper chest",
    allover_placed_print: "continuous all-over repeat print pattern",
  },
  sleeveCut: {
    set_in: "classic set-in shoulder seam sleeve",
    drop_shoulder: "relaxed drop-shoulder seam sleeve",
    raglan: "diagonal raglan shoulder sleeve seam",
    bishop_puff: "voluminous gathered bishop puff sleeve tapering to the wrist",
    bell_flare: "flared bell sleeve widening toward the cuff",
    dolman: "wide seamless dolman batwing underarm sleeve",
  },
  cuffFinish: {
    straight_hem: "clean straight-hemmed cuff opening",
    rib_cuff: "fitted knit rib-band cuff",
    elastic_gather: "softly gathered elastic wrist cuff",
    button_cuff: "tailored buttoned shirt cuff",
    slit_thumbhole: "slit wrist cuff opening",
  },
  hemOcclusion: {
    visible_level: "clean straight horizontal level bottom hem",
    visible_curved: "gently curved shirttail front and back hem",
    tucked_estimate: "full untucked hip-level hem (clearly revealing what was tucked in the original photo)",
    split_asymmetric: "asymmetric or side-slit hem contour",
  },
  hemFinish: {
    twin_needle: "clean twin-needle topstitched hem",
    rib_band: "fitted knit rib waistband hem",
    drawcord_hem: "tunneled drawcord hem finish",
    blind_rolled: "delicate invisible blind-rolled hem",
  },
  closureLocation: {
    center_front: "located along the center front",
    center_back: "located along the center back",
    left_side: "located neatly in the left side seam",
  },
  hardwareFinish: {
    dyed_to_match: "dyed-to-match tonal hardware finish",
    silver_metal: "polished silver metal hardware",
    matte_black: "matte black hardware",
    antique_brass: "warm antique brass hardware",
  },
  avatarStandard: {
    mia_apose: "standard fashion studio fit model",
    cn_165_84a: "CN 165/84A petite-medium couture fit proportion",
    us_4_std: "US 4 standard editorial fit proportion",
  },
};

const MACRO_COMPOSITION =
  "One square extreme close-up photographed with a 100mm macro lens. Zoom into the specified construction detail until it and the fabric immediately around it fill 85–95% of the frame. Let the fabric extend past the frame edges. Resolve the weave, fold edges, individual stitches, and any fasteners at macro scale. Strictly exclude the model's face, eyes, head, forearms, hands, waist outline, hips, and lower body. Never render a waist-up, half-body, or full-body portrait.";

const MACRO_CLOSURE_CONSTRUCTION = {
  invisible_zip: "invisible zipper with a concealed coil and a flat joined seam",
  side_zip: "invisible zipper with a concealed coil and a flat joined seam",
  front_half_zip: "short zipper placket",
  front_full_zip: "zipper placket",
  button_placket: "stitched button placket with finished buttonholes",
  lace_up: "ribbon lacing threaded through reinforced eyelets",
  open_tie: "anchored fabric ties with a neat knot",
  pull_on: "continuous finished stretch opening with no fastener",
};

function buildMacroConstructionNotes(garment, presetId) {
  const edge = garment.trimConfirmed !== false && garment.edgeFinish
    ? garment.edgeFinish === "lettuce_ruffle"
      ? "fine lettuce-edge ruffle along the selected edge"
      : QUALITATIVE_MAP.edgeFinish[garment.edgeFinish] || garment.edgeFinish
    : null;
  const edgeNote = edge ? `Local edge finish: ${edge}.` : null;

  switch (presetId) {
    case "neckline_strap_edit":
    case "collar_shoulder_zoom":
      return [
        garment.trimConfirmed !== false && garment.neckline
          ? `Neckline construction: ${QUALITATIVE_MAP.neckline[garment.neckline] || garment.neckline}.`
          : null,
        garment.sleeveConfirmed !== false && garment.sleeveStyle === "sleeveless" && garment.strapStyle
          ? `Local strap attachment: ${QUALITATIVE_MAP.strap[garment.strapStyle] || garment.strapStyle}.`
          : null,
        edgeNote,
      ];
    case "back_neck_hairup_zoom":
      return [
        edgeNote,
        garment.closureConfirmed !== false && garment.closure === "pull_on"
          ? "The back entry has a continuous finished stretch edge."
          : null,
      ];
    case "ruching_knot_macro":
      if (garment.trimConfirmed === false) return [];
      return [
        garment.ruchingStyle && garment.ruchingStyle !== "smooth"
          ? `Gather construction: ${QUALITATIVE_MAP.ruching[garment.ruchingStyle] || garment.ruchingStyle}.`
          : null,
        garment.ruchingZone && QUALITATIVE_MAP.ruchingZone[garment.ruchingZone]
          ? `Locate the detail ${QUALITATIVE_MAP.ruchingZone[garment.ruchingZone]}. Keep only one anchor or seam patch in frame.`
          : null,
        typeof garment.ruchingDensity === "number"
          ? `Gather density: ${garment.ruchingDensity >= 70 ? "dense" : garment.ruchingDensity >= 35 ? "moderate" : "light"}.`
          : null,
      ];
    case "corset_boning_macro":
      return [
        garment.silhouetteConfirmed !== false && garment.corsetBoning && garment.corsetBoning !== "none"
          ? `Local structure: ${QUALITATIVE_MAP.corset[garment.corsetBoning] || garment.corsetBoning}.`
          : null,
      ];
    case "lace_sheer_macro":
      return [
        edgeNote,
        garment.fabricConfirmed !== false && garment.lining
          ? `Local lining: ${QUALITATIVE_MAP.lining[garment.lining] || garment.lining}. Show any lining boundary inside the crop.`
          : null,
        garment.fabricConfirmed !== false && typeof garment.sheerOpacity === "number" && garment.sheerOpacity > 0
          ? `Sheer area: approximately ${Math.min(100, Math.max(5, Math.round(garment.sheerOpacity)))}% transparency.`
          : null,
      ];
    case "front_closure_macro":
    case "side_closure_macro":
    case "back_closure_macro":
      if (garment.closureConfirmed === false) return [];
      return [
        garment.closure
          ? `Fastening construction: ${MACRO_CLOSURE_CONSTRUCTION[garment.closure] || garment.closure}.`
          : null,
        garment.closure !== "pull_on" && QUALITATIVE_MAP.hardwareFinish[garment.hardwareFinish]
          ? `Hardware: ${QUALITATIVE_MAP.hardwareFinish[garment.hardwareFinish]}.`
          : null,
      ];
    default:
      return [];
  }
}

function buildApprovalMacroPrompt(garment, presetId, preset, revisionNote) {
  const surface = garment.colorConfirmed !== false && QUALITATIVE_MAP.surfaceFinish[garment.surfaceFinish];
  return [
    MACRO_COMPOSITION,
    preset.framing,
    "Use the attached photograph as a material and construction reference. Zoom into the target area even when the reference shows a wide view. Preserve the reference garment in that crop and apply only the specified local changes.",
    garment.colorConfirmed !== false && garment.baseColorHex
      ? `Base fabric color: ${garment.baseColorHex}.`
      : null,
    surface ? `Surface: ${surface}.` : null,
    garment.colorConfirmed !== false && garment.secondaryColorHex
      ? `Preserve any accent already visible in the crop in ${garment.secondaryColorHex}.`
      : null,
    garment.fabricConfirmed !== false && garment.fabric
      ? `Fabric: ${QUALITATIVE_MAP.fabric[garment.fabric] || garment.fabric}.`
      : null,
    ...buildMacroConstructionNotes(garment, presetId),
    revisionNote?.trim()
      ? `Apply this revision only within the fixed macro crop: ${revisionNote.trim()}.`
      : null,
    "Use soft directional light with realistic material texture. Keep the frame free of unrelated objects, text, markers, logos, and watermarks.",
  ].filter(Boolean).join(" ");
}

export function buildApprovalPrompt(garment, presetId, revisionNote, locale = "zh-CN") {
  const resolvedLocale = normalizeServerLocale(locale, "zh-CN");
  const isEn = resolvedLocale === "en";
  const preset =
    APPROVAL_PRESETS[presetId] || APPROVAL_PRESETS.final_signoff;
  const localizedLabel = isEn ? preset.labelEn || preset.label : preset.label;
  const specRole = preset.specRole || (preset.group === "part_macro" ? "zoom_in" : "different_angle");
  const isZoomIn = specRole === "zoom_in";
  if (isZoomIn) {
    return {
      group: preset.group,
      specRole,
      storyCode: preset.storyCode,
      focusLabel: localizedLabel,
      prompt: buildApprovalMacroPrompt(garment, presetId, preset, revisionNote),
      summary: `${preset.storyCode} ${localizedLabel}${revisionNote?.trim() ? ` · ${isEn ? "Revision" : "修订"}: ${revisionNote.trim()}` : ""}`,
    };
  }

  const backdrop =
    presetId === "style3d_target"
      ? "Lighting and backdrop: pure seamless white studio backdrop (#ffffff), flat neutral shadowless lighting, hair neatly pinned up, zero props. Faithfully preserve garment color and identity from the attached reference photograph. Strictly zero text, zero numbers, zero measurement overlays, zero arrows, zero logos or watermarks."
      : "Lighting and backdrop: clean warm alabaster couture studio backdrop, even diffused editorial lighting showing true fabric texture and construction seams. Faithfully preserve garment color and identity from the attached reference photograph. Strictly zero text, zero numbers, zero measurement overlays, zero arrows, zero logos or watermarks.";

  const colorReady = garment.colorConfirmed !== false;
  const silhouetteReady = garment.silhouetteConfirmed !== false;
  const fabricReady = garment.fabricConfirmed !== false;
  const trimReady = garment.trimConfirmed !== false;
  const sleeveReady = garment.sleeveConfirmed !== false;
  const closureReady = garment.closureConfirmed !== false;
  const scopeTarget = garment.scopeTarget || null;
  const excludeLower = garment.excludeLowerGarment !== false;
  const excludeAccessories = garment.excludeAccessories !== false;

  const isFullFigurePreset =
    presetId === "missing_back" ||
    presetId === "unoccluded_front" ||
    presetId === "front_straighten" ||
    presetId === "final_signoff" ||
    presetId === "style3d_target" ||
    presetId === "fabric_silhouette" ||
    presetId === "length_slit" ||
    presetId === "size_base_fit";

  const framingNote =
    scopeTarget === "top_only" && isFullFigurePreset
      ? excludeLower
        ? "Framing for TOP ONLY: strictly preserve the exact separate upper-body top hem and any exposed midriff/waist boundary shown in the front reference (or pair with an unobtrusive neutral lower garment); NEVER merge or lengthen a separate top into a one-piece dress."
        : "Framing for TOP ONLY: strictly preserve the exact separate top hem length and exposed midriff/lower boundary shown in the front reference; NEVER merge or lengthen the top into a one-piece dress."
      : scopeTarget === "full_set" && isFullFigurePreset
        ? "Framing for TWO-PIECE SET: strictly preserve the exact two-piece construction (separate top hem and separate bottom waistband with any exposed midriff gap exactly as shown in the front reference photo); NEVER merge the top and skirt/bottom into a continuous one-piece dress."
        : isFullFigurePreset
          ? "Construction fidelity: strictly preserve the exact garment piece count and waist separation shown in the attached front reference photo (if the reference shows a separate cropped top and bottom with bare midriff, keep them strictly separated as a two-piece set; NEVER merge separate pieces into a one-piece dress)."
          : null;

  const weightCue =
    fabricReady && typeof garment.gsmWeight === "number" && garment.gsmWeight > 0
      ? garment.gsmWeight < 140
        ? "ultra-lightweight airy handfeel"
        : garment.gsmWeight <= 250
          ? "medium-weight balanced drape"
          : "substantial structured heavyweight body"
      : null;

  const sheerCue =
    fabricReady && typeof garment.sheerOpacity === "number" && garment.sheerOpacity > 0
      ? `translucent sheer zone with approx ${Math.min(100, Math.max(5, Math.round(garment.sheerOpacity)))}% transparency`
      : null;

  const ruchingDensityCue =
    trimReady &&
    garment.ruchingStyle &&
    garment.ruchingStyle !== "smooth" &&
    typeof garment.ruchingDensity === "number"
      ? garment.ruchingDensity >= 70
        ? "dense fine closely-packed gathers"
        : garment.ruchingDensity >= 35
          ? "moderate balanced gather folds"
          : "soft airy light gathers"
      : null;

  const pinRegionNotes = Array.isArray(garment.pins)
    ? garment.pins
        .filter((p) => p && typeof p.x === "number" && typeof p.y === "number")
        .slice(0, 5)
        .map((p) => {
          const side = p.side === "back" ? "back" : "front";
          const vert = p.y < 36 ? "upper" : p.y < 68 ? "mid" : "lower";
          const role =
            p.role === "exclude"
              ? "exclude non-garment styling item"
              : p.role === "splice"
                ? "preserve fabric splice transition"
                : p.role === "color"
                  ? "preserve exact base color tone"
                  : "preserve key craft construction detail";
          return `${side} ${vert} zone (${role})`;
        })
    : [];

  const parts = [
    preset.framing,
    `Garment: ${garment.title || "Atelier Garment"}.`,
    scopeTarget && QUALITATIVE_MAP.scopeTarget[scopeTarget]
      ? `Target scope: ${QUALITATIVE_MAP.scopeTarget[scopeTarget]}.`
      : null,
    framingNote,
    excludeAccessories
      ? "Styling exclusion: remove all jewelry, necklaces, earrings, handbags, hats, and props; tie hair neatly up or away so neckline and shoulders are 100% unobstructed."
      : null,
    colorReady && garment.baseColorHex
      ? `Base garment color: exact ${garment.baseColorHex}${
          garment.surfaceFinish && QUALITATIVE_MAP.surfaceFinish[garment.surfaceFinish]
            ? ` with ${QUALITATIVE_MAP.surfaceFinish[garment.surfaceFinish]}`
            : ""
        }.`
      : null,
    colorReady && garment.secondaryColorHex
      ? `Contrast accent/trim color: ${garment.secondaryColorHex}.`
      : null,
    silhouetteReady && garment.silhouette
      ? `Silhouette: ${QUALITATIVE_MAP.silhouette[garment.silhouette] || garment.silhouette}.`
      : null,
    silhouetteReady && garment.garmentLength
      ? `Length: ${QUALITATIVE_MAP.length[garment.garmentLength] || garment.garmentLength}.`
      : null,
    silhouetteReady && garment.hemOcclusion && QUALITATIVE_MAP.hemOcclusion[garment.hemOcclusion]
      ? `Hem contour: ${QUALITATIVE_MAP.hemOcclusion[garment.hemOcclusion]}${
          garment.hemFinish && QUALITATIVE_MAP.hemFinish[garment.hemFinish]
            ? `, finished with ${QUALITATIVE_MAP.hemFinish[garment.hemFinish]}`
            : ""
        }.`
      : null,
    fabricReady && garment.fabric
      ? `Fabric: ${QUALITATIVE_MAP.fabric[garment.fabric] || garment.fabric}${weightCue ? `, ${weightCue}` : ""}.`
      : null,
    fabricReady && garment.lining
      ? `Lining: ${QUALITATIVE_MAP.lining[garment.lining] || garment.lining}.`
      : null,
    fabricReady &&
    garment.surfaceSplicing &&
    garment.surfaceSplicing !== "solid_uniform" &&
    QUALITATIVE_MAP.surfaceSplicing[garment.surfaceSplicing]
      ? `Fabric splicing: ${QUALITATIVE_MAP.surfaceSplicing[garment.surfaceSplicing]}${sheerCue ? ` (${sheerCue})` : ""}.`
      : sheerCue
        ? `Sheerness: ${sheerCue}.`
        : null,
    trimReady && garment.neckline
      ? `Neckline: ${QUALITATIVE_MAP.neckline[garment.neckline] || garment.neckline}.`
      : null,
    sleeveReady && garment.sleeveStyle
      ? `Sleeves: ${QUALITATIVE_MAP.sleeve[garment.sleeveStyle] || garment.sleeveStyle}${
          garment.sleeveStyle !== "sleeveless" &&
          garment.sleeveCut &&
          QUALITATIVE_MAP.sleeveCut[garment.sleeveCut]
            ? `, ${QUALITATIVE_MAP.sleeveCut[garment.sleeveCut]}`
            : ""
        }${
          garment.sleeveStyle !== "sleeveless" &&
          garment.cuffFinish &&
          QUALITATIVE_MAP.cuffFinish[garment.cuffFinish]
            ? `, with ${QUALITATIVE_MAP.cuffFinish[garment.cuffFinish]}`
            : ""
        }.`
      : null,
    sleeveReady && garment.strapStyle && garment.sleeveStyle === "sleeveless"
      ? `Shoulder/Straps: ${QUALITATIVE_MAP.strap[garment.strapStyle] || garment.strapStyle}.`
      : null,
    silhouetteReady && garment.corsetBoning && garment.corsetBoning !== "none"
      ? `Bodice structure: ${QUALITATIVE_MAP.corset[garment.corsetBoning] || garment.corsetBoning}.`
      : null,
    trimReady && garment.ruchingStyle
      ? `Surface folds: ${QUALITATIVE_MAP.ruching[garment.ruchingStyle] || garment.ruchingStyle}${
          garment.ruchingStyle !== "smooth" &&
          garment.ruchingZone &&
          QUALITATIVE_MAP.ruchingZone[garment.ruchingZone]
            ? `, ${QUALITATIVE_MAP.ruchingZone[garment.ruchingZone]}`
            : ""
        }${ruchingDensityCue ? `, ${ruchingDensityCue}` : ""}.`
      : null,
    trimReady && garment.edgeFinish
      ? `Edge finish: ${QUALITATIVE_MAP.edgeFinish[garment.edgeFinish] || garment.edgeFinish}.`
      : null,
    closureReady && garment.closure
      ? `Closure: ${QUALITATIVE_MAP.closure[garment.closure] || garment.closure}${
          garment.closure !== "pull_on" &&
          garment.closureLocation &&
          QUALITATIVE_MAP.closureLocation[garment.closureLocation]
            ? `, ${QUALITATIVE_MAP.closureLocation[garment.closureLocation]}`
            : ""
        }${
          garment.closure !== "pull_on" &&
          garment.hardwareFinish &&
          QUALITATIVE_MAP.hardwareFinish[garment.hardwareFinish]
            ? `, ${QUALITATIVE_MAP.hardwareFinish[garment.hardwareFinish]}`
            : ""
        }.`
      : null,
    pinRegionNotes.length > 0
      ? `Designer spatial focus areas (render visually on the garment with zero text or markers): ${pinRegionNotes.join("; ")}.`
      : null,
    presetId === "size_base_fit" && garment.sizeBase
      ? `Base fit model body proportion: ${garment.sizeBase} (${
          garment.avatarStandard && QUALITATIVE_MAP.avatarStandard[garment.avatarStandard]
            ? QUALITATIVE_MAP.avatarStandard[garment.avatarStandard]
            : "standard couture fit form"
        }).`
      : null,
    revisionNote && revisionNote.trim().length > 0
      ? `Designer revision request to apply clearly: ${revisionNote.trim()}.`
      : null,
    backdrop,
  ].filter(Boolean);
  const scopeSummary = isEn
    ? scopeTarget === "top_only"
      ? "Top only"
      : scopeTarget === "dress_only"
        ? "Dress only"
        : scopeTarget === "full_set"
          ? "Full set"
          : scopeTarget === "bottom_only"
            ? "Bottom only"
            : null
    : scopeTarget === "top_only"
      ? "仅上衣"
      : scopeTarget === "dress_only"
        ? "连衣裙"
        : scopeTarget === "full_set"
          ? "整套"
          : scopeTarget === "bottom_only"
            ? "仅下装"
            : null;

  return {
    group: preset.group,
    specRole,
    storyCode: preset.storyCode,
    focusLabel: localizedLabel,
    prompt: parts.join(" "),
    summary: [
      `${preset.storyCode} ${localizedLabel}`,
      scopeSummary,
      silhouetteReady && garment.silhouette ? garment.silhouette : null,
      fabricReady && garment.fabric ? garment.fabric : null,
      closureReady && garment.closure ? garment.closure : null,
      revisionNote?.trim()
        ? isEn
          ? `Revision: ${revisionNote.trim()}`
          : `修订：${revisionNote.trim()}`
        : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export async function callCodexImageGeneration({
  codexAuth,
  prompt,
  referenceDataUrls,
  specRole,
  useJpeg = true,
}) {
  const startedAt = Date.now();
  const isZoomIn = specRole === "zoom_in";
  const requestedSize = isZoomIn ? "1024x1024" : "1024x1536";
  const content = [{ type: "input_text", text: prompt }];
  for (const dataUrl of referenceDataUrls) {
    if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
      content.push({ type: "input_image", image_url: dataUrl });
    }
  }

  const toolConfig = {
    type: "image_generation",
    quality: "medium",
    size: requestedSize,
    ...(useJpeg ? { output_format: "jpeg", output_compression: 88 } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 150_000);
  try {
    const response = await fetch(CODEX_RESPONSES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${codexAuth.access}`,
        "chatgpt-account-id": codexAuth.accountId,
        "OpenAI-Beta": "responses=experimental",
        originator: "pi",
        accept: "text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: CODEX_IMAGE_MODEL,
        instructions: isZoomIn
          ? `Always call the image_generation tool. Render a text-free textile and garment-construction photograph. ${MACRO_COMPOSITION} Carry these composition limits into the tool prompt. Use reference images for material and local construction. Keep the macro crop even if any reference or revision suggests a wider view.`
          : "You are a couture atelier visual approval renderer. Always call the image_generation tool to render a photorealistic, text-free fashion studio approval image matching the attached garment reference and designer specifications.",
        store: false,
        stream: true,
        tools: [toolConfig],
        tool_choice: { type: "image_generation" },
        input: [{ role: "user", content }],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      if (useJpeg && response.status === 400 && /output_format|output_compression/i.test(errText)) {
        return await callCodexImageGeneration({
          codexAuth,
          prompt,
          referenceDataUrls,
          specRole,
          useJpeg: false,
        });
      }
      const err = new Error(
        `Pi Codex image_generation HTTP ${response.status}: ${errText.slice(0, 320)}`,
      );
      err.statusCode = response.status;
      throw err;
    }

    const sseText = await response.text();
    let b64 = null;
    let revisedPrompt = "";
    let size = requestedSize;
    let failedMessage = null;

    for (const evt of responseEvents(sseText)) {
      if (["error", "response.failed", "response.incomplete"].includes(evt.type)) {
        failedMessage = evt.error?.message || evt.response?.error?.message || "Image generation failed.";
      }
      const item = evt.type === "response.output_item.done" ? evt.item :
        evt.type === "response.completed" && Array.isArray(evt.response?.output)
          ? evt.response.output.find((output) => output?.type === "image_generation_call" && output.result)
          : null;
      if (item?.type === "image_generation_call" && typeof item.result === "string" && item.result) {
        b64 = item.result;
        revisedPrompt = item.revised_prompt || revisedPrompt;
        size = item.size || size;
      }
    }

    if (failedMessage || !b64) {
      throw new Error(
        failedMessage ||
          "Pi Codex image_generation finished without returning image bytes.",
      );
    }

    const image = decodeRasterBase64(b64);
    if (!image) throw new Error("Pi Codex image_generation returned invalid raster image bytes.");

    return {
      ...image,
      b64,
      revisedPrompt,
      size,
      latencyMs: Date.now() - startedAt,
      model: CODEX_IMAGE_MODEL,
    };
  } finally {
    clearTimeout(timer);
  }
}
