"use strict";
const el = id => document.getElementById(id);
const time = n => String(Math.floor(n/2)).padStart(2, "0") + (n%2 ? ":30" : ":00");
const kg = g => (Math.round(g) / 1000).toFixed(3);
const initial = () => exampleJobs.map(j=>({...j}));
const api = date => {
  const end = new Date(Date.parse(date+"T00:00Z")+86400000).toISOString().slice(0,10);
  return `https://api.carbonintensity.org.uk/intensity/${date}T00:00Z/${end}T00:00Z`;
};
let jobs = initial(), grid = exampleGrid, selected = "carbon", current, inspected, serial = 5;
let auditKey;
let request = 0;

function options(select, start, end, active, label) {
  for (let i=start;i<=end;i++) select.add(new Option(label(i), String(i), false, i===active));
}

function field(row, job, key, name, low, high) {
  const label = document.createElement("label");
  const list = document.createElement("select");
  list.setAttribute("aria-label", `Van ${job.id} ${name}`);
  options(list, low, high, job[key], key==="need" ? String : time);
  list.onchange = () => {
    job[key] = Number(list.value);
    if (key!=="need") {
      editors();
      document.querySelector(`[aria-label="Van ${job.id} ${name}"]`).focus();
    }
    render();
  };
  label.append(name, list);
  row.append(label);
}

function editors() {
  el("vehicles").replaceChildren();
  for (const job of jobs) {
    const row = document.createElement("div");
    row.className = "vehicle";
    row.innerHTML = `<strong>Van ${job.id}</strong>`;
    field(row,job,"start","Arrival",0,job.end-1);
    field(row,job,"end","Depart",job.start+1,48);
    field(row,job,"need","Blocks",1,48);
    const detail = document.createElement("span");
    detail.id = "load"+job.id;
    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.className = "remove";
    remove.setAttribute("aria-label", `Remove van ${job.id}`);
    remove.disabled = jobs.length===1;
    remove.onclick = () => {jobs=jobs.filter(x=>x!==job);editors();render();};
    row.append(detail,remove);
    el("vehicles").append(row);
  }
  el("add").disabled = jobs.length>=12;
}

function inspect(t) {
  inspected=t;
  for (const b of document.querySelectorAll(".intensity")) b.setAttribute("aria-pressed", String(Number(b.dataset.t)===t));
  const vans = jobs.filter((j,i)=>current.slots[i].includes(t)).map(j=>`Van ${j.id}`);
  const actual = grid.actual ? ` / estimated actual ${grid.actual[t]}` : "";
  el("interval").textContent = `${time(t)}–${time(t+1)} UTC · forecast ${grid.forecast[t]}${actual} gCO₂/kWh · ${vans.join(", ") || "Idle"} · ${vans.length*7} kW`;
}

function chart() {
  const start = Math.floor(Math.min(...jobs.map(j=>j.start))/2)*2;
  const end = Math.ceil(Math.max(...jobs.map(j=>j.end))/2)*2;
  const count = end-start;
  const box=el("chart");
  box.style.setProperty("--slots", count);
  box.style.minWidth = Math.max(640, count*27+90)+"px";
  const peak = Math.max(...grid.forecast.slice(start,end),1);
  const times = Array.from({length:count},(_,i)=>start+i);
  const axis = times.map(t=>`<span class="time">${t%2?"":time(t).slice(0,2)}</span>`).join("");
  const bars = times.map(t=>`<button class="intensity" data-t="${t}" aria-label="${time(t)} forecast ${grid.forecast[t]} grams per kWh" data-high="${grid.forecast[t]*4>peak*3}"><i style="height:${Math.max(2,grid.forecast[t]/peak*100)}%"></i></button>`).join("");
  box.innerHTML = `<div class="row"><strong>UTC →</strong>${axis}</div><div class="row"><strong>gCO₂/kWh</strong>${bars}</div>`;
  jobs.forEach((j,i)=>{
    const assigned=current.slots[i], short=assigned.length!==j.need;
    const row=document.createElement("div");
    row.className="row";
    row.setAttribute("aria-label",`Van ${j.id}: ${assigned.map(time).join(", ") || "no assigned slots"}`);
    row.innerHTML=`<strong class="${short?"short":""}">V${j.id} · ${assigned.length}/${j.need}</strong>`+
      times.map(t=>`<span class="cell ${assigned.includes(t)?"filled":t>=j.start&&t<j.end?"available":""}" title="Van ${j.id} · ${time(t)}${assigned.includes(t)?" assigned":""}"></span>`).join("");
    box.append(row);
    el("load"+j.id).textContent=`${assigned.length*3.5} / ${j.need*3.5} kWh`;
  });
  for(const b of box.querySelectorAll("button")) b.onclick=()=>inspect(Number(b.dataset.t));
  inspect(inspected>=start && inspected<end ? inspected : start);
}

function replay(date) {
  request++;
  grid=archive.find(g=>g.date===date);
  el("day").value=date;
  el("gridStatus").textContent="";
  el("fetch").disabled=false;
  render();
}

