import photos from "./intent-photos.mjs";
import { photoKey } from "./photo-key.mjs";

const sizes = {
  length: ["hem", "衣长", "Length", "决定下摆落点", "Sets the hem position", "肩颈高点直量至下摆", "High shoulder point to finished hem"],
  chest: ["chest", "胸围", "Chest", "决定上身松量", "Controls chest ease", "腋下水平量一周", "Finished circumference just below the armholes"],
  waist: ["waist", "腰围", "Waist", "决定收腰程度", "Controls waist shaping", "成衣腰线水平量一周", "Finished circumference at the waist seam"],
  hip: ["hip", "臀围", "Hip", "决定坐下和迈步空间", "Allows sitting and movement", "臀部最宽处水平量一周", "Around the fullest hip"],
  shoulder: ["shoulder", "肩宽", "Shoulder width", "决定袖山落点", "Positions the sleeve head", "后片左右肩端间直量", "Across the back between shoulder tips"],
  neckDepth: ["neck", "前领深", "Front neck drop", "控制领口露肤范围", "Sets neckline coverage", "肩颈高点水平线垂直到前领最低点", "High shoulder line to lowest front neck point"],
  neckWidth: ["neck", "领宽", "Neck width", "决定领口横向开度", "Sets the neckline opening", "左右肩颈点之间直量", "Straight between the neck points"],
  backDepth: ["back", "后领深", "Back neck drop", "避免后背开口过深", "Sets back coverage", "肩颈高点水平线垂直到后领最低点", "High shoulder line to lowest back neck point"],
  waistHeight: ["waist", "腰节长", "Waist position", "确定腰线比例", "Places the waist seam", "肩颈高点至前腰线", "High shoulder point to front waist"],
  armhole: ["shoulder", "袖窿围", "Armhole", "决定抬臂活动量", "Controls arm mobility", "沿单侧袖窿缝合线量一周", "Around one armhole seam"],
  sleeveLength: ["sleeve", "袖长", "Sleeve length", "确定袖口落点", "Positions the cuff", "肩端沿外袖线量到袖口", "Shoulder tip to cuff along outer sleeve"],
  bicep: ["sleeve", "袖肥", "Upper sleeve", "决定上臂松量", "Controls upper-arm ease", "袖底处横量一周", "Around one sleeve at underarm level"],
  cuff: ["cuff", "袖口围", "Cuff opening", "控制收口或外扩程度", "Controls cuff grip or flare", "单袖口自然平放量一周", "Around one relaxed sleeve opening"],
  puffHeight: ["sleeve", "泡袖隆起高度", "Puff height", "区分肩头蓬起与下段堆量", "Locates the puff volume", "上身后从肩端垂直量至泡袖最高点", "On form, shoulder tip to the highest puff point"],
  hem: ["hem", "下摆围", "Hem sweep", "决定展开幅度", "Controls fullness at the hem", "沿成衣下摆边量一周", "Around the finished hem edge"],
  rise: ["hip", "前裆长", "Front rise", "影响腰位和坐姿余量", "Sets rise and sitting ease", "前中腰头上缘沿裆缝至十字缝", "Front waistband to crotch intersection along the seam"],
  inseam: ["leg", "内长", "Inseam", "确定裤脚位置", "Places the trouser hem", "十字缝沿内侧缝到脚口", "Crotch intersection to hem along the inside seam"],
  thigh: ["leg", "大腿围", "Thigh", "决定迈步空间", "Allows stride", "裆下单腿最宽处量一周", "Around one leg at its widest point below the crotch"],
  knee: ["leg", "膝围", "Knee", "决定膝部线条", "Shapes the knee", "单腿膝线处量一周", "Around one leg at the knee line"],
  slitLength: ["hem", "开衩长", "Slit length", "控制迈步和露肤范围", "Sets stride and coverage", "从摆边沿开衩量至止口", "Hem edge up to the top of the slit"],
};

