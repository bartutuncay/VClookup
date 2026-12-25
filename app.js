"use strict";
const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)];
const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
$$("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
let s = { ...example },
  r,
  view = "both",
  page,
  ranking;
let surveyKey = "cop";
let goal = "cop",
  autoLength = false;
const goals = { cop: "Highest COP", power: "Lowest compressor power", heat: "Highest capacity" };
const info = (title, body) =>
  `<button class="info" aria-label="About ${title}" data-info="${title}" data-body="${body}">${icon("Info", 14)}</button>`;
const options = (values, current) =>
  Object.entries(values)
    .map(
      ([key, label]) => `<option value="${key}" ${key === current ? "selected" : ""}>${label}</option>`,
    )
    .join("");
function segmented(label, key, values, unit = "", note = "") {
  return `<div class="field"><div class="label">${label}${note}</div><div class="segments" role="group" aria-label="${label}">${values.map((v) => `<button data-choice="${key}" data-val="${v}" aria-pressed="${v === s[key]}">${v}${unit}</button>`).join("")}</div></div>`;
}
function inputs() {
  const field = (label, key, unit, min, max, step = 0.1) =>
    `<div class="label line"><label for="${key}Input">${label}</label><div class="value"><input type="number" data-number="${key}" id="${key}Input" min="${min}" max="${max}" step="${step}" value="${s[key]}">${unit}</div></div>`;
  $("#inputs").innerHTML = `<div class="asidehead"><h2>1. Feasibility check</h2>
    <button id="reset">${icon("RotateCcw", 15)}Reset</button></div>
    <div class="fields">
    ${field("Source temperature", "source", "°C", -80, 150)}
    ${field("Sink temperature", "target", "°C", -75, 220)}
    <div class="modefield"><label for="regime">Cycle type</label><select id="regime">${options({ auto: "Automatic", sub: "Subcritical", trans: "Transcritical" }, s.regime)}</select></div>
    <div class="field fluid-field">
      <div class="label"><label for="fluid">Refrigerant</label>
        <button id="fluid-list" aria-haspopup="dialog" title="Review all refrigerants"><span id="fluid-count"></span>${icon("ChevronRight", 14)}</button>
      </div>
      <select id="fluid" aria-describedby="fluid-count"></select>
    </div>
    <div id="feasibility">
      <details><summary aria-live="polite"></summary><dl></dl></details>
      <div role="alert"></div>
    </div>
    <h2 class="design-step">2. Cycle design</h2>
    <div id="pressureBox">
     <div class="pressure-head">High-side pressure ${info("High-side pressure", "Optimize COP at a fixed gas cooler outlet temperature. The search checks pressures above the fluid critical pressure in 0.1 bar steps. Enter absolute pressures.")}</div>
     <div class="toggle pressure-select"><button data-control="optimize">Maximize COP</button><button data-control="manual">Manual</button></div>
     <div id="searchBounds">${field("Lower bound", "pMin", "bar", 1, 300)}${field("Upper bound", "pMax", "bar", 1, 300)}</div>
     <div id="manualP">${field("Set pressure", "pressure", "bar", 1, 300)}</div>
     <div id="pressureNote"></div>
    </div>
    ${segmented("Compressor bore", "bore", bores, " mm", info("Compressor bore", "Cylinder diameter sets swept volume. Flow scales with bore squared at identical suction conditions and volumetric efficiency."))}
    <details class="advanced"><summary>Cycle settings</summary>
     ${field("Superheat", "sh", "K", 0, 50)}
     ${field("Subcooling", "sc", "K", 0, 40)}
     ${field("Source approach", "cold", "K", 0.1, 30)}
     ${field("Sink approach", "hot", "K", 0.1, 30)}
     <label for="compressor">Compressor model</label>
     <select id="compressor">${options({ map: "Project correlation", fixed: "Specify efficiencies" }, s.compressor)}</select>
     <div id="efficiencies" ${s.compressor === "map" ? "hidden" : ""}>
     ${field("Isentropic", "isentropic", "%", 10, 100)}
     ${field("Volumetric", "volumetric", "%", 10, 100)}</div>
     </details>
    <hr>
    <div class="limits-block"><h3>Design limits</h3>
    ${field("Min. capacity", "demand", "kW", 0, 1000)}
    ${field("Max. power", "limit", "kW", 0.1, 500)}
    </div>
    <details class="advanced" id="legacy"><summary>Reference tube check</summary>
    <p class="small">Original 96 °C condensation study. Requires 20 °C source, whole-degree sinks from 20 to 93 °C, 2 K approaches, 2 K superheat, 1 K subcooling and the project compressor model. Only four fluids have tube data.</p>
    <label class="line"><input type="checkbox" id="reference" ${s.reference ? "checked" : ""}> Require verified liquid outlet</label>
    ${segmented("Tube length", "length", [3, 4, 5], " m")}</details>
    </div>`;
  syncInputs();
}
function syncInputs() {
  $$("[data-number]").forEach((el) => {
    el.value = el.defaultValue = s[el.dataset.number];
  });
  const trans = transcritical(s);
  $("#pressureBox").hidden = !trans && !(page === "optimize" && s.regime === "auto");
  $("#pressureNote").textContent = trans
    ? "Critical pressure " + f(fluidModel(s.fluid).pc) + " bar"
    : "Applies to transcritical candidates";
  $("#searchBounds").hidden = s.pressureMode !== "optimize";
  $("#manualP").hidden = s.pressureMode !== "manual";
  $$("[data-control]").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.control === s.pressureMode),
  );
  $("#scInput").closest(".line").hidden = s.regime === "trans";
  $("#efficiencies").hidden = s.compressor === "map";
  const available = referenceConditions(s);
  $("#legacy").hidden = trans;
  $("#reference").disabled = !available;
  if (!available) s.reference = false;
  $("#reference").checked = s.reference;
}
const fluidNames = Object.keys(fluids).sort((a, b) =>
  fluids[a].localeCompare(fluids[b], "en", { numeric: true }));
