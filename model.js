"use strict";
// Browser-side HEOS solver. Use SI for flashes, engineering units in the UI.
let CP;
const fluids = {
  Isobutane: "R600a · Isobutane",
  Butane: "R600 · Butane",
  Isobutene: "Isobutene",
  DimethylEther: "RE170 · Dimethyl ether",
  Propane: "R290 · Propane",
  Propylene: "R1270 · Propylene",
  Ammonia: "R717 · Ammonia",
  CarbonDioxide: "R744 · CO₂",
  R32: "R32",
  R134a: "R134a",
  R152A: "R152a",
  R1234yf: "R1234yf",
  "R1234ze(E)": "R1234ze(E)",
  "R1234ze(Z)": "R1234ze(Z)",
  "R1233zd(E)": "R1233zd(E)",
  R245fa: "R245fa",
  R22: "R22",
  R125: "R125",
  Isopentane: "R601a · Isopentane",
  "n-Pentane": "R601 · Pentane",
};
const bores = [35, 40, 45, 50];
const defaults = {
  fluid: "Isobutane",
  bore: 40,
  length: 4,
  source: 20,
  target: 90,
  demand: 5,
  limit: 3,
  sh: 2,
  sc: 1,
  cold: 2,
  hot: 2,
  compressor: "map",
  isentropic: 72,
  volumetric: 80,
  reference: false,
  regime: "auto",
  pressureMode: "optimize",
  pressure: 100,
  pMin: 74,
  pMax: 140,
};
const example = {
  ...defaults,
  fluid: "CarbonDioxide",
  source: 10,
  target: 35,
  sh: 5,
  hot: 3,
  compressor: "fixed",
  limit: 25,
};
const states = new Map();
const K = 273.15;
class DomainError extends Error {}
function requireState(ok, message) {
  if (!ok) throw new DomainError(message);
}
function fluidModel(fluid) {
  if (!states.has(fluid)) {
    const eos = CP.factory("HEOS", fluid);
    states.set(fluid, {
      eos,
      tc: eos.T_critical() - K,
      pc: eos.p_critical() / 1e5,
      min: Math.max(eos.Ttriple(), eos.Tmin()) - K,
      max: eos.Tmax() - K,
    });
  }
  return states.get(fluid);
}
// Tuple: temperature (°C), pressure (bar abs), h (kJ/kg), s (kJ/kg/K), density, quality.
function flash(m, pair, a, b) {
  const e = m.eos;
  let updated = false;
  try {
    updated = e.safe_update(CP.input_pairs[pair + "_INPUTS"], a, b);
  } catch (err) {
    if (err instanceof Error && err.name === "TypeError") throw err;
    if (err instanceof WebAssembly.RuntimeError) throw err;
    if (err.L) CP.decrementExceptionRefcount(err);
  }
  requireState(
    updated,
    "Property flash outside the fluid model. Reduce the lift or change refrigerant.",
  );
  const row = [e.T() - K, e.p() / 1e5, e.hmass() / 1000, e.smass() / 1000, e.rhomass(), e.Q()];
  requireState(
    row.every(Number.isFinite) && row[0] <= m.max + 1e-5 && row[0] >= m.min - 1e-5,
    "Outside the temperature range of the fluid model.",
  );
  return row;
}
const sat = (m, t, q) => flash(m, "QT", q, t + K);
const pt = (m, p, t) => flash(m, "PT", p * 1e5, t + K);
const hp = (m, h, p) => flash(m, "HmassP", h * 1000, p * 1e5);
const ps = (m, p, s) => flash(m, "PSmass", p * 1e5, s * 1000);