const visuals = {
  front: ["front", "正面基准", "Front reference", "明确本次交接的款式", "Identify the garment being reviewed", "核对完整正面图", "Check the full front view"],
  back: ["back", "背面结构", "Back construction", "正面无法说明后背分割和开口", "The front cannot establish the back seams or opening", "补背面图或选定背面方案", "Add a back photo or select a back design"],
  side: ["hip", "侧面轮廓", "Side profile", "需要确认前后量感和侧缝位置", "Check front-to-back balance and side seams", "补侧面图或确认侧面设计", "Add a side view or specify the side profile"],
  silhouette: ["front", "整体廓形", "Silhouette", "决定衣身贴合和放量位置", "Sets the distribution of ease", "比较廓形后确认", "Compare silhouettes", ["贴体","合体","宽松","下摆展开"], ["Close fitting","Fitted","Relaxed","Flared"]],
  neckline: ["neck", "领口形状", "Neckline", "领口决定上身视觉重心", "The neckline frames the upper body", "补领口近照或选领型", "Add a close-up or choose the shape", ["圆领","V 领","方领","船领","翻领"], ["Crew","V-neck","Square","Boat","Turn-down"]],
  sleeveShape: ["sleeve", "袖型与量感", "Sleeve volume", "相同袖口围可以有不同的蓬量分布", "Cuff size alone cannot locate sleeve fullness", "指定蓬量或起扩位置", "Specify where volume begins", ["肩头集中","袖中蓬起","袖口收拢","肘下外扩","顺直"], ["At shoulder","Mid-sleeve puff","Gathered cuff","Flare below elbow","Straight"]],
  waistShape: ["waist", "腰部结构", "Waist shaping", "自然垂褶和固定褶的做法不同", "Distinguishes drape from fixed gathering", "对照腰部细节", "Check waist detail", ["自然垂褶","固定抽褶","省道收腰","松紧腰","直身"], ["Natural drape","Fixed gathers","Darts","Elastic waist","Straight"]],
  hemMotion: ["hem", "下摆动态", "Hem movement", "静态照片无法说明走动效果", "A still photo cannot establish motion", "指定走动效果或补动态参考帧", "Describe movement or add a reference frame", ["贴身随动","轻微摆动","大幅展开","保持挺括"], ["Follows body","Soft swing","Full sweep","Holds shape"]],
  fabric: ["front", "面料", "Fabric", "决定弹力和表面质感", "Sets stretch and texture", "对照真实布样或指定面料", "Check a swatch or specify the fabric"],
  drape: ["hem", "悬垂表现", "Drape", "面料手感会改变轮廓", "Handle changes the silhouette", "对照布样后描述目标效果", "Compare fabric references and specify the intended fall", ["柔软贴垂","流动垂坠","挺括支撑"], ["Soft and close","Fluid","Structured"]],
  closure: ["back", "穿脱与开合", "Closure", "需要明确开口位置与穿脱方式", "Specify how and where the garment opens", "补开合细节或选定做法", "Add closure detail or choose a construction", ["套头","后中隐形拉链","侧拉链","前中纽扣","前中拉链","系带"], ["Pull-on","Invisible back zip","Side zip","Front buttons","Front zip","Tie"]],
  lining: ["front", "里布范围", "Lining", "外观无法确定里布覆盖", "Exterior views do not prove lining coverage", "确认里布覆盖位置", "Specify lining coverage", ["全里","半里","无里","局部里布"], ["Fully lined","Half lined","Unlined","Partial lining"]],
  finish: ["hem", "边缘处理", "Edge finish", "收边会改变厚度和外观", "Edge treatment changes bulk and appearance", "确认边缘近照或指定工艺", "Check a close-up or specify the finish"],
  detail: ["front", "局部工艺", "Construction detail", "明确需要复现的局部特征", "Identify details to preserve", "选定工艺或补局部图", "Select a finish or add a detail image"],
  color: ["front", "颜色基准", "Colour reference", "光照会影响照片颜色", "Lighting changes colour in photographs", "以色样或指定色号为准", "Use a swatch or specify a colour"],
};

const categories = ["dress", "top", "shirt", "skirt", "pants", "outerwear", "jumpsuit"];
const sleeves = ["none", "regular", "puff", "flare"];
const bottom = c => c === "skirt" || c === "pants";
const lowerLeg = c => c === "pants" || c === "jumpsuit";
const byGroup = { tops:"top", shirts:"shirt", knits:"top", outerwear:"outerwear", skirts:"skirt", dresses:"dress", pants:"pants", onepiece:"jumpsuit" };
const validProfile = p => categories.includes(p?.category) && sleeves.includes(p?.sleeve)
  && (!bottom(p.category) || p.sleeve === "none");

