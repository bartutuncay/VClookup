"use strict";
const blue = "#287de2",
  orange = "#ec6c28",
  teal = "#008a78",
  purple = "#8255d9";
const f = (x, d = 2) => Number(x).toFixed(d);
const barValue = (p) => (p < 0.01 ? p.toExponential(2) : f(p, p < 1 ? 4 : 2));
const svg = (viewBox, body, alt, css = "") =>
  `<svg class="${css}" viewBox="${viewBox}" aria-label="${alt}" role="group">${body}</svg>`;
const dot = (x, y, n, color) =>
  `<circle cx="${x}" cy="${y}" r="12.5" fill="white" stroke="${color}" stroke-width="2.1"/><text x="${x}" y="${y + 4.7}" text-anchor="middle" font-weight="700" font-size="13.5" fill="${color}">${n}</text>`;
function diagram(c) {
  const small = innerWidth < 620,
    edge = small ? 252 : 174,
    right = 920 - edge;
  const hv = small ? 132 : 96,
    y = 66,
    bottom = 2 * hv + y,
    mid = y + hv;
  const coil = (x, color, bg) => `<g transform="translate(${x},${mid}) scale(${small ? 0.78 : 1})">
    <rect x="-36" y="-48" width="72" height="96" rx="12" fill="${bg}" stroke="${color}" stroke-width="3"/>
    <path d="M0 -48V-34Q0 -29 6 -29H13A10 10 0 0 1 13 -9H-13A9 9 0 0 0 -13 9H13A10 10 0 0 1 13 29H6Q0 29 0 35V48" fill="none" stroke="${color}" stroke-width="4.5"/>
    </g>`;
  function component(id, shape, x, y, label, value, color) {
    return `<g class="component" role="button" tabindex="0" data-part="${id}" aria-label="${label} details">
      <title>Inspect ${label.toLowerCase()}</title>${shape}
      <g transform="translate(${x},${y}) scale(${small ? 0.95 : 1})" text-anchor="middle">
        <text font-weight="650" font-size="17" fill="#182737">${label}</text>
        <text y="23" font-size="16" font-weight="550" fill="${color}">${value}</text>
      </g></g>`;
  }
  let body = "";
  for (const hot of [false, true]) {
    const x = hot ? right : edge,
      sign = hot ? -1 : 1,
      color = hot ? orange : blue;
    body += `<path d="M460 ${y}H${x + 22 * sign}q${-22 * sign} 0 ${-22 * sign} 22V${bottom - 22}q0 22 ${22 * sign} 22H460" fill="none" stroke="${color}" stroke-width="4"/>`;
    for (const top of [true, false]) {
      const cy = top ? y : bottom,
        n = top ? (hot ? 2 : 1) : hot ? 3 : 4,
        cx = x + sign * (460 - edge) * 0.4;
      const p = c.points[n - 1];
      body += `<path d="M-7 -8L7 0L-7 8Z" fill="${color}" transform="translate(${cx + sign * (top ? 58 : -58)},${cy}) rotate(${top ? 0 : 180})"/>
        <g class="component" role="button" tabindex="0" data-state="${n}" aria-label="Point ${n}, ${p[0]}">
          ${dot(cx, cy, n, color)}
          <text x="${cx}" y="${cy + (top ? -26 : 34)}" font-size="${small ? 16 : 14.7}" text-anchor="middle" font-weight="500" fill="#455667">${f(p[1], 1)} °C · ${barValue(p[2])} bar</text>
        </g>`;
    }
  }
  body +=
    component(
      "evap",
      coil(edge, blue, "#eaf4ff"),
      small ? edge + 98 : 77,
      small ? mid : mid - 3,
      "Evaporator",
      f(c.heat - c.power) + " kW",
      blue,
    ) +
    component(
      "condenser",
      coil(right, orange, "#fff1e7"),
      small ? right - 98 : 843,
      small ? mid : mid - 3,
      c.trans ? "Gas cooler" : "Condenser",
      f(c.heat) + " kW",
      orange,
    ) +
    component(
      "compressor",
      `<g transform="translate(460,${y})" stroke="#0a8878" stroke-width="3.3" fill="#e2f7f2"><circle r="38"/><path d="M-26 -27L36 -10M-26 27L36 10" fill="none"/></g>`,
      460,
      y + 64,
      "Compressor",
      f(c.power) + " kW",
      teal,
    ) +
    component(
      "valve",
      `<g transform="translate(460,${bottom})" stroke="#405063" stroke-linejoin="round" stroke-width="3.4" fill="#eef2f6"><path d="M-28 -17L28 17V-17L-28 17Z"/><path d="M0 0V-23M-12 -23H12" stroke-linecap="round"/></g>`,
      460,
      small ? bottom - 42 : bottom + 44,
      "Expansion valve",
      "",
      "#41546b",
    );
  return svg(
    `${small ? "202 0 516" : "0 0 920"} ${bottom + 62}`,
    body,
    "Vapor compression cycle, clockwise from evaporator to compressor, condenser and expansion valve",
    "loop",
  );
}

