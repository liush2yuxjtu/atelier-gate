import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDesignIntent as apply, buildDesignIntent as report } from "../../../../shared/design-intent.mjs";
import { CONFIRMED_GARMENT as base, PNG_URL } from "./fixtures.mjs";

const item = (g,id) => report(g).items.find(x=>x.id===id);
const profile = {category:"dress",sleeve:"puff"};
const change = (g,id,d) => apply(g,{decisions:{[id]:d}});
const confirm = value => ({status:"confirmed",value,source:"designer"});

function complete(g) {
  const decisions = Object.fromEntries(report(g).items.map(i=>[i.id,confirm(i.kind==="size" ? 65 : "Studio reference")]));
  return apply(g,{decisions,lock:true});
}

test("structure changes review coverage and prevents carrying over unrelated sleeve decisions",()=>{
  const g = apply({...base, title:"开衩连衣裙"},{profile});
  assert.ok(item(g,"puffHeight") && item(g,"slitLength"));
  const recorded = change(change(g,"waist",confirm(93)),"cuff",confirm(26));
  const bell = apply(recorded,{profile:{category:"dress",sleeve:"flare"}});
  assert.equal(item(bell,"puffHeight"),undefined);
  assert.equal(item(bell,"cuff").status,"stale");
  assert.equal(item(bell,"waist").status,"confirmed");
  const pants = apply(bell,{profile:{category:"pants",sleeve:"none"}});
  assert.equal(item(pants,"cuff"),undefined);
  assert.ok(item(pants,"rise") && item(pants,"inseam"));
  assert.equal(item(pants,"neckWidth"),undefined);
  assert.equal(item(pants,"waist").status,"stale");
  assert.equal(item(pants,"hem").label,"脚口围");
  assert.throws(()=>apply(g,{profile:{category:"pants",sleeve:"regular"}}));
  assert.throws(()=>change(pants,"cuff",confirm(35)));
});

test("one revision survives serialization, translation, history and only invalidates affected decisions",()=>{
  const g = apply({...base,garmentSpec:{parametricDials:[{measureKey:"waist",valueCm:93,group:"dresses",status:"confirmed"}]}},{profile});
  assert.equal(item(g,"waist").status,"suggested");
  assert.equal(item(g,"waist").value,93);
  const locked = JSON.parse(JSON.stringify(complete(g)));
  assert.ok(report(locked,"en").locked);
  assert.equal(report(g).locked,false);
  assert.throws(()=>change(locked,"waist",confirm(97)));
  for (const [mod,id] of [
    [{garmentSpec:{parametricDials:[{measureKey:"waist",valueCm:99}]}},"waist"],
    [{fabric:"denim"},"drape"],[{backImage:PNG_URL},"back"],[{closure:"invisible_zip"},"closure"],
  ]) {
    const changed={...locked,...mod};
    assert.ok(!report(changed).locked);
    assert.equal(item(changed,id).status,"stale");
    assert.equal(item(changed,"chest").status,"confirmed");
  }
  assert.equal(report({...locked,frontImage:PNG_URL}).pending,report(locked).items.length);
  assert.equal(report({...locked,designIntent:{...locked.designIntent,seal:"fake",locked:true}}).locked,false);
  const unlocked=apply(locked,{lock:false});
  const returned=change(unlocked,"waist",{status:"reopen",note:"Check waist ease"});
  assert.equal(report(returned).pending,1);
  assert.throws(()=>apply(returned,{lock:true}));
  const deferred=change(returned,"waist",{status:"deferred",note:"First toile"});
  assert.equal(report(deferred).ready,false);
  const final=apply(change(deferred,"waist",confirm(81)),{lock:true});
  assert.equal(report(final).locked,true);
  assert.ok(report(final).history.some(h=>h.note==="Check waist ease"));
  assert.equal(item(final,"waist").value,81);
});

test("images, occlusion and estimates never silently substitute for decisions",()=>{
  const g = {...base,id:"custom-1",title:"Uploaded",backImage:base.frontImage,
    garmentSpec:{measurements:{locked:false,pom:{waist:76}}},
    intentSignals:{category:"top",sleeve:"puff",occluded:["neckline"]}};
  assert.equal(report(g).profileConfirmed,false);
  assert.equal(item(g,"waist").value,undefined);
  assert.equal(item(g,"neckline").status,"occluded");
  assert.equal(item(g,"back").status,"occluded");
  assert.throws(()=>change(g,"back",confirm("copy")));
  assert.throws(()=>change(g,"front",{...confirm("ok"),evidence:"https://example.invalid/m.png"}));
  for (const value of [NaN,-1,0,Infinity,"93",null]) assert.throws(()=>change(g,"waist",confirm(value)));
  for (const source of ["AI","AI_suggested","inferred","模型推测"]) {
    assert.throws(()=>change(g,"waist",{...confirm(93),source}));
  }
  const generated={...g,backImage:base.backImage,backImageSource:"ai_generated"};
  assert.equal(item(generated,"back").status,"suggested");
  const accepted=change(generated,"back",confirm("Selected"));
  assert.match(item(accepted,"back").source,/生成候选/);
  assert.equal(item(accepted,"back").status,"confirmed");
  assert.equal(report(accepted).profileConfirmed,false);
  assert.equal(report(accepted).history.some(h=>h.id==="profile"),false);
  const selected=apply(accepted,{profile:{category:"top",sleeve:"puff"}});
  assert.equal(report({...selected,intentSignals:{category:"pants"}}).profile.category,"top");
});

test("catalog images and byte-identical uploads cannot fill opposite views", async()=>{
  const {execFileSync}=await import("node:child_process");
  const {readFileSync}=await import("node:fs");
  const {default:index}=await import("../../../../shared/intent-photos.mjs");
  execFileSync(process.execPath,["scripts/index-intent-photos.mjs","--check"]);
  for (const path of Object.keys(index)) {
    const bytes=readFileSync("public"+path);
    const {identifyRasterImage}=await import("../../../../server/images.mjs");
    const data="data:"+identifyRasterImage(bytes).mime+";base64,"+bytes.toString("base64");
    for (const [frontImage,backImage] of [[path,data],[data,path]]) {
      const g={...base,frontImage,backImage};
      assert.equal(item(g,"back").status,"occluded");
      assert.throws(()=>change(g,"back",confirm("same photo")));
    }
  }
});

test("profile confirmation is separate from the first measurement and survives a language change",()=>{
  const g=change(base,"waist",{status:"deferred",note:"Check toile"});
  assert.equal(report(g).profileConfirmed,false);
  assert.equal(report(g).history.length,1);
  const z=change(change(g,"waist",{...confirm(93),source:"设计师指定"}),"neckline",{...confirm("圆领"),source:"补充照片"});
  const en=report(z,"en");
  assert.equal(en.items.find(i=>i.id==="waist").source,"Designer");
  assert.equal(en.items.find(i=>i.id==="neckline").source,"Added photo");
  assert.equal(en.items.find(i=>i.id==="neckline").value,"Crew");
  assert.equal(en.history.at(-1).value,"Crew");
  assert.equal(item(z,"neckline").value,"圆领");
  const all=Object.fromEntries(report(z).items.map(i=>[i.id,confirm(i.kind==="size"?70:"Studio")]));
  assert.throws(()=>apply(z,{decisions:all,lock:true}));
  assert.ok(report(apply(z,{profile,decisions:all})).profileConfirmed);
});
