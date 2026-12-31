import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, Download, History, Lock, Upload, X } from "lucide-react";
import { intentDrawing } from "../../../shared/intent-drawing.mjs";
import type { Decision, IntentItem, IntentPatch, IntentReport, Profile } from "../../../shared/design-intent.mjs";
import type { GarmentPackage } from "../../lib/types";
import { useI18n } from "../../lib/i18n";
import { intentCopy } from "../../lib/i18n/slices/designIntent";
import { IntentReference } from "../elements/IntentReference";
import type { Step, ViewSet } from "./roadState";
import { readUpload } from "./RoadMedia";
import "../../styles/intent-review.css";

type Props = {
  garment: GarmentPackage;
  report: IntentReport;
  views?: ViewSet;
  change: (patch:IntentPatch) => IntentReport;
  navigate: (step:Step) => void;
};
const categories: Profile["category"][] = ["dress","top","shirt","skirt","pants","outerwear","jumpsuit"];
const sleeves: Profile["sleeve"][] = ["none","regular","puff","flare"];
const bottom = (c:string) => c === "pants" || c === "skirt";
const pending = (item:IntentItem) => item.status !== "confirmed";
const dest = (id:string) => ["fabric","drape","color"].includes(id) ? "fabric"
  : ["detail","finish","lining","closure"].includes(id) ? "details" : "views";

function save(garment:GarmentPackage,locale:string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({garment,locale})],{type:"application/json"}));
  a.download = garment.title + ".json";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href),10000);
}