// Pressure charts use absolute pressure on a logarithmic axis.
function ticks(lower, upper, count) {
  const gap = (upper - lower) / count;
  const unit = 10 ** Math.floor(Math.log10(gap));
  const step = unit * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => unit * k >= gap);
  const result = [];
  for (let k = Math.ceil(lower / step); k <= Math.floor(upper / step); k++) result.push(k * step);
  return result;
}
function propertyPlot(s, c, mode, probe = null, paired = false) {
  const isTS = mode === "ts",
    isPT = mode === "pt",
    m = fluidModel(s.fluid);
  const compact = paired || innerWidth < 700,
    width = compact ? 524 : 880;
  const left = 64,
    right = width - 28,
    top = 37,
    base = 286;
  const xi = isTS ? 3 : isPT ? 0 : 2,
    yi = isTS ? 0 : 1;
  const dome = envelope(
    m,
    Math.min(Math.min(c?.te ?? s.source, m.tc - 40) - 18, isPT && probe !== null ? probe - 1 : Infinity),
  );
  const { liquid, vapor } = dome,
    points = c?.raw ?? [];
  const all = [...liquid, ...vapor, ...points];
  if (c && !isPT) all.push(...c.hotPath, c.ideal);
  const xx = all.map((p) => p[xi]),
    yy = all.map((p) => p[yi]);
  const min = Math.min(...xx),
    max = Math.max(...xx),
    span = max - min;
  const x0 = min - 0.04 * span,
    x1 = max + (isPT ? 0.12 : 0.05) * span;
  const x = (v) => left + ((right - left) * (v - x0)) / (x1 - x0);
  const scale = isTS ? (v) => v : (v) => Math.log10(v);
  const bottom = scale(Math.min(...yy)),
    upper = scale(Math.max(...yy)),
    range = upper - bottom;
  const lo = bottom - 0.075 * range,
    hi = upper + 0.085 * range;
  const y = (v) => base - ((base - top) * (scale(v) - lo)) / (hi - lo);
  const xy = (p) => [x(p[xi]), y(p[yi])];
  const xyString = (p) =>
    xy(p)
      .map((v) => f(v))
      .join(",");
  const xCount = compact ? 5 : 8;
  const number = (v) =>
    Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(0) : Number(f(v, Math.abs(v) < 1 ? 3 : 2));
  const title = isTS
    ? "Specific entropy (kJ/kg·K)"
    : isPT
      ? "Temperature (°C)"
      : "Specific enthalpy (kJ/kg)";
  let body = '<g font-size="13" fill="#52667b">';
  for (const v of ticks(x0, x1, xCount)) {
    const px = x(v);
    body += `<path d="M${px} ${top}V${base}" stroke="#e8edf1"/><text x="${px}" y="${base + 21}" text-anchor="middle">${isTS ? f(v, 2) : Number(f(v, 1))}</text>`;
  }
  const yticks = [];
  if (isTS) yticks.push(...ticks(lo, hi, 6));
  else {
    for (let i = Math.floor(lo); i <= Math.ceil(hi); i++) {
      const factors =
        hi - lo < 1.4 ? [1, 1.5, 2, 3, 5, 7] : hi - lo < 3 ? [1, 2, 5] : hi - lo < 6 ? [1, 3] : [1];
      for (const k of factors) {
        const v = k * 10 ** i;
        if (y(v) >= top && y(v) <= base) yticks.push(v);
      }
    }
  }
  for (const v of yticks) {
    const py = y(v);
    body += `<path d="M${left} ${py}H${right}" stroke="#d9e2e9" stroke-dasharray="4 3"/><text x="${left - 8}" y="${py + 4}" text-anchor="end">${number(v)}</text>`;
  }
  body += `<text x="${left - 10}" y="21" text-anchor="middle">${isTS ? "°C" : "bar (log)"}</text><text x="${(left + right) / 2}" y="${base + 46}" text-anchor="middle">${title}</text></g>`;
  const poly = (data, color, w = 2, fill = "none", dash = "") =>
    `<polyline points="${data.map(xyString).join(" ")}" stroke="${color}" stroke-width="${w}" fill="${fill}" stroke-linejoin="round" stroke-dasharray="${dash}"/>`;
  const end = liquid.at(-1);
  if (isPT) {
    const edge = liquid.map(xyString).join(" ");
    body += `<polygon points="${edge} ${x(end[0])},${top} ${x(liquid[0][0])},${top}" fill="#d7eaff66"/>
   <polygon points="${edge} ${right},${y(end[1])} ${right},${base} ${x(liquid[0][0])},${base}" fill="#ffeddb70"/>
   <g font-size="14" font-weight="550" text-anchor="middle"><text x="${x(liquid[0][0]) + (x(end[0]) - x(liquid[0][0])) * 0.14}" y="74" fill="#2566ae">Liquid</text><text x="${left + (right - left) * 0.76}" y="248" fill="#b4531c">Vapor</text></g>`;
    if (c?.trans)
      body += `<path d="M${x(m.tc)} ${top}V${y(m.pc)}H${right}" fill="none" stroke="#8393a4" stroke-dasharray="5 4"/>`;
    body += poly(liquid, teal, 2.8);
    if (probe !== null) {
      const v = sat(m, probe, 0),
        px = x(probe),
        py = y(v[1]);
      body += `<path d="M${left} ${py}H${px}V${base}" fill="none" stroke="#006f66" stroke-dasharray="4 4"/><circle cx="${px}" cy="${py}" r="5" fill="white" stroke="#006f66" stroke-width="2"/>`;
    }
    body += `<rect data-probe-start="${liquid[0][0]}" data-probe-end="${end[0]}" x="${x(liquid[0][0])}" y="${top}" width="${x(end[0]) - x(liquid[0][0])}" height="${base - top}" fill="transparent" style="cursor:crosshair"><title>Select a saturation temperature</title></rect>`;
  } else {
    body += poly([...liquid, ...vapor.slice().reverse()], "#8297ac", 1.9, "none");
    if (!paired)
      for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
        const line = liquid.map((p, i) => p.map((a, j) => a + (vapor[i][j] - a) * fraction));
        body += poly(line, "#b8c6d4", 1, "none", "4 4");
      }
    if (c) {
      let seg;
      try {
        seg = paths(m, c);
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return '<p class="invalid">Intermediate states are unavailable at this lift. Inspect the state table for endpoint properties.</p>';
      }
      for (let i = 0; i < 4; i++) body += poly(seg[i], [teal, "#d26530", "#536375", "#3677c2"][i], 2.6);
      body += poly(seg[4], "#70859b", 1.6, "none", "5 3");
      const [cx, cy] = xy(c.ideal);
      body += `<circle cx="${cx}" cy="${cy}" r="3.8" fill="#70859b"><title>2s · Ideal isentropic discharge · ${f(c.ideal[2])} kJ/kg</title></circle>`;
    }
  }
  body += `<circle cx="${x(end[xi])}" cy="${y(end[yi])}" r="4.5" fill="#475569"><title>Critical point · ${f(m.tc)} °C · ${f(m.pc)} bar</title></circle>`;
  const placed = [];
  points.forEach((p, i) => {
    const [px, py] = xy(p),
      color = i === 0 || i === 3 ? blue : orange;
    let dx = px,
      dy = py;
    const offsets = isPT
      ? [
          [18, 16],
          [20, -17],
          [-18, -17],
          [-18, 16],
        ]
      : [
          [0, 0],
          [0, 0],
          [0, 0],
          [0, 0],
        ];
    for (const [ox, oy] of [
      offsets[i],
      [0, 0],
      [32, 0],
      [-32, 0],
      [0, -32],
      [0, 32],
      [32, 32],
      [-32, -32],
    ]) {
      dx = px + ox;
      dy = py + oy;
      if (
        dx > left - 6 &&
        dx < right + 6 &&
        dy > top - 10 &&
        dy < base + 2 &&
        placed.every(([u, v]) => Math.hypot(dx - u, dy - v) > 26)
      )
        break;
    }
    placed.push([dx, dy]);
    body += `<g class="component" tabindex="0" role="button" data-state="${i + 1}" aria-label="${c.points[i][0]}"><title>${c.points[i][0]} · ${f(p[0])} °C · ${barValue(p[1])} bar · ${f(p[2])} kJ/kg · ${f(p[3], 3)} kJ/kg·K</title><path d="M${px} ${py}L${dx} ${dy}" stroke="${color}" stroke-width="1.6"/><circle cx="${px}" cy="${py}" r="3" fill="${color}"/>${dot(dx, dy, i + 1, color)}</g>`;
  });
  return svg(
    `0 0 ${width} 346`,
    body,
    title + " and " + (isTS ? "temperature" : "absolute pressure"),
    "loop property",
  );
}
// One curve at a time. The horizontal axis uses real pressure, including gaps.
function sensitivity(rows, key, selected, isPressure) {
  if (rows.length < 2) return '<p class="invalid">Not enough valid points to plot this interval.</p>';
  const x0 = rows[0].x,
    x1 = rows.at(-1).x,
    low = Math.min(...rows.map((d) => d[key])),
    high = Math.max(...rows.map((d) => d[key]));
  const span = high - low || 1,
    X = (v) => 70 + ((v - x0) * 734) / (x1 - x0),
    Y = (v) => 267 - ((v - low) * 218) / span;
  let body = '<g font-size="13" fill="#51657a">';
  for (const v of ticks(low - 0.05 * span, high + 0.06 * span, 6))
    body += `<path d="M70 ${Y(v)}H804" stroke="#dfe6eb" stroke-dasharray="3 4"/><text x="61" y="${Y(v) + 4}" text-anchor="end">${Number(v.toPrecision(5))}</text>`;
  for (const v of ticks(x0, x1, 9))
    body += `<text x="${X(v)}" y="294" text-anchor="middle">${+v.toFixed(2)}</text>`;
  body += `<text x="70" y="26">${key === "cop" ? "Heating COP" : key === "heat" ? "Capacity (kW)" : "Power (kW)"}</text><text x="437" y="324" text-anchor="middle">${isPressure ? "High-side pressure (bar absolute)" : "Sink temperature (°C)"}</text></g>`;
  for (const active of [false, true]) {
    let d = "",
      pen = false;
    rows.forEach((p, i) => {
      if (active && !p.ok) {
        pen = false;
        return;
      }
      const gap = i && p.x - rows[i - 1].x > (isPressure ? 0.11 : 1.01);
      d += (pen && !gap ? "L" : "M") + f(X(p.x)) + " " + f(Y(p[key]));
      pen = true;
    });
    body += `<path d="${d}" stroke="${active ? teal : "#9faebc"}" fill="none" stroke-width="2.6"/>`;
  }
  const point = rows.find((p) => p.x === selected);
  if (point)
    body += `<path d="M${X(selected)} 38V278" stroke="#557188" stroke-dasharray="4 4"/><circle cx="${X(selected)}" cy="${Y(point[key])}" r="5" stroke="white" stroke-width="2" fill="#183e54"/>`;
  body +=
    '<rect data-survey="1" x="70" y="36" width="734" height="242" fill="transparent" style="cursor:crosshair"/>';
  return svg("0 0 852 334", body, "Performance sensitivity", "loop property");
}
function legend(label, color, dashed = false) {
  return `<span><b style="border-color:${color};border-style:${dashed ? "dashed" : "solid"}"></b>${label}</span>`;
}