function profileFor(g) {
  const explicit = g.designIntent?.profile;
  if (validProfile(explicit)) return explicit;
  const hint = g.intentSignals ?? {};
  const name = g.title ?? "";
  const custom = String(g.id).startsWith("custom-");
  const inferred = /连衣裙|dress|长裙/i.test(name) ? "dress" : /连体裤|jumpsuit/i.test(name) ? "jumpsuit"
    : /半裙|半身裙|skirt/i.test(name) ? "skirt" : /裤|trouser|pant/i.test(name) ? "pants"
    : /大衣|外套|jacket|coat/i.test(name) ? "outerwear" : /衬衫|shirt/i.test(name) ? "shirt" : undefined;
  const category = (categories.includes(hint.category) && hint.category)
    || byGroup[g.garmentSpec?.parametricDials?.[0]?.group] || inferred
    || ({dress_only:"dress",top_only:"top",bottom_only:"skirt"})[g.scopeTarget]
    || (g.garmentSpec?.measurements?.category === "shirt" ? "shirt" : "top");
  const sleeve = bottom(category) ? "none" : sleeves.includes(hint.sleeve) ? hint.sleeve
    : g.sleeveCut === "bishop_puff" || /泡泡袖|puff/i.test(name) ? "puff"
    : g.sleeveCut === "bell_flare" || /喇叭袖|bell sleeve/i.test(name) ? "flare"
    : !custom && g.sleeveStyle === "sleeveless" || /无袖|吊带|sleeveless/i.test(name) ? "none" : "regular";
  return { category, sleeve };
}

function required(g, { category: c, sleeve }) {
  const ids = ["length", "waist"];
  if (!bottom(c)) ids.push("chest", "shoulder", "neckWidth", "neckDepth", "backDepth", "armhole");
  if (c === "dress" || c === "jumpsuit") ids.push("waistHeight");
  if (bottom(c) || ["dress","jumpsuit","outerwear"].includes(c)) ids.push("hip");
  if (sleeve !== "none") ids.push("sleeveLength", "bicep", "cuff");
  if (sleeve === "puff") ids.push("puffHeight");
  if (lowerLeg(c)) ids.push("rise", "inseam", "thigh", "knee");
  ids.push("hem");
  if (/开衩|开叉|\bslit\b/i.test([g.title, ...(g.garmentSpec?.localCrafts ?? []).map(x => x.label)].join(" "))) ids.push("slitLength");
  return [...ids, ...Object.keys(visuals).filter(k => !(k === "neckline" && bottom(c) || k === "sleeveShape" && sleeve === "none"))];
}

const key = value => photoKey(typeof value === "string" ? value : JSON.stringify(value));
const imageKey = s => !s ? null : photos[s] || photoKey(s.slice(s.indexOf(",")+1));
const sources = {
  designer:["设计师指定","Designer"], uploaded:["补充照片","Added photo"], reference:["参考原图","Reference photo"],
  designer_selected_generated:["设计师选定生成候选","Designer selected a generated option"],
  canvas:["画布选择","Canvas"], generated:["生成候选","Generated candidate"],
};
function sourceId(source) {
  return Object.keys(sources).find(k=>sources[k].includes(source)) ?? source;
}
function translatedSource(source,lang) {
  return Object.hasOwn(sources,source) ? sources[source][lang] : source;
}
function translatedValue(id,value,lang) {
  const opts=visuals[id];
  if (!Array.isArray(opts?.[7])) return value;
  const idx=Math.max(opts[7].indexOf(value),opts[8].indexOf(value));
  return idx<0 ? value : opts[7+lang][idx];
}
const text = s => typeof s === "string" ? s.trim().slice(0, 500) : "";
const cm = v => typeof v === "number" && v > 0 && v <= 1000;
const image = s => typeof s === "string" && (Object.hasOwn(photos,s) ||
  (s.length > 64 && /^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo|webp;base64,UklGR)/.test(s)));
const automatic = s => /^(?:ai|auto|predicted|suggested|inferred|model|guess|estimated)(?:$|[^a-z])|^(?:推测|自动|模型|猜测)/i.test(text(s));
const photo = id => id === "front" || id === "back";
const dialKey = (id, c) => id === "sleeveLength" ? "sleeve"
  : id === "length" && c === "skirt" ? "skirt" : id === "hem" && lowerLeg(c) ? "leg" : id;