export function IntentReview(props:Props) {
  const {garment, report, change} = props;
  const {locale} = useI18n();
  const w = intentCopy(locale);
  const {profile, items, history, locked} = report;
  const [active,setActive] = useState("");
  const [kind,filter] = useState<"size"|"visual">("size");
  const [only,restrict] = useState(false);
  const [log,showLog] = useState(false);
  const [compact,edit] = useState(false);
  const [original,showOriginal] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = items.filter(i=>i.kind === kind && (!only || pending(i)));
  const item = list.find(i=>i.id===active) ?? list.find(pending) ?? list[0] ?? items.find(pending) ?? items[0];
  const number = (i:IntentItem) => items.indexOf(i)+1;
  const drawing = useMemo(()=>intentDrawing(report,item.id,locale),[report,item.id,locale]);
  function select(i:IntentItem) {
    if (!pending(i) || kind !== i.kind) restrict(false);
    filter(i.kind);
    setActive(i.id);
    showLog(false);
    edit(true);
  }
  useEffect(()=>{
    const row = ref.current?.querySelector<HTMLElement>("[aria-current=true]");
    if (row && ref.current) {
      const el = ref.current;
      if (row.offsetTop < el.scrollTop || row.offsetTop+row.offsetHeight > el.scrollTop+el.clientHeight)
        el.scrollTop = row.offsetTop - el.clientHeight/3;
    }
  },[item.id,log,compact,only]);
  function decide(d:Decision) {
    const r = change({decisions:{[item.id]:d}});
    if (d.status === "reopen") { restrict(false); return; }
    const index = number(item);
    const order = r.items.slice(index).concat(r.items.slice(0,index-1));
    const next = order.find(i=>pending(i) && i.status !== "deferred") ?? order.find(pending);
    if (next) select(next);
    else { restrict(false); edit(false); }
  }
  const title = locked ? w.unlock : w.lock;
  return <div className="fc-media fc-media-panel intent-panel" onPointerDown={e=>e.stopPropagation()}>
    <section className="intent-body" data-compact={compact && !log} data-log={log}>
      <header>
        <div className="intent-progress"><strong>{w.title}</strong><span>{items.length-report.pending} / {items.length}</span>
          <progress max={items.length} value={items.length-report.pending} aria-label={w.accepted}/></div>
        <div className="intent-profile" title={!report.profileConfirmed ? w.profile : garment.title}>
          <select disabled={locked} aria-label={w.category} data-intent-category value={profile.category} onChange={e=>{
            const category=e.target.value as Profile["category"];
            change({profile:{category,sleeve:bottom(category) ? "none" : profile.sleeve}});
          }}>{categories.map(k=><option value={k} key={k}>{w[k]}</option>)}</select>
          {!bottom(profile.category) && <select disabled={locked} aria-label={w.sleeve} data-intent-sleeve value={profile.sleeve}
            onChange={e=>change({profile:{...profile,sleeve:e.target.value as Profile["sleeve"]}})}>
            {sleeves.map(k=><option value={k} key={k}>{w[k]}</option>)}</select>}
        </div>
        <button title={w.history} aria-label={w.history} aria-pressed={log} data-intent-log onClick={()=>showLog(!log)}><History size={18}/></button>
      </header>
      <div className="intent-grid">
        <aside className="intent-index">
          <nav>{(["size","visual"] as const).map(k=><button key={k} data-intent-filter={k} aria-pressed={!log && kind===k}
            onClick={()=>{filter(k);showLog(false);restrict(false);setActive("");}}>{w[k]} <b>{items.filter(i=>i.kind===k && pending(i)).length}</b></button>)}</nav>
          {!log && <label className="intent-filter"><input type="checkbox" checked={only} onChange={e=>restrict(e.target.checked)}/>{w.pending}</label>}
          <div ref={ref} className="intent-scroll" data-scroll-list="true">
            {log ? <>
              {history.length===0 && <p>{w.empty}</p>}
              {history.slice().reverse().map((h,n)=>{
                const row=items.find(i=>i.id===h.id);
                return <div key={n} className="intent-event">
                  <small>{new Date(h.at).toLocaleString(locale)}</small>
                  <div>{row?.label ?? (h.id==="profile" ? w.category : h.id==="lock" ? "" : h.id)} {Object.hasOwn(w,h.status) ? w[h.status as keyof typeof w] : h.status}</div>
                  <span>{h.id==="profile" ? String(h.value).split(" / ").map(k=>Object.hasOwn(w,k)?w[k as keyof typeof w]:k).join(" · ") : h.value} {h.note}</span>
                </div>;
              })}
            </> : list.map(i=><button key={i.id} className="intent-row" data-item={i.id} data-status={i.status}
              aria-current={item.id===i.id} onClick={()=>select(i)}>
              <b>{number(i)}</b><span>{i.label}</span><small>{i.kind==="size" && i.value ? i.value+" cm" : w[i.status]}</small>
              {pending(i) ? <i title={w[i.status]}/> : <Check size={14}/>}
            </button>)}
            {!log && !list.length && <p>{w.accepted}</p>}
          </div>
        </aside>
        <div className="intent-art">
          <button className="intent-back" onClick={()=>edit(false)}><ChevronLeft size={16}/>{w.back}</button>
          {original && garment.frontImage ? <img src={garment.frontImage} alt={garment.title}/> :
            <div className="intent-svg" data-layer={item.kind} onClick={e=>{
              const id=(e.target as Element).closest("[data-intent-id]")?.getAttribute("data-intent-id");
              const picked=items.find(i=>i.id===id);
              if (picked) select(picked);
            }} dangerouslySetInnerHTML={{__html:drawing}}/>}
          {garment.frontImage && <button className="intent-toggle" onClick={()=>showOriginal(!original)}>{original?w.diagram:w.photo}</button>}
        </div>
        <Editor {...props} key={[item.id,profile.category,profile.sleeve,history.length,item.status,item.value,locale,item.evidence?.length].join("-")}
          item={item} index={number(item)} decide={decide}/>
      </div>
      <footer>
        <button aria-label={w.export} title={w.export} data-intent-save onClick={()=>save(garment,locale)}><Download size={16}/>{report.profileConfirmed && <span>{w.export}</span>}</button>
        <small>{locked?w.saved:!report.profileConfirmed?w.profile:w.wait}</small>
        {!report.profileConfirmed && <button data-confirm-profile onClick={()=>change({profile})}><Check size={14}/>{w.confirmProfile}</button>}
        <button className="intent-primary" data-intent-lock disabled={!report.ready} onClick={()=>change({lock:!locked})}>
          <Lock size={14}/>{title}</button>
      </footer>
    </section>
  </div>;
}