function audit(cap, complete) {
  const key=JSON.stringify([jobs,cap]);
  if(auditKey!==key){
    auditKey=key;
    const block=el("month");
    block.replaceChildren();
    if(!complete){
      el("audit").textContent="Requests do not fit. Resolve the shortfall before comparing energy-equivalent plans.";
      return;
    }
    let earlyTotal=0, carbonTotal=0, better=0, same=0;
    for(const g of archive){
      const early=grams(plan(jobs,g.forecast,cap,"early"),g.actual);
      const carbon=grams(plan(jobs,g.forecast,cap),g.actual);
      earlyTotal+=early;
      carbonTotal+=carbon;
      const d=carbon-early;
      if(d===0) same++;
      if(d<0) better++;
      const b=document.createElement("button");
      b.dataset.date=g.date;
      b.className=d>0?"negative":d===0?"tie":"positive";
      b.innerHTML=`<span>${g.date.slice(-2)} Dec</span>${d>0?"+":""}${d} g`;
      b.onclick=()=>replay(g.date);
      block.append(b);
    }
    el("audit").textContent=`Ex-post total: ${kg(earlyTotal)} → ${kg(carbonTotal)} kg CO₂. ${better} lower, ${same} tied, ${archive.length-same-better} higher.`;
  }
  for(const b of el("month").children) b.setAttribute("aria-pressed",String(b.dataset.date===grid.date));
}

function render() {
  const cap=Number(el("capacity").value);
  const lower=plan(jobs,grid.forecast,cap);
  const early=plan(jobs,grid.forecast,cap,"early");
  current=selected==="carbon"?lower:early;
  const complete=current.filled===current.need;
  const delta = (a,b) => a===b ? "No difference" : b===0 ? `+${kg(a)} kg` : `${Math.abs(100*(1-a/b)).toFixed(1)}% ${a>b?"more":"less"}`;
  const first=grams(early,grid.forecast), second=grams(lower,grid.forecast);
  el("energy").textContent=`${current.filled*3.5} kWh`;
  el("served").textContent=`${current.filled} of ${current.need} blocks · ${complete?"all requests fit":"incomplete"}`;
  el("savings").textContent=complete?delta(second,first):"Not comparable";
  el("comparison").textContent=`Early ${kg(first)} → lower ${kg(second)} kg CO₂`;
  el("outturn").textContent=grid.actual && complete ? delta(grams(lower,grid.actual),grams(early,grid.actual)) : "—";
  el("actual").textContent=grid.actual ? `Early ${kg(grams(early,grid.actual))} → lower ${kg(grams(lower,grid.actual))} kg CO₂`:"Estimated actuals not yet available";
  el("warning").hidden=complete;
  if(!complete){
    const c=current.cut;
    const group=c.vehicles.map(i=>`V${jobs[i].id}`).join(", ");
    el("warning").textContent=`Short ${current.need-current.filled} blocks (${(current.need-current.filled)*3.5} kWh). ${group} need ${c.demand} blocks but can fit at most ${c.limit}: ${c.shared.length} shared half-hours × ${cap} plus ${c.individual} other vehicle-slot opportunities. Revisit capacity or windows before dispatch. No priority or fairness rule is assumed.`;
  }
  el("readout").textContent=`${selected==="carbon"?"Lower CO₂":"Earliest"} · 30 min · UTC`;
  for(const key of ["carbon","early"]) el(key).setAttribute("aria-pressed",String(key===selected));
  el("dataLink").href=api(grid.date);
  chart();
  audit(cap,complete);
}

el("add").onclick=()=>{jobs.push({id:++serial,start:30,end:48,need:4});editors();render();};
el("stress").onclick=()=>{el("capacity").value="1";render();};
el("capacity").onchange=render;
for(const key of ["carbon","early"]) el(key).onclick=()=>{selected=key;render();};
el("fetch").onclick=async()=>{
  const id=++request;
  const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
  el("gridStatus").textContent="Checking 48 readings…";
  el("fetch").disabled=true;
  try {
    const response=await fetch(api(date),{signal:AbortSignal.timeout(12000)});
    if(!response.ok) throw Error("Unavailable");
    const next=parseGrid((await response.json()).data,date);
    if(request!==id) return;
    grid=next;
    el("day").selectedIndex=-1;
    el("gridStatus").textContent=`Forecast · ${date}`;
    render();
  } catch {
    if(request===id) el("gridStatus").textContent=`Unavailable · kept ${grid.date}`;
  } finally {
    if(request===id) el("fetch").disabled=false;
  }
};
el("export").onclick=()=>{
  const rows=["date_utc,from_utc,to_utc,van,planned_kWh,forecast_gCO2_per_kWh,estimated_actual_gCO2_per_kWh,policy,session_cap,unmet_blocks_for_van"];
  jobs.forEach((j,i)=>{
    const slots=current.slots[i];
    for(const t of slots.length?slots:[null]) rows.push([grid.date,t===null?"":time(t),t===null?"":time(t+1),j.id,t===null?0:3.5,grid.forecast[t]??"",grid.actual?.[t]??"",selected,el("capacity").value,j.need-slots.length].join(","));
  });
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([rows.join("\r\n")+"\r\n"],{type:"text/csv"}));
  a.download=`shiftlight-${grid.date}-${selected}${current.need===current.filled?"":"-incomplete"}.csv`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),15000);
};
function reset(){
  request++;
  jobs=initial();serial=5;grid=exampleGrid;selected="carbon";inspected=39;
  el("capacity").value="2";
  el("gridStatus").textContent="";
  el("day").value=grid.date;
  el("fetch").disabled=false;
  editors();render();
}
options(el("capacity"),1,12,2,n=>`${n} · ${7*n} kW`);
for(const g of archive) el("day").add(new Option(`Replay · ${g.date}`,g.date));
el("day").onchange=()=>replay(el("day").value);
el("reset").onclick=reset;
reset();