let screeningKey, screening = new Map(), screenTimer;

function screenRefrigerants(selected) {
  clearTimeout(screenTimer);
  const key = [s.source, s.target, s.regime, s.cold, s.hot, s.sh, s.sc, s.compressor,
    s.isentropic, s.volumetric, s.pressureMode, s.pressure, s.pMin, s.pMax].join("/");
  if (key !== screeningKey) {
    screeningKey = key;
    screening.clear();
  }
  // Reuse completed solves, ignoring capacity, power and tube exclusions.
  for (const x of page === "optimize" ? ranking : [selected]) {
    if (x.s.bore === s.bore)
      screening.set(x.s.fluid, { trans: transcritical(x.s), error: x.c ? null : x.issues[0] });
  }
  const pending = fluidNames.filter((fluid) => !screening.has(fluid))
    .map((fluid) => ({ fluid, test: screenFluid({ ...s, fluid }) }));
  renderFluidMenu();
  // Interleave fluids so one long pressure search never holds up the others.
  function advance() {
    const deadline = performance.now() + 18;
    const before = screening.size;
    do {
      const item = pending.shift();
      const step = item.test.next();
      if (step.done) screening.set(item.fluid, step.value);
      else pending.push(item);
    } while (pending.length && performance.now() < deadline);
    if (screening.size !== before) renderFluidMenu();
    if (pending.length) screenTimer = setTimeout(advance, 0);
  }
  if (pending.length) screenTimer = setTimeout(advance, 0);
}
function renderFluidMenu() {
  const groups = { "Feasible · Subcritical": [], "Feasible · Transcritical": [],
    "Unavailable": [], "Checking": [] };
  for (const fluid of fluidNames) {
    const entry = screening.get(fluid);
    const group = !entry ? "Checking" : entry.error ? "Unavailable" :
      entry.trans ? "Feasible · Transcritical" : "Feasible · Subcritical";
    groups[group].push(fluid);
  }
  const total = fluidNames.length, remaining = total - screening.size;
  const count = screening.size - groups.Unavailable.length;
  const summary = remaining ? count + " feasible · " + remaining + " pending" :
    count + " of " + total + " feasible";
  $("#fluid-count").textContent = summary;
  const select = $("#fluid");
  // Keep the keyboard position stable while the native menu is open.
  if (document.activeElement === select && select.options.length) {
    select.onblur = () => {
      select.onblur = null;
      renderFluidMenu();
    };
  } else {
    select.innerHTML = Object.entries(groups).filter(([, keys]) => keys.length)
      .map(([label, keys]) => `<optgroup label="${label}">${options(
        Object.fromEntries(keys.map((key) => [key, fluids[key]])), s.fluid)}</optgroup>`).join("");
  }
  if ($("dialog[open] #fluid-review")) updateFluidReview();
}
function reviewFluids() {
  const pressure = s.pressureMode === "manual" ? s.pressure : s.pMin + "–" + s.pMax;
  modal("Refrigerant feasibility",
    `${s.source} °C source → ${s.target} °C sink${s.regime === "sub" ? "" : " · Transcritical pressure " + pressure + " bar abs."}`,
    `<p class="small">Choose a refrigerant to inspect its cycle. Capacity, power and tube limits are checked separately.</p>
    <div id="fluid-review">${fluidNames.map((key) =>
      `<button data-fluid="${key}" aria-pressed="${key === s.fluid}"><span>${fluids[key]}</span><span></span></button>`
    ).join("")}</div>`);
  updateFluidReview();
}
function updateFluidReview() {
  for (const button of $$("#fluid-review button")) {
    const entry = screening.get(button.dataset.fluid);
    button.classList.toggle("unavailable", !!entry?.error);
    button.lastElementChild.textContent = !entry ? "Checking…" : entry.error ||
      (entry.trans ? "Feasible · Transcritical" : "Feasible · Subcritical");
  }
}
function showFeasibility(result) {
  screenRefrigerants(result);
  const check = checkFeasibility(s),
    m = fluidModel(s.fluid),
    box = $("#feasibility"),
    valid = !!result.c,
    mode = check.trans ? "Transcritical" : "Subcritical";
  box.classList.toggle("failed", !valid);
  box.querySelector("summary").textContent =
    (valid ? "Feasible" : check.ok ? "Cycle unavailable" : "Check inputs") + " · " + mode;
  const rows = [
    ["Evaporation", f(check.te, 1) + " °C"],
    check.trans
      ? ["Gas cooler outlet", f(check.outlet, 1) + " °C"]
      : ["Condensation", f(check.tc, 1) + " °C"],
    ["Fluid minimum", f(m.min) + " °C"],
    ["Critical temperature", f(m.tc) + " °C"],
    ["Critical pressure", f(m.pc, 3) + " bar"],
  ];
  box.querySelector("dl").innerHTML = rows.map(([name, value]) =>
    `<dt>${name}</dt><dd>${value}</dd>`).join("");
  box.querySelector('[role="alert"]').innerHTML = valid ? "" :
    result.issues.map((issue) => `<p>${issue}</p>`).join("");
}
function metrics() {
  const c = r.c;
  const kpis = [
    ["Heating COP", f(c.cop, 3), "", "Heating capacity divided by compressor power."],
    [
      "Heating capacity",
      f(c.heat),
      "kW",
      "Heat rejected by the " + (c.trans ? "gas cooler" : "condenser") + ".",
    ],
    [
      "Compressor power",
      f(c.power),
      "kW",
      "Compression work per second, excluding auxiliary and motor losses.",
    ],
    ["Heat absorbed", f(c.heat - c.power), "kW", "Heat absorbed from the source."],
    [
      c.trans && s.pressureMode === "optimize" && r.ok ? "Optimal pressure" : "High-side pressure",
      f(c.high, c.trans ? 1 : 2),
      "bar",
      "Absolute pressure after compression.",
    ],
  ];
  $("#metrics").innerHTML = kpis
    .map(
      ([label, val, u, desc]) =>
        `<button class="kpi" data-info="${label}" data-body="${desc}"><span>${label}</span><div>${val}<small>${u}</small></div></button>`,
    )
    .join("");
}
function stateTable(c) {
  return `<div class="scroll"><table><thead><tr><th>State</th><th>T (°C)</th><th>p (bar)</th><th>h (kJ/kg)</th><th>s (kJ/kg·K)</th><th>ρ (kg/m³)</th><th>Phase</th></tr></thead><tbody>${c.points.map(([name, t, p, h, phase, entropy, rho], i) => `<tr><td><button data-state="${i + 1}">${i + 1} · ${name}</button></td><td>${f(t)}</td><td>${p < 0.01 ? barValue(p) : f(p, 3)}</td><td>${f(h)}</td><td>${f(entropy, 4)}</td><td>${f(rho, 3)}</td><td>${phase}</td></tr>`).join("")}</tbody></table></div>`;
}
let probeT;
function probe() {
  const m = fluidModel(s.fluid);
  const lo = Math.ceil((m.min + 0.01) * 10) / 10,
    hi = Math.floor((m.tc - 0.01) * 10) / 10;
  const t = Math.max(lo, Math.min(hi, probeT ?? r.c?.te ?? s.source));
  probeT = t;
  const a = sat(m, t, 0),
    b = sat(m, t, 1);
  return `<div class="probe"><div><label for="probeT">Saturation at </label><input type="number" id="probeT" min="${lo}" max="${hi}" value="${f(t, 1)}" step="0.1"> °C <strong>${a[1] < 0.01 ? barValue(a[1]) : f(a[1], 4)} bar</strong><span class="hint">Select a temperature on the map</span></div>
 <div class="scroll"><table><thead><tr><th>Phase</th><th>h (kJ/kg)</th><th>s (kJ/kg·K)</th><th>ρ (kg/m³)</th></tr></thead><tbody>${[a, b].map((v, i) => `<tr><td>${i ? "Saturated vapor" : "Saturated liquid"}</td><td>${f(v[2])}</td><td>${f(v[3], 4)}</td><td>${f(v[4], 3)}</td></tr>`).join("")}</tbody></table></div></div>`;
}
function draw() {
  const c = r.c,
    m = fluidModel(s.fluid),
    trans = transcritical(s);
  $$(".tabs button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === view));
  const drawing = $("#drawing");
  drawing.className = c || view === "pt" ? view : "";
  let html = "",
    keys = "",
    survey = null;
  if (!c && view !== "pt") {
    html = `<div class="invalid"><h2>Cycle unavailable</h2><p>${r.issues[0]}</p><button data-view="pt">Inspect phase map ${icon("ArrowRight", 16)}</button></div>`;
  } else if (view === "diagram") {
    html = diagram(c);
    keys = legend("Low pressure", blue) + legend("High pressure", orange);
  } else if (view === "pt") {
    const inspector = probe();
    html = propertyPlot(s, c, view, probeT) + inspector;
    keys = legend("Liquid–vapor equilibrium", teal);
  } else if (view === "sensitivity") {
    const extended = { ...s, pMin: Math.min(s.pMin, c.high), pMax: Math.max(s.pMax, c.high) };
    const scan = c.trans ? r.search || pressureScan(extended) : null;
    survey = c.trans
      ? scan.error
        ? []
        : (r.search?.rows || pressureRows(s, scan)).map((p) => ({ ...p, x: p.p }))
      : sweep(s, c).map((p) => ({ ...p, x: p.t, ok: p.power <= s.limit && p.heat >= s.demand }));
    const selected = c.trans ? c.high : s.target;
    html =
      `<div class="survey-header"><select id="surveyKey" aria-label="Sensitivity metric">${options({ cop: "Heating COP", heat: "Capacity", power: "Compressor power" }, surveyKey)}</select><output id="reading"></output></div>` +
      sensitivity(survey, surveyKey, selected, c.trans);
    keys = legend("Meets limits", teal) + legend("Outside limits", "#9faebc");
  } else {
    const both = view === "both";
    html = (both ? ["ph", "ts"] : [view])
      .map(
        (mode) =>
          `<div class="chartPane"><h3>${mode === "ph" ? "Pressure–enthalpy" : "Temperature–entropy"}</h3>${propertyPlot(s, c, mode, null, both)}</div>`,
      )
      .join("");
    keys =
      legend("Saturation", "#8297ac") +
      legend("Isentropic", "#70859b", true) +
      (both ? "" : legend("Quality, 20% steps", "#a1b4c7", true));
  }
  drawing.innerHTML = html;
  const context =
    view === "pt"
      ? "Critical point · " + f(m.tc) + " °C · " + f(m.pc) + " bar"
      : fluids[s.fluid] + " · " + s.source + " → " + s.target + " °C";
  $(".cyclefoot").innerHTML = `<span>${context}</span><div class="legend">${keys}</div>`;
  const area = $("[data-survey]");
  if (area) {
    const read = (p) =>
      ($("#reading").textContent =
        f(p.x, 1) +
        (trans ? " bar" : " °C") +
        "  ·  COP " +
        f(p.cop, 3) +
        "  ·  " +
        f(p.heat) +
        " kW heat  ·  " +
        f(p.power) +
        " kW input");
    const current = () => read({ ...c, x: trans ? c.high : s.target });
    current();
    area.onpointermove = (e) => {
      const box = area.getBoundingClientRect(),
        pos = survey[0].x + ((e.clientX - box.left) / box.width) * (survey.at(-1).x - survey[0].x);
      read(survey.reduce((a, b) => (Math.abs(a.x - pos) < Math.abs(b.x - pos) ? a : b)));
    };
    area.onpointerleave = current;
  }
}
const dl = (items) =>
  `<dl>${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
function parts() {
  const c = r.c;
  const coilTable = `<table><thead><tr><th>Tube</th><th>Transfer</th><th>Outlet</th></tr></thead><tbody>${c.coils.map((a) => `<tr class="${s.length === a.length ? "chosen" : ""}"><td>${a.length} m</td><td>${f(a.kw)} kW</td><td>${a.pass ? "Liquid" : f(a.quality * 100, 1) + "% vapor"}</td></tr>`).join("")}</tbody></table>`;
  return {
    compressor: [
      "Compressor",
      "Compression raises the vapor pressure and temperature so heat can flow to the sink.",
      dl([
        ["Cylinder bore", s.bore + " mm"],
        ["Volumetric efficiency", f(c.vol * 100, 1) + "%"],
        ["Pressure ratio", f(c.ratio) + " : 1"],
        ["Isentropic efficiency", f(c.eta * 100, 1) + "%"],
        ["Mass flow", f(c.flow * 1000, 1) + " g/s"],
        ["Input at " + c.temp + " °C", f(c.power) + " kW"],
        ["Discharge temperature", f(c.points[1][1], 1) + " °C"],
      ]),
    ],
    condenser: [
      c.trans ? "Gas cooler & evaporator" : "Condenser & evaporator",
      "Required conductance against constant-temperature reservoirs. Each section uses a log-mean driving temperature difference.",
      dl([
        ["Evaporating temperature", f(c.te, 1) + " °C"],
        c.trans
          ? ["Gas cooler outlet", f(c.raw[2][0], 1) + " °C"]
          : ["Condensing temperature", f(c.tc, 1) + " °C"],
        ["Evaporator UA", f(c.uaL, 3) + " kW/K"],
        [c.trans ? "Gas cooler UA" : "Condenser UA", f(c.uaH, 3) + " kW/K"],
        c.trans
          ? ["Gas cooler temperature drop", f(c.raw[1][0] - c.raw[2][0], 1) + " K"]
          : ["Temperature lift", f(c.tc - c.te, 1) + " K"],
        c.trans ? ["Outlet approach", s.hot + " K"] : ["Subcooling", s.sc + " K"],
      ]) +
        (s.reference && c.coil
          ? '<p class="small">Independent reference tube check at 96 °C condensation</p>' + coilTable
          : ""),
    ],
    evap: [
      "Evaporator",
      "The source supplies heat as low-pressure refrigerant evaporates. Superheating raises the vapor temperature before compression.",
      dl([
        ["Source temperature", s.source + " °C"],
        ["Evaporation", f(c.te, 1) + " °C"],
        ["Superheat", s.sh + " K"],
        ["Suction pressure", barValue(c.points[0][2]) + " bar"],
        ["Heat absorbed", f(c.heat - c.power) + " kW"],
      ]),
    ],
    valve: [
      "Expansion valve",
      "Throttling reduces pressure at constant enthalpy. The outlet is a liquid–vapor mixture at evaporator pressure.",
      dl([
        ["Inlet pressure", barValue(c.points[2][2]) + " bar"],
        ["Outlet pressure", barValue(c.points[3][2]) + " bar"],
        ["Enthalpy", f(c.points[3][3], 1) + " kJ/kg"],
        ["Outlet quality", c.points[3][4]],
      ]),
    ],
  };
}
function renderCycle() {
  r = evaluate(s);
  showFeasibility(r);
  const trans = transcritical(s);
  $("h1").textContent = fluids[s.fluid] + " / " + (trans ? "Transcritical" : "Subcritical");
  $('[data-view="sensitivity"]').textContent = trans ? "Pressure sweep" : "Sink sweep";
  $("#export").disabled = !r.c;
  $("#simulation").classList.toggle("no-cycle", !r.c);
  if (!r.c) {
    $("#metrics").innerHTML = $("#statePanel").innerHTML = $("#details").innerHTML = "";
    $("#status").innerHTML = icon("CircleAlert", 16) + "Outside model";
    $("#status").classList.add("warn");
    $("#notice").innerHTML = "";
    draw();
    return;
  }
  metrics();
  $("#statePanel").innerHTML =
    "<h2>State points <small>Absolute pressure</small></h2>" + stateTable(r.c);
  draw();
  $("#status").innerHTML = r.ok
    ? icon("CircleCheck", 16) + "Meets limits"
    : icon("CircleAlert", 16) + r.issues.join(" · ");
  $("#status").classList.toggle("warn", !r.ok);
  $("#notice").innerHTML =
    !s.reference || !r.c.coil || r.c.coil.pass
      ? ""
      : `<div class="notice">${icon("CircleAlert")}<span>The ${s.length} m tube check predicts ${f(100 * r.c.coil.quality, 1)}% vapor at the outlet. Cycle results assume complete condensation.</span></div>`;
  if (r.search) {
    const message = !r.ok
      ? "No pressure meets both limits. Showing the highest unconstrained COP."
      : r.search.bound
        ? "Best COP is at the search boundary. Review the pressure bounds."
        : "";
    if (message) $("#notice").innerHTML = '<div class="notice">' + message + "</div>";
    $("#pressureNote").innerHTML =
      (r.ok ? "Best COP" : "Unconstrained peak") +
      " at <strong>" +
      f(r.c.high, 1) +
      ' bar</strong> · <button data-view="sensitivity">View sweep</button>';
  }
  const partsData = parts();
  $("#details").innerHTML = ["compressor", "condenser"]
    .map(
      (k) =>
        `<section class="card detail"><h2>${partsData[k][0]}<button data-part="${k}">Details ${icon("ArrowUpRight", 16)}</button></h2>${partsData[k][2]}</section>`,
    )
    .join("");
}
function modal(title, description, extra = "") {
  $("#content").innerHTML =
    `<h2 id="dialog-title">${title}<button class="square" id="close" aria-label="Close">${icon("X")}</button></h2><p>${description}</p>${extra}`;
  $("dialog").showModal();
}
function detail(id) {
  const [name, desc, data] = parts()[id];
  modal(
    name,
    desc,
    `<p class="small">${fluids[s.fluid]} · ${s.bore} mm · Sink at ${r.c.temp} °C</p>${data}`,
  );
}

function optimize() {
  $("#export").disabled = false;
  $("#optimize").innerHTML = `<section class="card criteria">
 <h2>Optimization criteria</h2>
 <p>${s.source} °C source → ${s.target} °C sink · ${Object.keys(fluids).length} fluids × ${bores.length} bores · ${s.compressor === "map" ? "Project correlation" : "Specified efficiencies"}</p>
 <div class="filterrow"><label>Rank by<select id="goal">${options(goals, goal)}</select></label>
 ${s.reference ? `<label>Reference tube<select id="sizing"><option value="fixed">Selected length (${s.length} m)</option><option value="auto" ${autoLength ? "selected" : ""}>Shortest passing tube (3–5 m)</option></select></label>` : ""}</div>
 </section><section class="card" id="ranking"></section>`;
  rank();
}
function rank() {
  ranking = compare(s, goal, autoLength);
  showFeasibility(ranking.find((x) => x.s.fluid === s.fluid && x.s.bore === s.bore));
  const results = ranking.filter((x) => x.ok),
    best = results[0],
    outside = ranking.filter((x) => !x.c && x.s.bore === bores[0]);
  $("#ranking").innerHTML =
    `<div class="recommend"><div><span>${results.length} of ${ranking.length} designs meet the limits</span>
 <h2>${best ? fluids[best.s.fluid] + " · " + best.s.bore + " mm" + (s.reference ? " · " + best.s.length + " m" : "") : "No feasible design"}</h2></div>
 ${best ? `<button class="primary" data-apply="0">Inspect cycle ${icon("ArrowRight", 16)}</button>` : "<span>Review the temperatures and design limits.</span>"}</div>
 <div class="scroll"><table><thead><tr><th>Fluid</th><th>Bore</th><th>Cycle</th><th>${s.reference ? "Tube" : "High side"}</th><th>COP</th><th>Capacity</th><th>Power</th><th>Result</th><th></th></tr></thead><tbody>
 ${ranking.map((x, i) => (!x.c ? "" : `<tr class="${!x.ok ? "excluded" : i === 0 ? "chosen" : ""}"><td>${fluids[x.s.fluid].split(" · ")[0]}${s.fluid === x.s.fluid && s.bore === x.s.bore ? " •" : ""}</td><td>${x.s.bore} mm</td><td>${x.c.trans ? "Transcritical" : "Subcritical"}</td><td>${s.reference ? (x.c.coil ? x.s.length + " m" : "—") : f(x.c.high, 1) + " bar"}</td><td>${f(x.c.cop)}</td><td>${f(x.c.heat)} kW</td><td>${f(x.c.power)} kW</td><td>${x.ok ? "Meets limits" : x.issues.join("<br>")}</td><td><button data-apply="${i}">View ${icon("ChevronRight", 14)}</button></td></tr>`)).join("")}</tbody></table></div>
 <p class="small">• Selected fluid and bore. Transcritical pressures use the selected manual setting or maximum feasible COP before ranking. Limits use unrounded values. Ties favor lower compressor power.</p>
 ${outside.length ? `<details open class="omitted"><summary>Outside the model · ${outside.length} fluids</summary>${outside.map((x) => `<p><b>${fluids[x.s.fluid]}</b> · ${x.issues[0]}</p>`).join("")}</details>` : ""}`;
}
function guide() {
  $("#guide").innerHTML = `<h2>Feasibility check</h2>
 <p>Set the source, sink and cycle type first. Open the count beside Refrigerant to see which fluids work and why others are excluded. The menu groups feasible fluids by cycle type. Expand the selected result to compare temperatures with fluid limits. Feasible means the model found a valid cycle with the current settings. Capacity, power and tube limits are assessed separately.</p>
 <h2>Cycle selection</h2>
 <p>VClookup solves a steady, single-stage vapor compression cycle with CoolProp HEOS (${CP.get_global_param_string("version")}). Pressures are absolute. The starting CO₂ case uses specified efficiencies and illustrative capacity and power limits.</p>
 <p>Source and sink are constant-temperature reservoirs. Evaporation occurs at source temperature minus source approach and superheat. The outlet of the high-side exchanger is at sink temperature plus sink approach.</p>
 <p>Automatic mode uses subcritical condensation if that outlet temperature plus the specified subcooling is at least 0.01 K below the critical temperature. Otherwise it selects transcritical operation. You can force either cycle. Evaporation must remain subcritical.</p>
 <h2>Pressure optimization</h2>
 <p>Above critical pressure, the gas cooler rejects sensible heat at constant pressure. There is no condensing plateau or subcooling specification. The solver evaluates high-side pressures above the critical pressure at 0.1 bar intervals within your bounds. The outlet temperature stays fixed. This is a reservoir model. A finite secondary flow or a heat exchanger pinch can shift the optimum.</p>
 <p>Maximize COP selects the highest heating COP satisfying both design limits. If no pressure meets both limits, the display identifies the unconstrained peak. A peak on a search boundary may move if the range is widened. Manual mode fixes pressure. The pressure sweep plots valid states within the search interval. The sink sweep in the CSV keeps the selected pressure fixed for transcritical operation.</p>
 <p>Compare designs screens all fluid and bore pairs. In automatic mode each fluid uses its own critical point. Pressure optimization runs before the selected ranking criterion. Limits screen each case without throttling the compressor.</p>
 <h2>Reading the plots</h2>
 <p>Follow the numbered states from compressor inlet (1) to discharge (2), high-side outlet (3), and valve outlet (4). Select either single chart to see vapor quality lines. The P–h plot uses logarithmic pressure. The T–s plot uses specific entropy. The critical point ends the saturation dome. Dashed isentropic compression provides an ideal reference.</p>
 <p>Both plots sample the same property states. The modeled compressor path applies the specified overall isentropic efficiency at each intermediate pressure. This interpolation gives the calculated endpoints. Heat rejection and absorption follow isobars. Valve expansion follows a constant enthalpy line. The phase map provides a separate saturation lookup.</p>
 <div class="formula">h₂ = h₁ + (h₂ₛ − h₁) / ηᵢₛ<br>Q̇H = ṁ (h₂ − h₃)<br>Ẇ = ṁ (h₂ − h₁)<br>h₄ = h₃<br>Heating COP = Q̇H / Ẇ</div>
 <h2>Component models</h2>
 <p>Mass flow uses suction density, volumetric efficiency and swept volume for four cylinders at 39.3 mm stroke and 24.275 cycles per second. Specify efficiencies or use the Group 12 pressure-ratio correlations. Using those correlations on other fluids or operating conditions is an extrapolation. Motor and auxiliary losses are excluded.</p>
 <p>Required conductance UA sums heat divided by log-mean driving temperature difference along each exchanger. The gas cooler uses 96 equal enthalpy increments to capture near-critical changes. The optional legacy tube screen applies only to the four original subcritical fluids at a 20 °C source, integer sinks of 20–93 °C, 2 K approaches, 2 K superheat, 1 K subcooling and the project compressor correlation. It checks an independent 96 °C condensation case.</p>
 <p>Use these estimates for preliminary comparisons. Pressure bounds are search inputs. The tool does not establish pressure ratings or operating safety. Confirm equipment envelopes, pressure losses and exchanger performance independently.</p>
 <p class="small">Further reading · <a href="https://doi.org/10.1016/j.energy.2025.134896">Zhao et al., thermodynamic analysis of transcritical CO₂ heat pumps</a></p>`;
}
function refresh() {
  syncInputs();
  if (page === "simulator") renderCycle();
  if (page === "optimize") optimize();
}
function route() {
  clearTimeout(screenTimer);
  if ($("dialog").open) $("dialog").close();
  page = location.hash === "#optimize" ? "optimize" : location.hash === "#guide" ? "guide" : "simulator";
  document.body.dataset.page = page;
  $("h1").textContent = {
    simulator: "Heat pump optimization",
    optimize: "Compare designs",
    guide: "Model guide",
  }[page];
  $$("nav a").forEach((el) => el.classList.toggle("active", el.hash === "#" + page));
  inputs();
  refresh();
  if (page === "guide") guide();
  expand(false);
  window.scrollTo(0, 0);
}
function expand(open) {
  $("#cycle").classList.toggle("wide", open);
  document.body.classList.toggle("expanded", open);
  const btn = $("#expand");
  btn.innerHTML = icon(open ? "Minimize2" : "Maximize2");
  btn.title = open ? "Collapse cycle" : "Expand cycle";
  btn.setAttribute("aria-label", btn.title);
}
function exportCSV() {
  const rows = [
    ["VClookup", page === "optimize" ? "Optimization" : "Cycle analysis"],
    ["CoolProp", CP.get_global_param_string("version")],
    ["Source C", s.source],
    ["Source approach K", s.cold],
    ["Sink approach K", s.hot],
    ["Superheat K", s.sh],
    ["Subcooling K (subcritical only)", s.sc],
    ["Compressor", s.compressor],
    ["Cycle selection", s.regime],
    ["Pressure mode", s.pressureMode],
    ["Minimum bar", s.pMin],
    ["Maximum bar", s.pMax],
    ["Manual bar", s.pressure],
    ["Tube filter", s.reference],
    ["Fixed isentropic %", s.compressor === "fixed" ? s.isentropic : ""],
    ["Fixed volumetric %", s.compressor === "fixed" ? s.volumetric : ""],
    ["Sink C", s.target],
    ["Min capacity kW", s.demand],
    ["Max power kW", s.limit],
  ];
  if (page === "optimize")
    rows.push(
      ["Goal", goals[goal]],
      ["Sizing", !s.reference ? "Off" : autoLength ? "Shortest passing" : "Fixed"],
    );
  rows.push(
    [],
    [
      "Fluid",
      "Bore mm",
      "Tube m",
      "COP",
      "Capacity kW",
      "Compressor kW",
      "Evaporator kW",
      "Flow kg/s",
      "Isentropic efficiency",
      "Pressure ratio",
      "Volumetric efficiency",
      "Evaporator UA kW/K",
      "High side UA kW/K",
      "Cycle",
      "High side bar abs",
      "Coil check kW at 96 C condensing",
      "Outlet",
      "Status",
    ],
  );
  for (const a of page === "optimize" ? ranking : [r]) {
    const c = a.c;
    if (!c) {
      rows.push([a.s.fluid, a.s.bore, ...Array(15).fill(""), a.issues.join(" / ")]);
      continue;
    }
    rows.push([
      a.s.fluid,
      a.s.bore,
      a.s.reference && c.coil ? a.s.length : "",
      c.cop,
      c.heat,
      c.power,
      c.heat - c.power,
      c.flow,
      c.eta,
      c.ratio,
      c.vol,
      c.uaL,
      c.uaH,
      c.trans ? "Transcritical" : "Subcritical",
      c.high,
      s.reference ? c.coil?.kw : "",
      !s.reference || !c.coil ? "" : c.coil.pass ? "Liquid" : c.coil.quality * 100 + "% vapor",
      a.issues.join(" / ") || "Meets limits",
    ]);
  }
  if (page === "simulator") {
    rows.push(
      [],
      [
        "Point",
        "Temperature C",
        "Absolute pressure bar",
        "Enthalpy kJ/kg",
        "Phase",
        "Entropy kJ/kg/K",
        "Density kg/m3",
        "Vapor fraction",
      ],
      ...r.c.points,
      [],
      ["Sink C", "Compressor kW", "Capacity kW", "Pressure ratio", "Heating COP", "Evaporator kW"],
    );
    sweep(s, r.c).forEach((p) => rows.push([p.t, p.power, p.heat, p.ratio, p.cop, p.source]));
    if (r.c.trans) {
      rows.push([], ["High side bar abs", "COP", "Capacity kW", "Power kW", "Meets limits"]);
      const scan = r.search || pressureScan(s);
      if (!scan.error)
        for (const point of r.search?.rows || pressureRows(s, scan))
          rows.push([point.p, point.cop, point.heat, point.power, point.ok]);
    }
    try {
      const curves = paths(fluidModel(s.fluid), r.c);
      const labels = [
        "1-2 Compression",
        "2-3 Heat rejection",
        "3-4 Expansion",
        "4-1 Heat absorption",
        "1-2s Isentropic reference",
      ];
      rows.push(
        [],
        [
          "Path",
          "Sample",
          "Temperature C",
          "Absolute pressure bar",
          "Enthalpy kJ/kg",
          "Entropy kJ/kg/K",
          "Density kg/m3",
          "Vapor fraction",
        ],
      );
      curves.forEach((segment, i) =>
        segment.forEach(([t, p, h, entropy, rho, q], j) =>
          rows.push([labels[i], j, t, p, h, entropy, rho, q >= 0 && q <= 1 ? q : ""]),
        ),
      );
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      rows.push(["Path samples unavailable"]);
    }
    if (view === "pt") {
      const m = fluidModel(s.fluid);
      rows.push(
        [],
        [
          "Saturation",
          "Temperature C",
          "Absolute pressure bar",
          "Enthalpy kJ/kg",
          "Entropy kJ/kg/K",
          "Density kg/m3",
          "Vapor fraction",
        ],
        ["Liquid", ...sat(m, probeT, 0)],
        ["Vapor", ...sat(m, probeT, 1)],
      );
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(
      [rows.map((row) => row.map((v) => String(v ?? "").replaceAll(",", " / ")).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  link.download = page === "optimize" ? "VClookup-optimization.csv" : "VClookup-cycle.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function readNum(el) {
  if (el.value === "") return +el.defaultValue;
  const n = Math.min(+el.max, Math.max(+el.min, el.valueAsNumber));
  return Number((Math.round(n / (+el.step || 1)) * (+el.step || 1)).toFixed(2));
}
document.addEventListener("change", (e) => {
  const el = e.target,
    { number } = el.dataset;
  if (el.id === "regime") {
    s.regime = el.value;
    refresh();
  }
  if (el.id === "surveyKey") {
    surveyKey = el.value;
    draw();
  }
  if (el.id === "probeT") {
    probeT = readNum(el);
    draw();
    return;
  }
  if (el.id === "reference") {
    s.reference = el.checked;
    refresh();
  }
  if (el.id === "compressor") {
    s.compressor = el.value;
    refresh();
  }
  if (number) {
    s[number] = readNum(el);
    refresh();
  }
  if (el.id === "fluid") selectFluid(el.value);
  if (el.id === "goal") {
    goal = el.value;
    rank();
  }
  if (el.id === "sizing") {
    autoLength = el.value === "auto";
    rank();
  }
});
function selectFluid(fluid) {
  s.fluid = fluid;
  probeT = null;
  refresh();
}
document.addEventListener("click", (e) => {
  if (e.target.hasAttribute("data-probe-start")) {
    const { probeStart, probeEnd } = e.target.dataset;
    const rect = e.target.getBoundingClientRect();
    const input = $("#probeT");
    input.value = +probeStart + ((+probeEnd - probeStart) * (e.clientX - rect.left)) / rect.width;
    probeT = readNum(input);
    draw();
    return;
  }
  const el = e.target.closest("button,[data-part],[data-state]");
  if (!el) return;
  const d = el.dataset;
  if (el.id === "fluid-list") reviewFluids();
  if (d.fluid) {
    $("dialog").close();
    selectFluid(d.fluid);
  }
  if (d.control) {
    if (d.control === "manual" && s.pressureMode !== "manual" && page === "simulator" && r.c?.trans)
      s.pressure = +r.c.high.toFixed(1);
    s.pressureMode = d.control;
    refresh();
  }
  if (d.view) {
    view = d.view;
    draw();
  }
  if (d.choice) {
    if (page === "optimize" && d.choice === "length") autoLength = false;
    s[d.choice] = +d.val;
    $$('[data-choice="' + d.choice + '"]').forEach((b) => b.setAttribute("aria-pressed", b === el));
    refresh();
  }
  if (d.info) modal(d.info, d.body);
  if (d.part) detail(d.part);
  if (d.state) {
    const [name, t, p, h, phase, entropy, rho] = r.c.points[d.state - 1];
    modal(
      "State " + d.state + " · " + name,
      phase,
      dl([
        ["Temperature", f(t, 1) + " °C"],
        ["Absolute pressure", barValue(p) + " bar"],
        ["Specific enthalpy", f(h, 2) + " kJ/kg"],
        ["Specific entropy", f(entropy, 4) + " kJ/kg·K"],
        ["Density", f(rho, 3) + " kg/m³"],
        ["Specific volume", f(1 / rho, 6) + " m³/kg"],
      ]),
    );
  }
  if (d.apply) {
    s = { ...ranking[+d.apply].s };
    probeT = null;
    view = "both";
    location.hash = "simulator";
  }
  if (el.id === "reset") {
    surveyKey = "cop";
    view = "both";
    s = { ...example };
    probeT = null;
    goal = "cop";
    autoLength = false;
    route();
  }
  if (el.id === "expand") expand(!document.body.classList.contains("expanded"));
  if (el.id === "close") $("dialog").close();
  if (el.id === "export") exportCSV();
});
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) $("dialog").close();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("dialog").open) expand(false);
  if (e.key === "Enter" && e.target.tagName === "INPUT") e.target.blur();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches(".component")) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }
});

for (const w of [619, 699])
  matchMedia("(max-width:" + w + "px)").onchange = () => {
    if (page === "simulator" && r) draw();
  };
loadCoolProp(document.currentScript.src)
  .then((engine) => {
    CP = engine;
    window.onhashchange = route;
    route();
    document.body.classList.remove("loading");
    $("#loading").remove();
  })
  .catch((error) => {
    $("#loading").textContent =
      "CoolProp could not start. Open the full package in a modern browser with WebAssembly enabled.";
    console.error(error);
  });
