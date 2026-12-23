import { addEntry, cardPNGs, changePhase, entryPath, newUnit, previewDraft, removeEntry, setFaction } from "./editor.mjs";
import { fieldLimit, hasName, validateProject } from "./model.mjs";
import {describe,library,render,thumbnail} from "./browser.mjs";
import { dataURL, draftInfo, format, packLibrary, presetKey } from "./library.mjs";
import { initLibraryTools } from "./library-dialog.mjs";
import { autosave, openStorage } from "./storage.mjs";
import { initPrintSheets } from "./print-dialog.mjs";
import { active, applying, choices, choose, clearChoices, moveToFront, phases, previewFace, setFront, setMode } from "./loadout.mjs";
const $ = selector => document.querySelector(selector);
const make = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
};
const button = (text, action) => {
  const el = make("button", "", text);
  el.onclick = action;
  return el;
};
const download = (url, name) => {
  const link = make("a");
  link.href = url;
  link.download = name;
  link.click();
};
const downloadBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
function error(message) {
  $("#error").hidden = !message;
  $("#error").textContent = message || "";
}
const units = [], drafts = [], selected = new Map();
let saves, inspectLibrary;
let presets, index = 0, face = "unit", tab = "Details";
let previewBoxes = {}, previewDraftRef, previewFaceRef, invalidFields = new Set();
let generation = 0, timer, previewURL, modalURL, smallFields = [];
const current = () => drafts[index];
const fresh = i => structuredClone(units[i].card);
const slug = () => current().name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "unit";
const changed = i => {
  const a = drafts[i], b = units[i].card;
  return a.image !== b.image || JSON.stringify({...a, image:undefined}) !== JSON.stringify({...b, image:undefined});
};
const lookup = (obj,key) => key.split(".").reduce((o,k)=>o?.[k],obj);
const display = value => Array.isArray(value) ? value.join(", ") : String(value ?? "");
const title = name => name===name.toUpperCase() ? name.toLowerCase().replace(/(^|[ (])\w/g,m=>m.toUpperCase()) : name;
const draftName = name => hasName(name) ? name.trim() : "Untitled unit";
const initials = name => draftName(name).split(/\s+/).slice(0,3).map(w=>Array.from(w)[0]).join("").toUpperCase();
function labelDraft(control, name) {
  const text = draftName(name);
  control.title = text;
  control.setAttribute("aria-label", text);
  control.querySelector(".draftName").textContent = title(text);
}
function labelInspector(name) {
  const text = draftName(name);
  $("#title").textContent = title(text);
  $("#title").title = text;
  $("#preview").alt = title(text)+" · "+face;
}
function portrait(name,src) {
  if (!src) return make("span","initials",initials(name));
  const img=make("img");
  img.alt="";
  img.src=src;
  img.style.objectPosition="50% 37%";
  return img;
}
function status(text, warn=false) {
  $("#status").classList.toggle("warn",warn);
  $("#status").textContent = text;
  $("#status").title = text;
}
function markField(input) {
  input.classList.toggle("small",smallFields.includes(input.dataset.key));
  input.setAttribute("aria-invalid",String(invalidFields.has(input.dataset.key)));
}
function update(delay=0, { edited=true, persist=true }={}) {
  if (edited) units[index].updatedAt = Date.now();
  if (persist) saves?.schedule();
  const id = ++generation;
  clearTimeout(timer);
  error();
  $("#pngFiles").replaceChildren();
  status("Rendering…");
  const modified = changed(index);
  $("#roster").children[index].classList.toggle("edited",modified);
  $("#closeDraft").disabled = drafts.length === 1 && units[0].blank && !modified;
  timer = setTimeout(async () => {
    let url;
    try {
      const {card,missing} = previewDraft(current());
      const {blob,small,boxes,empty} = await render({card,face});
      if (id!==generation) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (id!==generation) return URL.revokeObjectURL(url);
      $("#preview").src = url;
      $("#preview").hidden = false;
      $("#previewUnavailable").hidden = true;
      previewDraftRef = current();
      previewFaceRef = face;
      $("#emptyFace").hidden = !empty;
      if (previewURL) URL.revokeObjectURL(previewURL);
      previewURL = url;
      url = undefined;
      previewBoxes = boxes;
      const focused = document.activeElement?.dataset.key;
      if (focused) showFocus({key:focused});
      smallFields = small;
      invalidFields = new Set(missing.keys());
      document.querySelectorAll("[data-key]").forEach(markField);
      if (missing.size) {
        const kind = missing.values().next().value;
        status("Enter " + (kind==="ability" ? "an " : "a ") + kind + " name before exporting.",true);
      } else if (small.length) {
        const labels = [...new Set(small.map(key=>key.split(".").pop()))];
        status("Text scaled down · "+labels.join(", "),true);
      } else status(changed(index) ? "Edited "+face : "Ready to export");
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      if (id===generation) {
        const sameView = previewDraftRef === current() && previewFaceRef === face;
        $("#preview").hidden = !sameView;
        $("#previewUnavailable").hidden = sameView;
        $("#emptyFace").hidden = true;
        previewBoxes = {};
        showFocus(null);
        smallFields = [];
        invalidFields = new Set(e.field ? [e.field] : []);
        document.querySelectorAll("[data-key]").forEach(markField);
        error(e.message);
        status(sameView ? "Showing last valid preview" : "Preview unavailable",true);
      }
    }
  },delay);
}
function showFocus(field) {
  const box = $("#focusBox");
  const coords = field && previewBoxes[field.key];
  box.hidden = !coords;
  if (!coords) return;
  const [l,t,r,b] = coords;
  box.style.left = (l-1)/459.213*100+"%";
  box.style.top = (t-1)/303.307*100+"%";
  box.style.width = (r-l+2)/459.213*100+"%";
  box.style.height = (b-t+2)/303.307*100+"%";
}
function addField(group, field) {
  const {key,label} = field;
  const raw = lookup(current(),key);
  const value = display(raw);
  if (key==="faction") return factionPicker(group);
  const multiline = ["Rules","Order","Keywords","Combat tags"].includes(label);
  const size = ["Shield","Speed","Armour","Evade","Range","Target","RoA","Hit","S Dice","Damage"].includes(label)
      ? "third" : ["Hit points","Size","Models","Supply","Cost","Type","Army slot","Base size"].includes(label)
      ? "half" : "";
  const wrap = make("label",size,label);
  const input = make(key==="combat" ? "select" : multiline?"textarea":"input");
  if (key==="combat") {
    input.add(new Option("None",""));
    for(let i=1; i<=5; i++)input.add(new Option(String(i),String(i)));
  } else input.maxLength=fieldLimit(key);
  if (multiline) input.rows = Math.max(2,Math.min(9,Math.ceil(value.length/37)));
  input.value = value;
  input.dataset.key = key;
  markField(input);
  const list = Array.isArray(raw) || key.endsWith(".aliases");
  if (list) input.placeholder = "Separate with commas";
  if (label==="Replaces") input.placeholder = "Base weapon in this phase";
  if (label==="Cost") input.placeholder = ({TERRAN:"1 CP",PROTOSS:"1 PE",ZERG:"1 BM"})[current().faction.toUpperCase()] || "Optional";
  input.autocomplete = "off";
  input.spellcheck = false;
  const style = () => input.classList.toggle("changed",input.value!==display(lookup(units[index].card,key)));
  style();
  input.onfocus = () => {
    showFocus(field);
    if(input.value==="-" || (key==="name" && input.value==="NEW UNIT"))input.select();
  };
  input.onblur = () => showFocus(null);
  const edit = () => {
    const parts=key.split(".");
    const leaf=parts.pop();
    const obj=parts.reduce((o,k)=>o[k],current());
    obj[leaf] = list ? input.value.split(",").map(s=>s.trim()).filter(Boolean)
      : key==="combat" ? (input.value ? Number(input.value) : null)
      : input.value;
    if (key==="name") {
      labelInspector(input.value);
      labelDraft($("#roster").children[index],input.value);
      for(const el of document.querySelectorAll('.art .initials,#roster [aria-pressed="true"] .initials'))el.textContent=initials(input.value);
    }
    style();
    update(220);
  };
  if (key==="combat") input.onchange = edit;
  else input.oninput = edit;
  wrap.append(input);
  group.append(wrap);
}
function addArt(group) {
  const row = make("div","art");
  const src = current().image || units[index].thumb;
  const thumb = portrait(current().name,src);
  const tools = make("div");
  tools.append(button(src?"Change portrait":"Add portrait",()=>$("#portraitFile").click()));
  if (current().image) {
    tools.append(button(units[index].thumb?"Restore":"Remove",()=>{
      delete current().image;
      delete current().crop;
      refresh();
    }));
  }
  tools.append(make("span", "", "Shared by both sides"));
  row.append(thumb,tools);
  group.append(row);
  if (!current().image) return;
  const crop = current().crop || [50,50,1];
  ["Horizontal","Vertical","Zoom"].forEach((name,i)=>{
    const label = make("label","third",name);
    const input = make("input");
    input.type = "range";
    input.min = i===2 ? 1 : 0;
    input.max = i===2 ? 4 : 100;
    input.step = i===2 ? .05 : 1;
    input.value = crop[i];
    input.oninput = () => {
      current().crop = crop;
      crop[i] = input.valueAsNumber;
      update(140);
    };
    label.append(input);
    group.append(label);
  });
}
function loadoutPanel(panel, card, rows) {
  const enabled = active(card);
  const apply = applying(card);
  const front = moveToFront(card);
  const count = rows.filter(r => r.item.selected).length;
  const weapons = rows.some(r => r.weapon);
  const controls = make("section", "loadout");
  panel.append(controls);

  function change(key, preferredFace = face) {
    const offset = panel.scrollTop;
    face = preferredFace;
    refresh();
    panel.scrollTop = offset;
    panel.querySelector('[data-choice="'+key+'"]')?.focus({preventScroll:true});
  }
  const mode = make("div", "switch");
  mode.setAttribute("role","group");
  mode.setAttribute("aria-label","Cards to preview and export");
  for (const [label, useSelection] of [["All",false],["Selected · "+count,true]]) {
    const toggle = button(label, () => {
      setMode(card, useSelection);
      change(label.split(" ")[0], useSelection && front ? "unit" : face);
    });
    toggle.dataset.choice = label.split(" ")[0];
    toggle.setAttribute("aria-pressed", enabled === useSelection);
    mode.append(toggle);
  }
  const clear = button("Clear", () => {
    clearChoices(card);
    change("Selected", previewFace(card));
  });
  clear.disabled = count === 0;
  const header = make("div", "selectionHeader");
  header.append(mode, clear);
  controls.append(header);
  const help = !enabled
    ? "Showing all upgrades. Pick an upgrade to start a loadout."
    : front ? "Checked weapons and abilities appear on the unit face, grouped by phase."
    : !count ? "No upgrades selected. The upgrade face is empty."
    : "Only checked items appear on the upgrade face.";
  controls.append(make("p", "selectionHelp", help));
  const placement = make("label", "weaponOption");
  const move = make("input");
  move.type = "checkbox";
  move.dataset.choice = "front";
  move.checked = front;
  move.onchange = () => {
    setFront(card, move.checked);
    change("front", previewFace(card));
  };
  placement.append(move, "Move selected upgrades to front");
  controls.append(placement);
  if (weapons && !front) {
    const label = make("label", "weaponOption");
    const box = make("input");
    box.type = "checkbox";
    box.dataset.choice = "apply";
    box.checked = apply;
    box.onchange = () => {
      card.loadout = { ...card.loadout, enabled: enabled || count > 0, applyWeapons: box.checked };
      change("apply", "unit");
    };
    label.append(box, "Apply selected weapons to unit face");
    controls.append(label);
  }

  let previous;
  rows.forEach((row, i) => {
    const {phase, item, weapon, target, specialist} = row;
    if (previous !== phase) {
      const name = phase.phase;
      controls.append(make("h3", "eyebrow", /phase$/i.test(name) ? name : name+" phase"));
      previous = phase;
    }
    const label = make("label", "upgradeChoice");
    const box = make("input");
    box.type = "checkbox";
    box.checked = !!item.selected;
    box.dataset.choice = i;
    box.onchange = () => {
      choose(card, row, box.checked);
      change(i, previewFace(card, row));
    };
    const copy = make("span");
    const name = make("strong", "", hasName(item.name) ? item.name : weapon ? "Untitled weapon" : "Untitled ability");
    let detail;
    if (specialist) {
      const replaced = rows.some(r=>r.target===target && !r.specialist && r.item.selected);
      detail = target && !replaced ? "Specialist · Keeps "+target.name+" listed" : "Specialist · Adds a weapon";
    } else if (weapon) {
      detail = item.replaces ? "Replaces "+(target?.name || item.replaces) : "Adds a weapon";
      if (target && rows.some(r=>r !== row && !r.specialist && r.target === target)) detail += " · Choose one";
    } else {
      detail = [title(item.type),item.cost].filter(v => v !== "" && v != null).join(" · ");
      label.title = item.text;
    }
    copy.append(name, make("span", "upgradeDetail", detail));
    label.append(box, copy);
    controls.append(label);
  });
}
function focusField(path) {
  const field = document.querySelector('[data-key="'+path+'"]');
  field?.focus();
  field?.select?.();
}
function factionPicker(group) {
  const card=current();
  const wrap=make("label","","Faction");
  const picker=make("select");
  picker.dataset.key="faction";
  markField(picker);
  const races=["TERRAN","ZERG","PROTOSS"];
  if(!races.includes(card.faction.toUpperCase()))races.push(card.faction);
  for(const race of races)picker.add(new Option(title(race),race));
  picker.add(new Option("Custom…",""));
  picker.value=races.find(race=>race.toUpperCase()===card.faction.toUpperCase());
  picker.onfocus=()=>showFocus({key:"faction"});
  picker.onblur=()=>showFocus(null);
  picker.onchange=()=>{
    const value=picker.value || prompt("Faction name")?.trim();
    if(value && hasName(value) && value.length<=fieldLimit("faction"))setFaction(card,value);
    refresh();
    if(value?.length>fieldLimit("faction"))error("Use up to 100 characters for the faction.");
  };
  wrap.append(picker);
  group.append(wrap);
}
function insertEntry(kind) {
  try {
    const entry=addEntry(current(),face,kind);
    tab=kind==="abilities"?"Abilities":"Weapons";
    refresh();
    focusField(entryPath(current(),entry)+".name");
  } catch(e){error(e.message)}
}
function entryControls(group,entry) {
  const card=current();
  const {side,phase,kind,item}=entry;
  const list=phase[kind], i=list.indexOf(item);
  const controls=make("div","entryControls");
  const picker=make("select");
  picker.setAttribute("aria-label","Phase for "+item.name);
  const panels=card[side];
  const names=panels.map(p=>p.phase.toLowerCase());
  const options=[...panels,...phases.filter(name=>!names.includes(name.toLowerCase()))];
  for(const [n,option] of options.entries()){
    const name=typeof option==="string"?option:option.phase;
    const repeated=names.indexOf(name.toLowerCase())!==names.lastIndexOf(name.toLowerCase());
    const label=/phase$/i.test(name)?name:name+" phase";
    picker.add(new Option(label+(repeated?" · "+(n+1):""),n));
  }
  picker.value=panels.indexOf(phase);
  picker.add(new Option("New phase…","new"));
  picker.onchange=()=>{
    const target=picker.value==="new"?prompt("Phase name")?.trim():options[Number(picker.value)];
    picker.value=panels.indexOf(phase);
    if(!target || (typeof target==="string" && !hasName(target)))return;
    if(typeof target==="string" && target.length>fieldLimit("phase"))return error("Use up to 100 characters for the phase.");
    try {
      const moved=changePhase(card,entry,target);
      refresh();
      focusField(entryPath(card,moved)+".name");
    }catch(e){error(e.message)}
  };
  controls.append(picker);
  if(list.length>1){
    for(const [label,delta] of [["↑",-1],["↓",1]]){
      const order=button(label,()=>{
        list.splice(i,1);
        list.splice(i+delta,0,item);
        refresh();
        focusField(entryPath(card,entry)+".name");
      });
      order.setAttribute("aria-label","Move "+item.name+(delta<0?" up":" down"));
      order.disabled=!list[i+delta];
      controls.append(order);
    }
  }
  const remove=button("Remove",()=>{
    if(!confirm("Remove "+item.name+" from this draft?")) return;
    removeEntry(card,entry);
    refresh();
  });
  controls.append(remove);
  group.append(controls);
}
function inspector(){
  showFocus(null);
  const card=current();
  const rows=choices(card);
  const count=rows.filter(r=>r.item.selected).length;
  labelInspector(card.name);
  $("#sideLabel").textContent=face+" face"+(active(card)?" · "+count+" selected":"");
  $("#originalArt").hidden=!units[index].thumb;
  const tabs=["Details","Abilities","Weapons"];
  if(rows.length)tabs.push("Loadout");
  if(!tabs.includes(tab))tab="Details";
  $("#tabs").replaceChildren();
  for(const name of tabs){
    const control=button(name,()=>{tab=name;inspector()});
    control.setAttribute("aria-pressed",name===tab);
    $("#tabs").append(control);
  }
  const panel=$("#fields");
  panel.replaceChildren();
  panel.scrollTop=0;
  const group=(heading="")=>{
    const el=make("section","group");
    if(heading)el.append(make("h3","",heading));
    panel.append(el);
    return el;
  };
  const fields=(section,prefix,labels)=>{
    for(const [key,label] of Object.entries(labels))addField(section,{key:prefix+key,label});
  };
  if(tab==="Loadout")return loadoutPanel(panel,card,rows);
  if(tab==="Details"){
    const identity=group();
    fields(identity,"",{name:"Unit name",faction:"Faction"});
    addArt(identity);
    if (card.sheet) {
      const {wave,page,faction} = card.sheet;
      const note = make("p","sheetLink");
      const link = make("a","","Official Wave "+wave+" card ↗");
      const suffix = wave===1 ? "" : "-W"+wave;
      link.href = "https://starcraft-tmg.com/files/downloads/StarCraft-"+title(faction)+"-P2P"+suffix+"-Card-Sheets-A4_EN.pdf#page="+page;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      note.append(link);
      identity.append(note);
    }
    if(face==="unit"){
      fields(group("Characteristics"),"stats.",{...("shield" in card.stats ? {shield:"Shield"} : {}),speed:"Speed",armour:"Armour",evade:"Evade",hp:"Hit points",size:"Size"});
      const supply=group("Models & supply");
      card.supply.forEach((_,i)=>{
        const tier=make("div","tier");
        fields(tier,"supply."+i+".",{models:"Models",supply:"Supply"});
        const drop=button("×",()=>{card.supply.splice(i,1);refresh()});
        drop.setAttribute("aria-label","Remove supply tier "+(i+1));
        tier.append(drop);
        supply.append(tier);
      });
      if(card.supply.length<6)supply.append(button("+ Add tier",()=>{
        card.supply.push({models:"1",supply:"1"});
        refresh();
        focusField("supply."+(card.supply.length-1)+".models");
      }));
      fields(group("Affiliation"),"",{tags:"Combat tags",subfaction:"Subfaction",trait:"Trait"});
    }else{
      fields(group("Classification"),"",{role:"Combat role",slot:"Army slot",base:"Base size",combat:"Combat indicator (1–5)"});
    }
    return;
  }

  const abilities=tab==="Abilities";
  const kind=abilities?"abilities":"weapons";
  const add=button(abilities?"+ Add ability":"+ Add weapon",()=>insertEntry(kind));
  add.className="addEntry";
  panel.append(add);
  const combined=active(card) && moveToFront(card) && face==="unit";
  if(active(card))panel.append(make("p","hint",combined
    ? "Selected upgrades follow the base entries. Edits are shared across both views."
    : "Editing the full list. Loadout controls which entries appear on the cards."));
  if(abilities)panel.append(make("p","hint","Game terms and names are bolded automatically."));
  else if(face==="upgrade")panel.append(make("p","hint","Use a weapon name in Replaces to swap it out. The SPECIALIST keyword keeps both weapons."));
  for(const side of combined?["unit","upgrade"]:[face]){
    for(const phase of card[side]){
      for(const item of phase[kind]){
        if(side!==face && !item.selected) continue;
        const entry={side,phase,kind,item};
        const path=entryPath(card,entry)+".";
        const section=group(side!==face?"Selected upgrade":"");
        entryControls(section,entry);
        if(!abilities){
          fields(section,path,{name:"Weapon",...(side==="upgrade"?{replaces:"Replaces"}:{aliases:"Aliases"}),range:"Range",target:"Target",roa:"RoA",hit:"Hit",surgeType:"Surge type",surgeDice:"S Dice",damage:"Damage",keywords:"Keywords"});
          continue;
        }
        fields(section,path,{name:"Ability",type:"Type",cost:"Cost",text:"Rules"});
        item.orders.forEach((_,i)=>{
          const tools=make("div","entryControls");
          tools.append(make("h3","","Order "+(i+1)),button("Remove",()=>{
            if(!confirm("Remove this order?"))return;
            item.orders.splice(i,1);
            refresh();
          }));
          section.append(tools);
          fields(section,path+"orders."+i+".",{cost:"Cost",text:"Order"});
        });
        if(item.orders.length<12)section.append(button("+ Add order",()=>{
          item.orders.push({cost:"",text:""});
          refresh();
          focusField(path+"orders."+(item.orders.length-1)+".cost");
        }));
      }
    }
  }
}

function updateRosterButtons(){
  const list=$("#roster");
  const end=list.scrollWidth-list.clientWidth;
  $("#previousUnits").disabled=list.scrollLeft<=1;
  $("#nextUnits").disabled=list.scrollLeft>=end-1;
}
function roster(){
  $("#draftBar").hidden=drafts.length<2;
  const list=$("#roster");
  list.replaceChildren();
  drafts.forEach((c,i)=>{
    const control=button("",()=>{index=i;tab="Details";face="unit";refresh({edited:false})});
    control.append(portrait(c.name,c.image || units[i].thumb),make("span","draftName"));
    labelDraft(control,c.name);
    control.classList.toggle("edited",changed(i));
    list.append(control);
  });
  const item=list.children[index];
  if (item) list.scrollLeft=item.offsetLeft-list.offsetLeft-(list.clientWidth-item.offsetWidth)/2;
  updateRosterButtons();
}
function refresh(options) {
  previewBoxes = {};
  smallFields = [];
  invalidFields.clear();
  roster();
  document.querySelectorAll("[data-side]").forEach(el=>el.setAttribute("aria-pressed",el.dataset.side===face));
  Array.from($("#roster").children).forEach((el,i)=>el.setAttribute("aria-pressed",index===i));
  $("#emptyFace").hidden = true;
  $("#frame").classList.remove("reveal");
  void $("#frame").offsetWidth;
  $("#frame").classList.add("reveal");
  inspector();
  update(0, options);
}
function addBlankUnit(faction) {
  importUnit(newUnit(faction), true, true);
}
function importUnit(data, append=true, blank=false) {
  const spec=describe(data);
  if(append){
    index=units.length;
    units.push({...spec, ...draftInfo(), blank});
    drafts.push(fresh(index));
    face=data.face==="upgrade"?"upgrade":"unit";
    tab=active(spec.card)?"Loadout":"Details";
  } else {
    drafts[index]=spec.card;
    units[index].thumb=spec.thumb;
  }
  refresh();
}
async function importFile(file, isArt) {
  if(!file)return;
  try {
    if (!isArt) {
      if (file.size > 23*1024*1024 && !(await file.slice(0,128).text()).includes(format))
        throw Error("Use a unit project under 23 MB. For backups choose Project → Import library.");
      const data = JSON.parse(await file.text());
      if (data?.format === format) return await inspectLibrary(data);
      if (file.size > 23*1024*1024) throw Error("Use a unit project under 23 MB.");
      return importUnit(data);
    }
    if (file.size > 16*1024*1024) throw Error("Use a portrait under 16 MB.");
    const draft=current();
    const image=await dataURL(file);
    if (current() !== draft) return;
    await render({card:{...previewDraft(draft).card,image,crop:[50,50,1]},face});
    if (current() !== draft) return;
    draft.image=image;
    draft.crop=[50,50,1];
    refresh();
  } catch(e){error(e.message)}
}
function initPresets(){
  const dialog=$("#presetDialog"), search=$("#presetSearch"), filter=$("#factionFilter");
  const list=$("#presetList"), wave=$("#waveFilter");
  const waveOf=card=>card.sheet?.wave ?? 1;
  presets.sort((a,b)=>waveOf(a.card)-waveOf(b.card));
  const waves=new Set(presets.map(p=>waveOf(p.card)));
  wave.add(new Option("All waves",""));
  for(const n of [...waves].sort((a,b)=>a-b))wave.add(new Option("Wave "+n,String(n)));
  const races=new Set(presets.map(p=>p.card.faction.toUpperCase()));
  filter.add(new Option("All factions",""));
  for(const race of races)filter.add(new Option(title(race),race));
  function show(){
    const query=search.value.trim().toLowerCase();
    list.replaceChildren();
    for(const {card,thumb,label} of presets){
      if(filter.value && card.faction.toUpperCase()!==filter.value)continue;
      if(wave.value && waveOf(card)!==Number(wave.value))continue;
      const name=title(card.name)+(label?" · "+label:"");
      if(![name,card.name+"s",card.faction,card.subfaction].some(value=>value.toLowerCase().includes(query)))continue;
      const control=button("",()=>{
        importUnit(card);
        dialog.close();
      });
      const image=portrait(card.name,thumb);
      if(thumb)image.loading="lazy";
      control.append(image,make("strong","",name),make("span","",title(card.faction)+" · Wave "+waveOf(card)));
      list.append(control);
    }
    list.scrollTop=0;
    $("#noPresets").hidden=!!list.childElementCount;
  }
  search.oninput=filter.onchange=wave.onchange=show;
  search.onkeydown=e=>{if(e.key==="Enter" && list.childElementCount===1)list.firstChild.click()};
  $("#presets").disabled=!presets.length;
  $("#presets").onclick=()=>{
    search.value=filter.value=wave.value="";
    show();
    dialog.showModal();
    search.focus();
  };
  $("#cancelPreset").onclick=()=>dialog.close();
}

function editJSON(){
  const data=structuredClone(current());
  const image=data.image;
  delete data.image;
  $("#jsonSource").value=JSON.stringify(data,null,2);
  $("#jsonError").textContent="";
  function apply(append){
    try{
      const data=JSON.parse($("#jsonSource").value);
      if(image && data && typeof data==="object" && !("image" in data))data.image=image;
      importUnit(data,append);
      $("#jsonDialog").close();
    }catch(e){$("#jsonError").textContent=e.message}
  }
  $("#copyJSON").onclick=()=>apply(true);
  $("#applyJSON").onclick=()=>apply(false);
  $("#jsonDialog").showModal();
}
async function exportCard() {
  const control = $("#download");
  if (control.disabled) return;
  control.disabled = true;
  const id = generation;
  const prefix = slug()+(active(current())?"-loadout":"");
  try {
    const files = await cardPNGs(current(),render);
    const retries = [];
    for (const {face,blob} of files) {
      const save = ()=>downloadBlob(blob,prefix+"-"+face+".png");
      save();
      // Some browsers ask permission for the second automatic download.
      retries.push(button(face==="unit" ? "Unit PNG" : "Upgrade PNG",save));
    }
    if (generation===id) $("#pngFiles").replaceChildren(...retries);
  } catch(e) { error(e.message); }
  finally { control.disabled = false; }
}
async function zoomCard() {
  const button = $("#zoom");
  button.disabled = true;
  try {
    const project = current(), side = face;
    const {blob} = await render({card:project,face:side},"png");
    if (project!==current() || side!==face) return;
    modalURL = URL.createObjectURL(blob);
    $("#large img").src = modalURL;
    $("#large").showModal();
  } catch(e) { error(e.message); }
  finally { button.disabled = false; }
}
function workspace() {
  const entries = units.map(({id, createdAt, updatedAt, blank, card}, i) => ({
    id, createdAt, updatedAt, blank, original: card, card: drafts[i],
  }));
  const preferences = {active: units[index].id, face, paper: $("#printPaper").value, selected: [...selected]};
  return { entries, preferences };
}
function snapshot() {
  const { entries, preferences } = workspace();
  return packLibrary(entries, preferences);
}
function restoreWorkspace({entries, preferences}) {
  units.length = drafts.length = 0;
  for (const {original, card, ...info} of entries) {
    units.push({...info, card: original, thumb: thumbnail(card)});
    drafts.push(card);
  }
  index = units.findIndex(unit => unit.id === preferences.active);
  face = preferences.face;
  tab = "Details";
  $("#printPaper").value = preferences.paper;
  selected.clear();
  for (const [id, n] of preferences.selected) selected.set(id, n);
  refresh({edited:false, persist:false});
}
let savedTimer;
function saveState(state, reason) {
  const label = $("#localState"), warning = $("#storageWarning");
  clearTimeout(savedTimer);
  // Keep one steady indicator throughout a burst of keystrokes.
  if (state === "saved" && label.dataset.state === "saving") {
    savedTimer = setTimeout(() => {
      label.dataset.state = "saved";
      label.textContent = "Saved locally";
    }, 300);
    return;
  }
  if (state === "saving" && label.dataset.state === "saving") return;
  label.dataset.state = state;
  label.textContent = {ready:"Local only", saving:"Saving…", saved:"Saved locally", failed:"Not saved"}[state];
  label.title = "Drafts are stored in this browser. Use Project → Export library for a backup.";
  warning.hidden = state !== "failed";
  if (reason) {
    const message = reason.name === "QuotaExceededError" ? "Browser storage is full." :
      reason.name === "Error" ? reason.message : "Browser storage is unavailable.";
    warning.textContent = message + " Use Project → Export library to keep a backup.";
    label.title = warning.textContent;
  }
}

async function start() {
  document.querySelector("header").inert = $("main").inert = true;

  const scrollUnits=dir=>$("#roster").scrollBy({left:dir*$("#roster").clientWidth*.85,behavior:"smooth"});
  $("#previousUnits").onclick=()=>scrollUnits(-1);
  $("#nextUnits").onclick=()=>scrollUnits(1);
  $("#roster").onscroll=updateRosterButtons;
  window.addEventListener("resize",updateRosterButtons);
  $("#jsonEdit").onclick=editJSON;
  $("#new").onclick=$("#blank").onclick=()=>{
    addBlankUnit(current().faction.trim() || "TERRAN");
    focusField("name");
  };
  $("#firstAbility").onclick=()=>insertEntry("abilities");
  $("#firstWeapon").onclick=()=>insertEntry("weapons");
  $("#closeDraft").onclick=()=>{
    if (!confirm("Delete “" + draftName(current().name) + "” from this browser’s library? This cannot be undone.")) return;
    selected.delete(units[index].id);
    units.splice(index,1);
    drafts.splice(index,1);
    if (!drafts.length) return addBlankUnit();
    index=Math.min(index,drafts.length-1);
    face="unit";tab="Details";refresh({edited:false});
  };
  $("#cancelJSON").onclick=()=>$("#jsonDialog").close();
  document.addEventListener("dragover",event=>{
    if(event.dataTransfer.types.includes("Files")){
      event.preventDefault();
      document.body.classList.add("dropping");
    }
  });
  document.addEventListener("dragleave",event=>{if(!event.relatedTarget)document.body.classList.remove("dropping")});
  document.addEventListener("drop",event=>{
    event.preventDefault();
    document.body.classList.remove("dropping");
    if (inspectLibrary && !document.querySelector("dialog[open]")) importFile(event.dataTransfer.files[0],false);
  });
  document.querySelectorAll("[data-side]").forEach(el=>el.onclick=()=>{ face=el.dataset.side; refresh({edited:false}); });
  for(const id of ["#portraitFile","#projectFile"]){
    $(id).onchange=e=>{
      const file=e.target.files[0];
      e.target.value="";
      importFile(file,id==="#portraitFile");
    };
  }
  $("#download").onclick = exportCard;
  $("#zoom").onclick = $("#preview").onclick = zoomCard;
  $("#large").onclick = ()=>$("#large").close();
  $("#large").onclose = ()=>URL.revokeObjectURL(modalURL);
  $("#load").onclick = ()=>$("#projectFile").click();
  $("#save").onclick = ()=>{
    try { validateProject(current()); }
    catch (e) { error(e.message); return; }
    const blob = new Blob([JSON.stringify(current(),null,2)],{type:"application/json"});
    downloadBlob(blob,slug()+".json");
  };
  $("#originalArt").onclick = ()=>download(units[index].thumb,slug()+"-portrait."+units[index].thumb.split(".").pop());
  $("#reset").onclick = ()=>{
    if (changed(index) && !confirm("Reset both sides and the portrait for this unit?")) return;
    units[index].thumb=thumbnail(units[index].card);
    drafts[index] = fresh(index);
    refresh();
  };
  document.addEventListener("click", e=>{
    if (!e.target.closest("summary")) $("#files").open = false;
  });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape") $("#files").open=false; });
  $("#error").onclick = ()=>error();
  const result=library();
  presets=result.cards;
  initPresets();
  let store;
  try {
    const {library: restored, save} = await openStorage();
    if (restored) restoreWorkspace(restored);
    store = {save};
    saveState(restored ? "saved" : "ready");
  } catch (e) {
    saveState("failed", e);
  }
  if (!drafts.length) addBlankUnit();
  saves = autosave(store, snapshot, saveState);
  inspectLibrary = initLibraryTools({
    workspace, downloadBlob, error,
    async apply(data) {
      await saves.flush();
      if (store) {
        await store.save(packLibrary(data.entries, data.preferences));
        saveState("saved");
      }
      restoreWorkspace(data);
    },
  });
  initPrintSheets({
    portrait, downloadBlob, selected, savePreferences: () => saves.schedule(),
    sources() {
      const entries = drafts.map((card, i) => {
        const loadout = active(card) ? " · " + choices(card).filter(row => row.item.selected).length + " selected" : "";
        return { key: units[i].id, card, name: title(draftName(card.name)), thumb: card.image || units[i].thumb,
          detail: "Draft " + (i + 1) + " · " + title(card.faction) + loadout };
      });
      const filled = entries.filter((_, i) => !units[i].blank || changed(i));
      return {
        current: filled.includes(entries[index]) ? units[index].id : null,
        drafts: filled.length ? filled : entries,
        presets: presets.map(({card, thumb, label}) => ({
          key: presetKey(card), card, thumb, name: title(card.name) + (label ? " · " + label : ""),
          detail: title(card.faction) + " · Wave " + (card.sheet?.wave ?? 1),
        })),
      };
    },
  });
  document.querySelector("header").inert = $("main").inert = false;
  if(result.errors.length)error(result.errors.join(" · "));
}
start().catch(e=>error(e.message));