function context(g) {
  const spec = g.garmentSpec ?? {};
  const profile = profileFor(g);
  const fabric = spec.fabric ?? {};
  const front = image(g.frontImage) ? g.frontImage : undefined;
  const frontKey=imageKey(front);
  const back = image(g.backImage) && imageKey(g.backImage) !== frontKey ? g.backImage : undefined;
  const base = key([g.id, profile.category, frontKey]);
  const backKey = key([imageKey(back), g.backImageSource]);
  const textile = key([fabric, spec.fabricReference, g.fabric]);
  const crafts = key(spec.localCrafts ?? []);
  function basis(id, d) {
    const zone = (sizes[id] ?? visuals[id])[0];
    const sleeve = ["shoulder","cuff","sleeve"].includes(zone) || id === "silhouette";
    const dial = spec.parametricDials?.find(x => x.measureKey === dialKey(id, profile.category));
    return key([base, id, sleeve && [profile.sleeve,g.sleeveStyle,g.sleeveCut],
      zone === "back" && backKey, sizes[id] && [spec.measurements?.baseSize, spec.measurements?.pom?.[id],dial],
      ["fabric","drape","hemMotion","color"].includes(id) && textile,
      ["detail","finish","slitLength"].includes(id) && crafts,
      ({closure:g.closure, lining:g.lining, color:g.baseColorHex, finish:g.edgeFinish,
        silhouette:[g.silhouette,spec.feel], neckline:g.neckline, waistShape:spec.feel?.fullnessRatio,
        drape:spec.fabricDrapeCompare})[id],
      d.status,d.value,d.source,d.note,d.evidence]);
  }
  return { profile, spec, fabric, front, back, basis };
}

function suggestion(g, ctx, id, en) {
  const {spec,profile,fabric} = ctx;
  if (sizes[id]) {
    const dial = spec.parametricDials?.find(x => x.measureKey === dialKey(id, profile.category));
    if (cm(dial?.valueCm)) return { value:dial.valueCm, source:text(dial.label) || (en ? "Volume control" : "量感调节") };
    const m = spec.measurements;
    if (cm(m?.pom?.[id]) && (!String(g.id).startsWith("custom-") || m.locked)) {
      return { value:m.pom[id], source:[en ? "Size chart" : "尺码表",m.baseSize].filter(Boolean).join(" ") };
    }
  }
  if (photo(id) && ctx[id]) return { evidence:ctx[id], source:id === "back" && g.backImageSource === "ai_generated"
    ? (en ? "Generated candidate" : "生成候选") : (en ? "Reference photo" : "参考原图") };
  const value = ({
    fabric: fabric.name?.[en ? "en" : "zh-CN"] || fabric.skuId,
    color: g.colorConfirmed && g.baseColorHex,
    detail: spec.localCrafts?.map(x => text(x.label)).filter(Boolean).join(" · "),
  })[id];
  return text(value) ? {value:text(value),source:en ? "Canvas" : "画布选择"} : {};
}

function validDecision(id, d, ctx) {
  if (!d || automatic(d.source) || d.evidence !== undefined && !image(d.evidence)) return false;
  if (d.status === "reopen") return !!text(d.note);
  if (d.status === "deferred") return d.value === undefined || (sizes[id] ? cm(d.value) : typeof d.value === "string");
  if (d.status !== "confirmed" || !text(d.source)) return false;
  if (sizes[id]) return cm(d.value);
  if (photo(id)) {
    const view = d.evidence || ctx[id];
    return !!view && view === ctx[id] && view !== ctx[id === "back" ? "front" : "back"];
  }
  return !!(text(d.value) || d.evidence);
}