function transcritical(s) {
  return (
    s.regime === "trans" ||
    (s.regime === "auto" && s.target + s.hot + s.sc >= fluidModel(s.fluid).tc - 0.01)
  );
}
// Check reservoir inputs before any property flashes or high-side pressure search.
function checkFeasibility(s, pressure) {
  const m = fluidModel(s.fluid);
  const te = s.source - s.cold - s.sh,
    trans = transcritical(s),
    outlet = s.target + s.hot,
    tc = trans ? null : outlet + s.sc,
    start = Math.max(Math.round(s.pMin * 10), Math.floor(m.pc * 10) + 1),
    end = Math.round(s.pMax * 10);
  const issues = [];
  // Round corrective limits inward to the next selectable 0.1 °C.
  const below = (t) => ((Math.ceil(t * 10) - 1) / 10).toFixed(1);
  const above = (t) => ((Math.floor(t * 10) + 1) / 10).toFixed(1);
  if (s.target < s.source)
    issues.push("Set the sink at or above the source for heating.");
  else if (!trans && tc <= te + 0.05)
    issues.push("Condensation must be more than 0.05 K above evaporation.");
  if (te <= m.min + 0.001)
    issues.push("Evaporation is below the fluid range. Raise the source to at least " +
      above(m.min + 0.001 + s.cold + s.sh) + " °C.");
  if (te >= m.tc - 0.01)
    issues.push("Evaporation is too close to or above the critical point. Lower the source to " +
      below(m.tc - 0.01 + s.cold + s.sh) + " °C or less.");
  if (!trans && tc >= m.tc - 0.01)
    issues.push("Condensation requires a sink at or below " +
      below(m.tc - 0.01 - s.hot - s.sc) + " °C. Lower the sink or choose Automatic.");
  if (trans && outlet > m.max)
    issues.push("Gas cooler outlet exceeds the fluid model range. Lower the sink to " +
      (Math.floor((m.max - s.hot) * 10) / 10).toFixed(1) + " °C or less.");
  if (trans && pressure === undefined && s.pressureMode === "optimize") {
    if (start >= end)
      issues.push("Choose a pressure interval with at least two points above " +
        m.pc.toFixed(3) + " bar absolute.");
  } else if (trans && !((pressure ?? s.pressure) > m.pc)) {
    issues.push("High-side pressure must exceed " + m.pc.toFixed(3) + " bar absolute.");
  }
  return { ok: !issues.length, issues, te, tc, outlet, trans, start, end };
}
function solve(s, pressure = s.pressure, screen = false) {
  const m = fluidModel(s.fluid);
  const { ok, issues, te, tc, outlet, trans } = checkFeasibility(s, pressure);
  if (!ok) return { error: issues[0], issues };
  const g1 = sat(m, te, 1),
    f3 = trans ? null : sat(m, tc, 0),
    g2 = trans ? null : sat(m, tc, 1);
  const p1 = g1[1],
    p2 = trans ? pressure : f3[1],
    ratio = p2 / p1;
  const a = s.sh ? pt(m, p1, te + s.sh) : g1;
  const d = trans ? pt(m, p2, outlet) : s.sc ? pt(m, p2, tc - s.sc) : f3;
  const fixed = s.compressor === "fixed";
  const vol = fixed ? s.volumetric / 100 : 1 - 0.08244 * (ratio - 1) ** 0.72773;
  const eta = fixed
    ? s.isentropic / 100
    : 0.66981 - 0.6 / (ratio - 0.01466) ** (0.00838 * p1 * 100) - 0.00102 * ratio ** 1.8;
  requireState(
    eta > 0 && eta <= 1 && vol > 0 && vol <= 1,
    "Compressor correlation out of range. Use specified efficiencies or reduce lift.",
  );
  const ideal = ps(m, p2, a[3]);
  const h2 = a[2] + (ideal[2] - a[2]) / eta;
  requireState(trans || h2 >= g2[2] - 1e-8, "Wet discharge. Increase superheat or change fluid.");
  const b = !trans && Math.abs(h2 - g2[2]) < 1e-8 ? g2 : hp(m, h2, p2),
    e = hp(m, d[2], p1);
  requireState(
    e[5] >= 0 && e[5] < 1 && a[2] > e[2] && h2 > a[2],
    "No valid two-phase expansion. Adjust lift or subcooling.",
  );
  requireState(
    !trans || b[0] > m.tc,
    "Discharge below the critical temperature. Increase pressure or select subcritical operation.",
  );
  requireState(b[0] >= d[0] - 1e-6 && h2 > d[2], "No heat rejection at this pressure.");
  const specificWork = h2 - a[2],
    specificHeat = h2 - d[2];
  const massPerArea = ((a[4] * vol * (Math.PI / 4) * 0.0393 * 48.55) / 2) * 4;
  // Integrate dQ / deltaT for three isobaric sections against isothermal reservoirs.
  function ua(from, to, boundary) {
    const d1 = Math.abs(from[0] - boundary),
      d2 = Math.abs(to[0] - boundary);
    return (
      Math.abs(from[2] - to[2]) * (Math.abs(d1 - d2) < 1e-7 ? 1 / d1 : Math.log(d1 / d2) / (d1 - d2))
    );
  }
  if (screen) return { specificWork, specificHeat, massPerArea, cop: specificHeat / specificWork };
  // Integrate the actual high-side isobar in enthalpy space, including
  // the near-critical region where the gas cooler heat capacity varies.
  const hotPath = trans
    ? isobar(m, b, d, 96)
    : [...isobar(m, b, g2, 24), f3, ...isobar(m, f3, d, 12).slice(1)];
  const condenser = hotPath.slice(1).reduce((total, v, i) => total + ua(hotPath[i], v, s.target), 0);
  const evaporator = ua(e, g1, s.source) + ua(g1, a, s.source);
  const phases = [
    s.sh ? "Superheated vapor" : "Saturated vapor",
    trans
      ? b[0] > m.tc
        ? "Supercritical"
        : "Compressed liquid"
      : b === g2
        ? "Saturated vapor"
        : "Superheated vapor",
    trans
      ? d[0] > m.tc
        ? "Supercritical"
        : "Compressed liquid"
      : s.sc
        ? "Subcooled liquid"
        : "Saturated liquid",
    (100 * e[5]).toFixed(1) + "% vapor",
  ];
  const labels = [
    "Compressor inlet",
    "Compressor outlet",
    trans ? "Gas cooler outlet" : "Condenser outlet",
    "Valve outlet",
  ];
  const raw = [a, b, d, e],
    points = raw.map(([t, p, h, entropy, rho, x], i) => [
      labels[i],
      t,
      p,
      h,
      phases[i],
      entropy,
      rho,
      x < 0 || x > 1 ? null : x,
    ]);
  return {
    temp: s.target,
    trans,
    high: p2,
    hotPath,
    te,
    tc,
    eta,
    vol,
    ratio,
    ideal,
    raw,
    points,
    g1,
    f3,
    g2,
    massPerArea,
    specificWork,
    specificHeat,
    condenser,
    evaporator,
    cop: specificHeat / specificWork,
  };
}
function referenceConditions(s) {
  return (
    !transcritical(s) &&
    s.source === 20 &&
    s.target >= 20 &&
    s.target <= 93 &&
    Number.isInteger(s.target) &&
    s.compressor === "map" &&
    s.cold === 2 &&
    s.hot === 2 &&
    s.sc === 1 &&
    s.sh === 2
  );
}
function size(s, base) {
  const flow = base.massPerArea * (s.bore / 1000) ** 2;
  const key = s.fluid + s.bore;
  const coils =
    referenceConditions(s) && referenceCoils[3][key]
      ? [3, 4, 5].map((length) => {
          const [kw, quality] = referenceCoils[length][key][s.target - 20];
          return { length, kw, quality, pass: quality === -998 || quality === 0 };
        })
      : [];
  return {
    ...base,
    flow,
    heat: flow * base.specificHeat,
    power: flow * base.specificWork,
    uaH: flow * base.condenser,
    uaL: flow * base.evaporator,
    coils,
    coil: coils[s.length - 3],
  };
}
function attempt(s, p = s.pressure, screen = false) {
  try {
    return solve(s, p, screen);
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    throw err;
  }
}
function evaluate(s, base = null) {
  if (!base && transcritical(s) && s.pressureMode === "optimize")
    return bestPressure(s, pressureScan(s));
  base ??= attempt(s);
  if (base.error) return { s, c: null, ok: false, issues: base.issues ?? [base.error] };
  const c = size(s, base),
    issues = [];
  if (c.heat < s.demand) issues.push("Below capacity");
  if (c.power > s.limit) issues.push("Over power limit");
  if (s.reference) {
    if (!c.coil) issues.push("No tube data");
    else if (!c.coil.pass) issues.push("Wet outlet");
  }
  return { s, c, issues, ok: !issues.length };
}
const noGasCoolerCycle =
  "No valid gas cooler cycle in this pressure interval. Check the outlet temperature, lift and pressure bounds.";