function Editor({item,index,report,views,garment,navigate,decide}:Props & {
  item:IntentItem; index:number; decide:(d:Decision)=>void;
}) {
  const {locale} = useI18n();
  const w=intentCopy(locale);
  const [value,setValue]=useState(String(item.value ?? ""));
  const [note,annotate]=useState(item.status==="confirmed" ? "" : item.note ?? "");
  const [source,setSource]=useState(item.source ?? "");
  const [evidence,attach]=useState(item.evidence);
  const [error,fail]=useState("");
  const [reading,setReading]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const size=item.kind==="size";
  const confirmed=item.status==="confirmed";
  const disabled=report.locked || confirmed;
  const target=item.id==="front"?"photo":size?"volume":dest(item.id);
  const candidates = Object.entries(views?.options ?? {}).filter(([id])=>item.id==="back" ? id==="back" : id!=="back")
    .flatMap(([,options])=>options ?? []).filter(o=>o.status!=="rejected" && o.imageUrl.startsWith("data:image/"));
  const previous=report.history.slice().reverse().find(h=>h.id===item.id && h.status==="confirmed");
  const valid=size ? +value>0 && +value<=1000 : item.photoRequired ? !!evidence : !!(value.trim() || evidence);
  const current = item.id==="front" ? garment.frontImage : item.id==="back" ? garment.backImage : null;
  function submit(status: Decision["status"]) {
    if (status==="reopen" && !note.trim()) {fail(w.why);return;}
    try {
      const generated = evidence && (candidates.some(o=>o.imageUrl===evidence) || (item.id==="back" && garment.backImageSource==="ai_generated" && current===evidence));
      const selected = generated ? w.generatedPick : source || w.designer;
      decide({status,source:selected,note:note.trim(),value:value.trim() ? (size ? +value : value.trim()) : undefined,
        evidence:evidence && evidence!==current ? evidence : undefined});
      fail("");
    } catch (e) { fail(e instanceof Error && e.message==="Missing editable views" ? w.fixViews : w.invalid); }
  }
  return <section className="intent-editor" data-edit={item.id}>
    <div className="intent-scroll" data-scroll-list="true">
      <div className="intent-kicker">{w[item.kind]} · {index}<span data-status={item.status}>{w[item.status]}</span></div>
      <h2>{item.label}</h2><p>{item.reason}</p><p>{item.action}</p>
      {item.status==="stale" && previous && <p>{w.change} · {previous.value} {previous.note}</p>}
      {size ? <>
        <label className="intent-cm"><input type="number" min="0.1" max="1000" step="0.1" inputMode="decimal" placeholder="—"
          aria-label={item.label} value={value} disabled={disabled} onChange={e=>{setValue(e.target.value);setSource(w.designer);}}/>cm</label>
        {!disabled && <IntentReference id={item.id} category={report.profile.category} value={value?+value:undefined}
          onPick={(cm,ref)=>{setValue(String(cm));setSource(ref);}}/>}
      </> : <>
        {evidence && <img className="intent-proof" src={evidence} alt={item.label}/>}
        {!disabled && <div className="intent-options">{item.options?.map(opt=><button key={opt} aria-pressed={value===opt}
          onClick={()=>{setValue(opt);setSource(w.designer);}}>{opt}</button>)}</div>}
        {!item.photoRequired && <input className="intent-field" value={value} maxLength={500} aria-label={item.label} placeholder={w.choose}
          disabled={disabled} onChange={e=>{setValue(e.target.value);setSource(w.designer);}}/>}
      </>}
      {!disabled && <div className="intent-evidence">
        <input hidden ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
          const f=e.target.files?.[0]; if(!f) return;
          e.target.value="";setReading(true);
          try {const url=await readUpload(f);attach(url);setSource(w.uploaded);fail("");}
          catch {fail(w.invalid);} finally {setReading(false);}
        }}/>
        {item.id!=="front" && <button data-intent-upload onClick={()=>file.current?.click()}><Upload size={14}/>{w.evidence}</button>}
        {evidence && evidence!==current && <button aria-label={w.remove} onClick={()=>{attach(item.evidence);setSource(item.source??"");}}><X size={14}/></button>}
        <button onClick={()=>navigate(target)}>{w[target]} ↗</button>
      </div>}
      {size && evidence && <img className="intent-proof" src={evidence} alt={item.label}/>}
      {!disabled && !size && item.id!=="front" && candidates.length>0 && <div className="intent-candidates">{w.generated}
        {candidates.map(o=><button key={o.id} onClick={()=>{attach(o.imageUrl);setSource(w.generatedPick);}}><img alt={o.focusLabel} src={o.imageUrl}/></button>)}
      </div>}
      {source && <small className="intent-source">{w.source} · {source==="designer"?w.designer:source}</small>}
      {!report.locked && <input className="intent-field" aria-label={w.note} maxLength={500} placeholder={w.note}
        value={note} onChange={e=>annotate(e.target.value)}/>}
      {confirmed && item.note && <p>{item.note}</p>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!report.locked && <div className="intent-actions">
      {confirmed ? <button data-decide="reopen" onClick={()=>submit("reopen")}>{w.reopen}</button> :
        <><button data-decide="deferred" disabled={reading} onClick={()=>submit("deferred")}>{w.defer}</button>
        <button className="intent-primary" data-decide="confirmed" disabled={reading||!valid} onClick={()=>submit("confirmed")}><Check size={16}/>{w.confirm}</button></>}
    </div>}
  </section>;
}
