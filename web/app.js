import {describe,library,render} from "./browser.mjs";
import { active, applying, choices, choose, clearChoices, moveToFront, previewFace, setFront, setMode } from "./loadout.mjs";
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
let units, drafts, index = 0, face = "unit", tab = "Loadout";
let generation = 0, timer, previewURL, modalURL, smallFields = [];
const current = () => drafts[index];
const fresh = i => structuredClone(units[i].card);
const slug = () => current().name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "unit";
const changed = i => JSON.stringify(drafts[i])!==JSON.stringify(units[i].card);
const lookup = (obj,key) => key.split(".").reduce((o,k)=>o?.[k],obj);
const display = value => Array.isArray(value) ? value.join(", ") : String(value ?? "");
const title = name => name===name.toUpperCase() ? name.toLowerCase().replace(/(^|[ (])\w/g,m=>m.toUpperCase()) : name;
function portrait(i,src) {
  if (!src) return make("span","initials",drafts[i].name.trim().split(/ +/).map(w=>w[0]).join("").slice(0,3));
  const img=make("img");
  img.alt="";
  img.src=src;
  img.style.objectPosition="50% 37%";
  return img;
}
function status(text, warn=false) {
  $("#status").classList.toggle("warn",warn);
  $("#status").textContent = text;
}
function update(delay=0) {
  const id = ++generation;
  clearTimeout(timer);
  error();
  status("Rendering…");
  $("#roster").children[index].classList.toggle("edited",changed(index));
  timer = setTimeout(async () => {
    try {
      const {blob,small} = await render({card:current(),face});
      if (id!==generation) return;
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (id!==generation) return URL.revokeObjectURL(url);
      $("#preview").src = url;
      if (previewURL) URL.revokeObjectURL(previewURL);
      previewURL = url;
      smallFields = small;
      for (const input of document.querySelectorAll("[data-key]")) {
        input.classList.toggle("small",small.includes(input.dataset.key));
      }
      if (small.length) {
        const labels = small.map(key=>key.split(".").pop());
        status("Text scaled down · "+labels.join(", "),true);
      } else status(changed(index) ? "Edited "+face : "Ready to export");
    } catch (e) {
      if (id===generation) {
        error(e.message);
        status("Preview out of date",true);
      }
    }
  },delay);
}
function showFocus(field) {
  const box = $("#focusBox");
  const coords = field && !(active(current()) && field.key.startsWith(face+"."))
    && units[index].boxes[field.key]?.[face];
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
  const multiline = ["Rules","Order","Keywords","Combat tags"].includes(label);
  const size = ["Shield","Speed","Armour","Evade","Range","Target","RoA","Hit","S Dice","Damage"].includes(label)
      ? "third" : ["Hit points","Size","Models","Supply","Cost","Type","Army slot","Base diameter"].includes(label)
      ? "half" : "";
  const wrap = make("label",size,label);
  const input = make(multiline?"textarea":"input");
  if (multiline) input.rows = Math.max(2,Math.min(9,Math.ceil(value.length/37)));
  input.value = value;
  input.dataset.key = key;
  input.classList.toggle("small",smallFields.includes(key));
  input.maxLength = multiline ? 1500 : 100;
  input.autocomplete = "off";
  input.spellcheck = false;
  const style = () => input.classList.toggle("changed",input.value!==display(lookup(units[index].card,key)));
  style();
  if(key==="faction") input.onchange=()=>{
    if (input.value.toUpperCase()==="PROTOSS") current().stats.shield??="-";
    refresh();
  };
  input.onfocus = () => showFocus(field);
  input.onblur = () => showFocus(null);
  input.oninput = () => {
    const parts=key.split(".");
    const leaf=parts.pop();
    const obj=parts.reduce((o,k)=>o[k],current());
    obj[leaf] = Array.isArray(raw) ? input.value.split(",").map(s=>s.trim()).filter(Boolean)
      : key==="combat" ? (input.value.trim() ? Number(input.value) || input.value : null)
      : input.value;
    if (key==="faction" || key==="combat") {
      units[index].boxes={};
    }
    if (key==="name") {
      $("#title").textContent=title(input.value);
      $("#roster").children[index].lastChild.textContent=title(input.value);
    }
    style();
    update(220);
  };
  wrap.append(input);
  group.append(wrap);
}
function addArt(group) {
  const row = make("div","art");
  const thumb = portrait(index,current().image || units[index].thumb);
  const tools = make("div");
  tools.append(button("Change portrait",()=>$("#portraitFile").click()));
  if (current().image) {
    tools.append(button("Restore",()=>{
      delete current().image;
      delete current().crop;
      refresh();
    }));
  }
  tools.append(make("span", "", "Shared by both sides"));
  row.append(thumb,tools);
  group.append(row);
  if (!current().image) return;
  current().crop ??= [50,50,1];
  ["Horizontal","Vertical","Zoom"].forEach((name,i)=>{
    const label = make("label","third",name);
    const input = make("input");
    input.type = "range";
    input.min = i===2 ? 1 : 0;
    input.max = i===2 ? 4 : 100;
    input.step = i===2 ? .05 : 1;
    input.value = current().crop[i];
    input.oninput = () => {
      current().crop[i] = input.valueAsNumber;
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
  for (const [label, useSelection] of [["Original",false],["Selected · "+count,true]]) {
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
    ? "Showing the original cards. Pick an upgrade to start a loadout."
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
    const name = make("strong", "", item.name);
    let detail;
    if (specialist) {
      detail = target ? "Specialist · Keeps "+target.name+" listed" : "Specialist · Adds a weapon";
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
function inspector() {
  showFocus(null);
  const card=current();
  $("#title").textContent=title(card.name);
  const rows=choices(card);
  const count=rows.filter(r=>r.item.selected).length;
  $("#sideLabel").textContent=face+" face"+(active(card)?" · "+count+" selected":"");
  $("#originalArt").hidden=!units[index].thumb;
  const sections={Details:[],Abilities:[],Weapons:[],Loadout:rows};
  const group=(category,heading,prefix,fields)=>{
    sections[category].push({heading,fields:Object.entries(fields).map(([key,label])=>({key:prefix+key,label}))});
  };
  group("Details","","",{name:"Unit name"});
  if(face==="unit"){
    group("Details","Characteristics","stats.",{...("shield" in card.stats ? {shield:"Shield"} : {}),speed:"Speed",armour:"Armour",evade:"Evade",hp:"Hit points",size:"Size"});
    card.supply.forEach((_,i)=>group("Details",i?"":"Models & supply","supply."+i+".",{models:"Models",supply:"Supply"}));
    group("Details","Affiliation","",{faction:"Faction",tags:"Combat tags",subfaction:"Subfaction",trait:"Trait"});
  } else {
    group("Details","Classification","",{role:"Combat role",slot:"Army slot",base:"Base diameter",combat:"Combat indicator (1–5)"});
  }
  const combined = active(card) && moveToFront(card) && face==="unit";
  function phaseFields(side, phase, i) {
    const moved = side!==face;
    const prefix=side+"."+i+".";
    const heading=phase.phase+(moved?" · Upgrade · ":" · ");
    phase.abilities.forEach((a,j)=>{
      if (moved && !a.selected) return;
      const path=prefix+"abilities."+j+".";
      group("Abilities",heading+a.name,path,{name:"Ability",type:"Type",cost:"Cost",text:"Rules"});
      a.orders.forEach((_,k)=>group("Abilities","Order "+(k+1),path+"orders."+k+".",{cost:"Cost",text:"Order"}));
    });
    phase.weapons.forEach((w,j)=>{
      if (moved && !w.selected) return;
      group("Weapons",heading+w.name,prefix+"weapons."+j+".",
        {name:"Weapon",replaces:"Replaces",range:"Range",target:"Target",roa:"RoA",hit:"Hit",surgeType:"Surge type",surgeDice:"S Dice",damage:"Damage",keywords:"Keywords"});
    });
  }
  card[face].forEach((phase,i)=>phaseFields(face,phase,i));
  if (combined) card.upgrade.forEach((phase,i)=>phaseFields("upgrade",phase,i));
  if (!sections[tab].length) tab="Details";
  $("#tabs").replaceChildren();
  for(const name of Object.keys(sections)){
    if(!sections[name].length)continue;
    const control=button(name,()=>{tab=name;inspector()});
    control.setAttribute("aria-pressed",name===tab);
    $("#tabs").append(control);
  }
  const panel=$("#fields");
  panel.replaceChildren();
  if(tab==="Loadout") {
    loadoutPanel(panel,card,rows);
    panel.scrollTop=0;
    return;
  }
  if(active(card) && tab!=="Details") {
    panel.append(make("p","hint",combined
      ? "Selected upgrades follow the base entries. Edits are shared across both views."
      : "Editing the full list. Loadout controls which entries appear on the cards."));
  }
  if (tab==="Abilities") panel.append(make("p","hint","Game terms and names are bolded automatically."));
  for(const section of sections[tab]){
    const el=make("section","group");
    if(section.heading)el.append(make("h3","",section.heading));
    for(const f of section.fields){
      addField(el,f);
      if(f.key==="name")addArt(el);
    }
    panel.append(el);
  }
  const hint=make("p","hint");
  hint.append(button("Edit JSON",()=>editJSON())," to add or rearrange phases, weapons and abilities.");
  panel.append(hint);
  panel.scrollTop=0;
}
function updateRosterButtons(){
  const list=$("#roster");
  const end=list.scrollWidth-list.clientWidth;
  $("#previousUnits").disabled=list.scrollLeft<=1;
  $("#nextUnits").disabled=list.scrollLeft>=end-1;
}
function roster(){
  const filter=$("#factionFilter");
  const currentFaction=current().faction.toUpperCase();
  const choice=filter.value;
  const races=[...new Set(drafts.map(d=>d.faction.toUpperCase()).filter(Boolean))];
  filter.replaceChildren(new Option("All factions",""), ...races.map(r=>new Option(title(r),r)));
  filter.value=choice && races.includes(choice) ? currentFaction : "";

  const list=$("#roster");
  list.replaceChildren();
  drafts.forEach((c,i)=>{
    const control=button("",()=>{index=i;refresh()});
    control.hidden=!!filter.value && c.faction.toUpperCase()!==filter.value;
    control.append(portrait(i,c.image || units[i].thumb),make("span","",title(c.name)));
    control.classList.toggle("edited",changed(i));
    list.append(control);
  });
  const item=list.children[index];
  if (item) list.scrollLeft=item.offsetLeft-list.offsetLeft-(list.clientWidth-item.offsetWidth)/2;
  updateRosterButtons();
}
function refresh() {
  smallFields = [];
  roster();
  document.querySelectorAll("[data-side]").forEach(el=>el.setAttribute("aria-pressed",el.dataset.side===face));
  Array.from($("#roster").children).forEach((el,i)=>el.setAttribute("aria-pressed",index===i));
  $("#preview").alt = current().name+" · "+face;
  $("#frame").classList.remove("reveal");
  void $("#frame").offsetWidth;
  $("#frame").classList.add("reveal");
  inspector();
  update();
}
const dataURL = file => new Promise((resolve,reject)=>{
  const reader = new FileReader();
  reader.onload = ()=>resolve(reader.result);
  reader.onerror = ()=>reject(Error("Could not read the file."));
  reader.readAsDataURL(file);
});
async function importUnit(data,append=true){
  const spec=describe(data);
  if(append){
    index=units.length;
    units.push(spec);
    drafts.push(fresh(index));
    face=data.face==="upgrade"?"upgrade":"unit";
    tab=active(spec.card)?"Loadout":"Details";
  } else {
    drafts[index]=spec.card;
    units[index].boxes=spec.boxes;
    units[index].thumb=spec.thumb;
  }
  refresh();
}
async function importFile(file, isArt) {
  if(!file)return;
  try {
    if(file.size>(isArt?16:23)*1024*1024)throw Error("Use a portrait under 16 MB or a project under 23 MB.");
    if(!isArt)return await importUnit(JSON.parse(await file.text()));
    const draft=current();
    const image=await dataURL(file);
    if (current() !== draft) return;
    await render({card:{...draft,image,crop:[50,50,1]},face});
    if (current() !== draft) return;
    draft.image=image;
    draft.crop=[50,50,1];
    refresh();
  } catch(e){error(e.message)}
}
function newUnit(faction){
  const race=faction.toUpperCase();
  const stats={speed:"4/7",armour:"5+",evade:"5+",hp:2,size:2};
  if(race==="PROTOSS") stats.shield=2;
  const cost=race==="PROTOSS"?"1 PE":race==="ZERG"?"1 BM":"1 CP";
  return {
    version:1, name:"NEW UNIT", faction, stats,
    supply:[{models:"1-3",supply:1}], tags:[],
    unit:[{phase:"Movement",abilities:[{name:"Ability",type:"ACTIVE",cost,text:""}]}],
    upgrade:[]
  };
}
function editJSON(create=false){
  const data=create?newUnit(current().faction):structuredClone(current());
  const image=data.image;
  delete data.image;
  $("#jsonSource").value=JSON.stringify(data,null,2);
  $("#jsonError").textContent="";
  $("#jsonDialog h2").textContent=create?"New unit":"Edit unit JSON";
  $("#copyJSON").hidden=create;
  $("#applyJSON").textContent=create?"Add unit":"Apply changes";
  async function apply(append){
    try{
      const data=JSON.parse($("#jsonSource").value);
      if(image && !("image" in data))data.image=image;
      await importUnit(data,append);
      $("#jsonDialog").close();
    }catch(e){$("#jsonError").textContent=e.message}
  }
  $("#copyJSON").onclick=()=>apply(true);
  $("#applyJSON").onclick=()=>apply(create);
  $("#jsonDialog").showModal();
}
async function fullSize(zoom) {
  const name = slug()+(active(current())?"-loadout":"")+"-"+face+".png";
  const button = zoom ? $("#zoom") : $("#download");
  button.disabled = true;
  try {
    const {blob} = await render({card:current(),face},"png");
    if (!zoom) return downloadBlob(blob,name);
    modalURL = URL.createObjectURL(blob);
    $("#large img").src = modalURL;
    $("#large").showModal();
  } catch(e) { error(e.message); }
  finally { button.disabled = false; }
}
async function start() {
  const result = library();
  units=result.cards;
  if(!units.length) units.push(await describe(newUnit("TERRAN")));
  drafts=units.map((_,i)=>fresh(i));
  const scrollUnits=dir=>$("#roster").scrollBy({left:dir*$("#roster").clientWidth*.85,behavior:"smooth"});
  $("#previousUnits").onclick=()=>scrollUnits(-1);
  $("#nextUnits").onclick=()=>scrollUnits(1);
  $("#roster").onscroll=updateRosterButtons;
  window.addEventListener("resize",updateRosterButtons);
  $("#factionFilter").onchange=e=>{
    const next=drafts.findIndex(c=>c.faction.toUpperCase()===e.target.value);
    if(e.target.value && next>=0) index=next;
    refresh();
  };
  $("#jsonEdit").onclick=()=>editJSON();
  $("#new").onclick=()=>editJSON(true);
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
    importFile(event.dataTransfer.files[0],false);
  });
  document.querySelectorAll("[data-side]").forEach(el=>el.onclick=()=>{ face=el.dataset.side; refresh(); });
  for(const id of ["#portraitFile","#projectFile"]){
    $(id).onchange=e=>{
      const file=e.target.files[0];
      e.target.value="";
      importFile(file,id==="#portraitFile");
    };
  }
  $("#download").onclick = ()=>fullSize(false);
  $("#zoom").onclick = $("#preview").onclick = ()=>fullSize(true);
  $("#large").onclick = ()=>$("#large").close();
  $("#large").onclose = ()=>URL.revokeObjectURL(modalURL);
  $("#load").onclick = ()=>$("#projectFile").click();
  $("#save").onclick = ()=>{
    const blob = new Blob([JSON.stringify(current(),null,2)],{type:"application/json"});
    downloadBlob(blob,slug()+".json");
  };
  $("#originalArt").onclick = ()=>download(units[index].thumb,slug()+"-portrait."+units[index].thumb.split(".").pop());
  $("#reset").onclick = async ()=>{
    if (changed(index) && !confirm("Reset both sides and the portrait for this unit?")) return;
    units[index]=describe(units[index].card);
    drafts[index] = fresh(index);
    refresh();
  };
  document.addEventListener("click", e=>{
    if (!e.target.closest("summary")) $("#files").open = false;
  });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape") $("#files").open=false; });
  $("#error").onclick = ()=>error();
  refresh();
  if(result.errors.length)error(result.errors.join(" · "));
}
start().catch(e=>error(e.message));