// A single valid cycle establishes feasibility. Only the selected design needs
// the COP optimum. Yield between pressure trials to keep the controls usable.
function* screenFluid(s) {
  const { ok, issues, trans, start, end } = checkFeasibility(s);
  if (!ok) return { trans, error: issues[0] };
  if (!trans || s.pressureMode === "manual") return { trans, error: attempt(s).error };
  // Try the midpoint and upper bound first, then exhaust the same 0.1 bar
  // grid as pressureScan before excluding a fluid.
  const mid = Math.floor((start + end) / 2);
  if (!attempt(s, mid / 10).error) return { trans };
  for (let tick = end; tick >= start; tick--) {
    if (tick === mid) continue;
    yield;
    if (!attempt(s, tick / 10).error) return { trans };
  }
  return { trans, error: noGasCoolerCycle };
}
function compare(s, goal, autoLength) {
  const results = Object.keys(fluids).flatMap((fluid) => {
    const trial = { ...s, fluid },
      scan = transcritical(trial) && s.pressureMode === "optimize" ? pressureScan(trial) : null;
    const base = scan ? null : attempt(trial);
    return bores.map((bore) => {
      const design = { ...s, fluid, bore };
      if (scan) return bestPressure(design, scan);
      if (s.reference && autoLength && !base.error)
        design.length = size(design, base).coils.find((a) => a.pass)?.length ?? 5;
      return evaluate(design, base);
    });
  });
  const score = ({ c }) => (!c ? Infinity : goal === "power" ? c.power : -c[goal]);
  return results.sort(
    (a, b) =>
      Number(!a.c) - Number(!b.c) ||
      a.issues.length - b.issues.length ||
      Math.round((score(a) - score(b)) * 1e10) ||
      (a.c?.power || 0) - (b.c?.power || 0) ||
      a.s.length - b.s.length,
  );
}
// Stop at an invalid point so the sensitivity plot never bridges a gap.
function sweep(s, c) {
  s = { ...s, regime: c.trans ? "trans" : "sub", pressure: c.high };
  const row = (t, base) => ({
    t,
    power: base.power,
    heat: base.heat,
    ratio: base.ratio,
    cop: base.cop,
    source: base.heat - base.power,
  });
  const result = [row(s.target, c)];
  for (const dir of [-1, 1])
    for (let i = 1; i <= 30; i++) {
      const t = +(s.target + dir * i).toFixed(1);
      if (t < s.source || t > 220) break;
      const trial = { ...s, target: t },
        base = attempt(trial, trial.pressure, true);
      if (base.error) break;
      const p = row(t, size(trial, base));
      if (dir === 1) result.push(p);
      else result.unshift(p);
    }
  return result;
}
// Each chart uses the same flashes as the cycle calculation.
function envelope(m, min) {
  const start = Math.max(m.min + 0.03, Math.min(m.tc - 1, min));
  if (m.dome?.start === start) return m.dome;
  const liquid = [],
    vapor = [];
  for (let i = 0; i <= 84; i++) {
    const t = start + (m.tc - 0.001 - start) * (1 - (1 - i / 84) ** 2);
    liquid.push(sat(m, t, 0));
    vapor.push(sat(m, t, 1));
  }
  return (m.dome = { liquid, vapor, start });
}
function isobar(m, start, end, n) {
  const path = [start];
  if (Math.abs(start[2] - end[2]) > 1e-7) {
    for (let i = 1; i < n; i++) path.push(hp(m, start[2] + ((end[2] - start[2]) * i) / n, start[1]));
  }
  path.push(end);
  return path;
}
function paths(m, c) {
  if (c.path) return c.path;
  const [a, b, d, e] = c.raw,
    comp = [a],
    ideal = [a],
    valve = [d];
  for (let i = 1; i < 48; i++) {
    const p = a[1] * c.ratio ** (i / 48);
    const rev = ps(m, p, a[3]);
    ideal.push(rev);
    comp.push(hp(m, a[2] + (rev[2] - a[2]) / c.eta, p));
    valve.push(hp(m, d[2], b[1] / c.ratio ** (i / 48)));
  }
  return (c.path = [
    [...comp, b],
    c.hotPath,
    [...valve, e],
    [e, ...isobar(m, c.g1, a, 12)],
    [...ideal, c.ideal],
  ]);
}
// Thermodynamic states and COP are independent of bore. One pressure
// scan can be reused when comparing all four compressor sizes.
const pressureCache = new Map();
function pressureScan(s) {
  // The pressure sweep also calls this when the design uses manual pressure.
  const { ok, issues, start, end } = checkFeasibility({ ...s, pressureMode: "optimize" });
  if (!ok) return { error: issues[0], issues };
  const key = [
    s.fluid,
    s.source,
    s.target,
    s.hot,
    s.cold,
    s.sh,
    s.compressor,
    s.isentropic,
    s.volumetric,
    start,
    end,
  ].join("/");
  if (pressureCache.has(key)) return pressureCache.get(key);
  const rows = [];
  for (let i = start; i <= end; i++) {
    const p = i / 10,
      base = attempt(s, p, true);
    if (!base.error) rows.push({ p, ...base });
  }
  const scan = rows.length
    ? { rows, start: start / 10, end: end / 10 }
    : { error: noGasCoolerCycle };
  if (pressureCache.size >= 30) pressureCache.delete(pressureCache.keys().next().value);
  pressureCache.set(key, scan);
  return scan;
}
function pressureRows(s, scan) {
  return scan.rows.map(({ p, massPerArea, specificHeat, specificWork, cop }) => {
    const flow = massPerArea * (s.bore / 1000) ** 2,
      power = flow * specificWork,
      heat = flow * specificHeat;
    return { p, cop, heat, power, ok: power <= s.limit && heat >= s.demand };
  });
}
function bestPressure(s, scan) {
  if (scan.error) return evaluate(s, scan);
  const rows = pressureRows(s, scan);
  const best = rows.reduce((a, b) => (a.ok !== b.ok ? (b.ok ? b : a) : b.cop > a.cop ? b : a));
  const result = evaluate(s, attempt(s, best.p));
  result.search = {
    rows,
    start: scan.start,
    end: scan.end,
    feasible: best.ok,
    bound: best.p === scan.start || best.p === scan.end,
  };
  return result;
}