function seal(profile, ids, ds) {
  return key([profile.category,profile.sleeve,...ids.map(id => ds[id]?.basis)]);
}
export function buildDesignIntent(g, locale="zh-CN") {
  const en = locale.startsWith("en"), lang = en ? 1 : 0;
  const state = g.designIntent ?? {}, ds = state.decisions ?? {};
  const ctx = context(g), {profile} = ctx, c = profile.category;
  const ids = required(g, profile);
  const items = ids.map(id => {
    const isSize = !!sizes[id], rule = sizes[id] ?? visuals[id];
    const d = ds[id], hint = suggestion(g,ctx,id,en);
    const hidden = g.intentSignals?.occluded?.includes(id) || (id === "back" && !ctx.back);
    const fresh = validDecision(id,d,ctx) && d.basis === ctx.basis(id,d);
    const status = d && !fresh ? "stale" : d && d.status !== "reopen" ? d.status
      : hidden ? "occluded" : hint.value || hint.evidence ? "suggested" : "missing";
    let label = rule[1+lang], action = rule[5+lang];
    if (id === "length" && bottom(c)) {
      label = c === "pants" ? (en ? "Outseam" : "裤长") : (en ? "Skirt length" : "裙长");
      action = en ? "Waistband top to hem at side seam" : "侧缝腰头上缘直量至摆边";
    }
    if (id === "hem" && lowerLeg(c)) {
      label = en ? "Leg opening" : "脚口围";
      action = en ? "Around one trouser hem" : "沿单腿脚口量一周";
    }
    const data = fresh && d.status !== "reopen"
      ? { value:d.value,source:d.source, evidence:d.evidence || (photo(id) ? ctx[id] : undefined) } : hint;
    return {id, kind:isSize ? "size" : "visual", zone:rule[0],label,reason:rule[3+lang],action,status,
      ...(isSize ? {method:action,unit:"cm"} : {options:rule[7+lang],photoRequired:photo(id)}),
      ...data, value:translatedValue(id,data.value,lang),source:translatedSource(data.source,lang),
      note:text(d?.note) || undefined};
  });
  const pending = items.filter(item => item.status !== "confirmed").length;
  const profileConfirmed = validProfile(state.profile);
  const ready = profileConfirmed && pending === 0;
  return {items,profile,profileConfirmed,pending,ready,locked:ready && state.seal === seal(profile,ids,ds),
    history:(Array.isArray(state.history) ? state.history : []).map(h=>({
      ...h, value:translatedValue(h.id,h.value,lang), source:translatedSource(h.source,lang),
    }))};
}

export function applyDesignIntent(g, patch) {
  if (!patch || !Object.keys(patch).length || Object.keys(patch).some(k => !["profile","decisions","lock"].includes(k))
    || patch.lock !== undefined && typeof patch.lock !== "boolean"
    || patch.profile !== undefined && !validProfile(patch.profile)) throw Error("Invalid design intent patch");
  const before = buildDesignIntent(g);
  if (before.locked && patch.lock !== false && (patch.profile || patch.decisions)) throw Error("Unlock before editing");
  const prior = g.designIntent ?? {};
  const decisions = {...prior.decisions}, history = Array.isArray(prior.history) ? [...prior.history] : [];
  const profile = patch.profile ?? before.profile;
  const state = {version:1,profile:patch.profile ?? prior.profile,decisions,history};
  const next = {...g,designIntent:state};
  const ctx = context(next), ids = required(next,profile);
  const at = new Date().toISOString();
  if (patch.lock === false) history.push({id:"lock",status:"unlocked",at});
  if (patch.profile) history.push({id:"profile",status:"updated",value:profile.category+" / "+profile.sleeve,at});
  for (const [id, input] of Object.entries(patch.decisions ?? {})) {
    if (!ids.includes(id) || !input || automatic(input.source)) throw Error("Invalid decision: "+id);
    const {status,value,evidence} = input;
    if (status === "reopen" && !prior.decisions?.[id]) throw Error("No previous choice");
    const source = id === "back" && g.backImageSource === "ai_generated" && status === "confirmed"
      ? "designer_selected_generated" : sourceId(text(input.source)) || "designer";
    const d = {status, value:typeof value === "string" ? text(value) : value, evidence, source, note:text(input.note)};
    if (!validDecision(id,d,ctx)) throw Error("Check measurement or evidence: "+id);
    decisions[id] = {...d,basis:ctx.basis(id,d)};
    history.push({id,status,value:d.value,source,note:d.note,at,...(evidence ? {evidenceKey:key(evidence)} : {})});
  }
  if (patch.lock) {
    if (!buildDesignIntent(next).ready) throw Error("Resolve all pending items before locking");
    state.seal = seal(profile,ids,decisions);
    history.push({id:"lock",status:"locked",at});
  }
  return next;
}
