#!/usr/bin/env node
// One-off Reddit graphic: sticker price new vs. the engine's estimated value at N years old.
// Reads the depreciation engine straight out of ../../index.html, so the numbers are the site's own.
//
//   node graphics/new-vs-used/build.js            -> new-vs-used.png (+ .svg) next to this file
//   node graphics/new-vs-used/build.js --year 2020
//
// Needs Node and Playwright (for the PNG). No other dependencies.
const fs = require('fs');
const path = require('path');

// ── Settings ────────────────────────────────────────────────────────────────
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const YEAR = +arg('year', 2018);           // model year to value today
const CAP = 130000;                        // versions with a sticker above this are left off the chart
const HERO_LOSER = ['Tesla', 'Model S', 'Plaid'];      // the pricey car in the headline
const HERO_KEEPER = ['Toyota', 'Tacoma', 'SR'];        // the cheap car that ends up worth more
const LABELS = [                           // other cars named on both sides: [make, model, trim, display name]
  ['Mercedes-Benz', 'S-Class', 'S 580', 'Mercedes S-Class S 580'],
  ['Porsche', '911', 'Carrera', 'Porsche 911 Carrera'],
  ['BMW', 'X5', 'xDrive40i', 'BMW X5 xDrive40i'],
  ['Ford', 'F-150', 'XLT', 'Ford F-150 XLT'],
  ['Honda', 'Civic', 'LX', 'Honda Civic LX'],
];
const BRAND = 'Will This Car Bone Me?';

// ── Data: run the site's engine ─────────────────────────────────────────────
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const start = html.indexOf('LOTTRACK-ENGINE-START'), end = html.indexOf('LOTTRACK-ENGINE-END');
if (start < 0 || end < 0) throw new Error('engine markers not found in index.html');
const engineSrc = html.slice(html.indexOf('\n', start), html.lastIndexOf('\n', end));
const { DB, predict } = new Function(engineSrc + '\n;return {DB,predict};')();

const all = [];
for (const make of Object.keys(DB)) for (const model of Object.keys(DB[make])) {
  const d = DB[make][model];
  if (!d.y.includes(YEAR)) continue;
  for (const [trim] of d.t) {
    const r = predict({ make, model, year: YEAR, trim });   // mileage left at the segment average
    if (r) all.push({ make, model, trim, msrp: r.msrp, val: r.presentValue, kept: r.presentValue / r.msrp, age: r.age });
  }
}
if (!all.length) throw new Error('no vehicles for model year ' + YEAR);
const AGE = all[0].age;
const rows = all.filter(r => r.msrp <= CAP);
const hidden = all.length - rows.length;
const nModels = new Set(rows.map(r => r.make + '|' + r.model)).size;
const find = ([make, model, trim]) => {
  const r = rows.find(x => x.make === make && x.model === model && x.trim === trim);
  if (!r) throw new Error(`not in the ${YEAR} data: ${make} ${model} ${trim}`);
  return r;
};
const loser = find(HERO_LOSER), keeper = find(HERO_KEEPER);
if (!(loser.msrp > keeper.msrp && loser.val < keeper.val)) throw new Error('headline pair does not flip — pick another');

// ── Colour: share of sticker kept, diverging around the typical car ─────────
const sorted = rows.map(r => r.kept).sort((a, b) => a - b);
const MID = Math.round(sorted[Math.floor(sorted.length / 2)] * 20) / 20;   // median, to the nearest 5 points
const SPAN = 0.15;                                                           // poles sit 15 points either side
const C = { bg: '#0a0f1a', ink: '#f1f5f9', ink2: '#a3b0c2', ink3: '#6b7a90', grid: '#172033',
            lo: '#eb6263', mid: '#5d687d', hi: '#338ced' };
const toLab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const toHex = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return '#' + lin.map(c => { c = Math.max(0, Math.min(1, c)); c = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(c * 255).toString(16).padStart(2, '0'); }).join('');
};
const mix = (a, b, t) => { const A = toLab(a), B = toLab(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
const lean = kept => Math.max(-1, Math.min(1, (kept - MID) / SPAN));     // -1 lost most … +1 kept most
const colour = kept => { const t = lean(kept); return mix(C.mid, t < 0 ? C.lo : C.hi, Math.abs(t)); };

// ── Geometry ────────────────────────────────────────────────────────────────
const W = 1080, H = 1350, XL = 306, XR = 806, YT = 372, YB = 1214;
const y = v => YB - (v / CAP) * (YB - YT);
const curve = r => `M${XL},${y(r.msrp).toFixed(1)} C${(XL + XR) / 2},${y(r.msrp).toFixed(1)} ${(XL + XR) / 2},${y(r.val).toFixed(1)} ${XR},${y(r.val).toFixed(1)}`;
const money = v => '$' + (Math.round(v / 100) * 100).toLocaleString('en-US');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Labels: keep each as close to its dot as possible without overlapping its neighbours.
function spread(items, lo, hi) {
  const blocks = items.slice().sort((a, b) => a.want - b.want).map(it => ({ items: [it], h: it.h, c: it.want }));
  const fit = b => { b.c = Math.max(lo + b.h / 2, Math.min(hi - b.h / 2, b.c)); return b; };
  blocks.forEach(fit);
  for (let i = 0; i < blocks.length - 1;) {
    const a = blocks[i], b = blocks[i + 1];
    if (a.c + a.h / 2 > b.c - b.h / 2) {
      const want = [...a.items, ...b.items], h = a.h + b.h;
      let off = -h / 2, sum = 0;
      for (const it of want) { sum += it.want - (off + it.h / 2); off += it.h; }
      blocks.splice(i, 2, fit({ items: want, h, c: sum / want.length }));
      i = Math.max(0, i - 1);
    } else i++;
  }
  for (const b of blocks) { let off = b.c - b.h / 2; for (const it of b.items) { it.y = off + it.h / 2; off += it.h; } }
}
const named = [
  { r: loser, name: `${loser.make} ${loser.model} ${loser.trim}`, hero: true },
  { r: keeper, name: `${keeper.make} ${keeper.model} ${keeper.trim}`, hero: true },
  ...LABELS.map(l => ({ r: find(l), name: l[3], hero: false })),
];
const side = key => {
  const items = named.map(n => ({ ...n, want: y(n.r[key]), h: n.hero ? 68 : 48 }));
  spread(items, YT - 10, YB + 26);
  return items;
};
const label = (it, left) => {
  const x = left ? XL : XR, dir = left ? -1 : 1, tx = x + dir * 30, dotY = it.want, v = left ? it.r.msrp : it.r.val;
  const lead = `M${x + dir * 7},${dotY.toFixed(1)} C${x + dir * 18},${dotY.toFixed(1)} ${x + dir * 14},${it.y.toFixed(1)} ${x + dir * 25},${it.y.toFixed(1)}`;
  const anchor = left ? 'end' : 'start';
  return `<path d="${lead}" class="lead"/>` + (it.hero
    ? `<text x="${tx}" y="${(it.y + 5).toFixed(1)}" text-anchor="${anchor}" class="halo heroPrice">${money(v)}</text><text x="${tx}" y="${(it.y + 28).toFixed(1)}" text-anchor="${anchor}" class="halo heroName">${esc(it.name)}</text>`
    : `<text x="${tx}" y="${(it.y + 1).toFixed(1)}" text-anchor="${anchor}" class="halo price">${money(v)}</text><text x="${tx}" y="${(it.y + 19).toFixed(1)}" text-anchor="${anchor}" class="halo name">${esc(it.name)}</text>`);
};

// ── Draw ────────────────────────────────────────────────────────────────────
const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const rest = rows.filter(r => r !== loser && r !== keeper)      // fixed shuffle: no colour gets to sit on top in the dense part
  .map(r => [hash(r.make + r.model + r.trim), r]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
const lines = rest.map(r => {
  const s = Math.abs(lean(r.kept)), col = colour(r.kept);
  return `<path d="${curve(r)}" stroke="${col}" stroke-width="${(1 + 0.3 * s).toFixed(2)}" stroke-opacity="${(0.34 + 0.36 * s).toFixed(2)}"/>`;
}).join('');
const dots = rest.map(r => {
  const col = colour(r.kept), o = (0.5 + 0.3 * Math.abs(lean(r.kept))).toFixed(2);
  return `<circle cx="${XL}" cy="${y(r.msrp).toFixed(1)}" r="2" fill="${col}" fill-opacity="${o}"/><circle cx="${XR}" cy="${y(r.val).toFixed(1)}" r="2" fill="${col}" fill-opacity="${o}"/>`;
}).join('');
const hero = r => {
  const col = colour(r.kept);
  return `<path d="${curve(r)}" stroke="${C.bg}" stroke-width="11" stroke-opacity="0.9"/><path d="${curve(r)}" stroke="${col}" stroke-width="6"/>`
    + [[XL, r.msrp], [XR, r.val]].map(([cx, v]) => `<circle cx="${cx}" cy="${y(v).toFixed(1)}" r="7.5" fill="${col}" stroke="${C.bg}" stroke-width="3"/>`).join('');
};
const ticks = []; for (let v = 0; v <= CAP; v += 20000) ticks.push(v);
const grid = ticks.map(v => `<line x1="92" x2="${XR}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}"/><text x="48" y="${y(v) + 4}" class="tick">${v ? '$' + v / 1000 + 'K' : '$0'}</text>`).join('');

const pct = v => Math.round(v * 100) + '%';
const LX = 512, LW = 286, LY = 404;                    // legend sits in the empty top-right of the plot
const legend = `<text x="${LX}" y="${LY}" class="legTitle">Share of sticker price kept</text>
  <rect x="${LX}" y="${LY + 12}" width="${LW}" height="8" rx="4" fill="url(#ramp)"/>
  <text x="${LX}" y="${LY + 40}" class="leg">${pct(MID - SPAN)} or less</text>
  <text x="${LX + LW / 2}" y="${LY + 40}" text-anchor="middle" class="leg">${pct(MID)} typical</text>
  <text x="${LX + LW}" y="${LY + 40}" text-anchor="end" class="leg">${pct(MID + SPAN)} or more</text>`;

const brandOf = r => r.make.replace('Mercedes-Benz', 'Mercedes');
const title1 = `A ${money(loser.msrp)} ${brandOf(loser)} ends up worth`;
const title2 = `less than a ${money(keeper.msrp)} ${brandOf(keeper)}`;
const subtitle = `${rows.length} versions of ${nModels} cars: today's sticker price, and estimated value at ${AGE} years old`;
const note = [
  `New: 2025 MSRP by trim (Edmunds). ${AGE} years old: modeled resale value at average mileage,`,
  `built on iSeeCars depreciation data. Estimates, not listings. Covers models on sale in ${YEAR};`,
  `${hidden} version${hidden === 1 ? '' : 's'} with a sticker over $${CAP / 1000}K not shown.`,
];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif">
<defs>
  <linearGradient id="ramp"><stop offset="0" stop-color="${C.lo}"/><stop offset="0.5" stop-color="${C.mid}"/><stop offset="1" stop-color="${C.hi}"/></linearGradient>
  <radialGradient id="glowA" cx="0.15" cy="0" r="0.75"><stop offset="0" stop-color="#06b6d4" stop-opacity="0.10"/><stop offset="1" stop-color="#06b6d4" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowB" cx="0.9" cy="1" r="0.7"><stop offset="0" stop-color="#3b82f6" stop-opacity="0.09"/><stop offset="1" stop-color="#3b82f6" stop-opacity="0"/></radialGradient>
</defs>
<style>
  text { fill: ${C.ink}; }
  .title { font-size: 55px; font-weight: 900; letter-spacing: -0.025em; }
  .sub { font-size: 21.5px; font-weight: 500; fill: ${C.ink2}; }
  .col { font-size: 21px; font-weight: 800; }
  .colSub { font-size: 14px; font-weight: 500; fill: ${C.ink3}; }
  .tick { font-size: 13px; font-weight: 500; fill: ${C.ink3}; font-variant-numeric: tabular-nums; }
  .halo { paint-order: stroke; stroke: ${C.bg}; stroke-width: 5px; stroke-linejoin: round; }
  .price { font-size: 21px; font-weight: 800; }
  .name { font-size: 15px; font-weight: 500; fill: ${C.ink2}; }
  .heroPrice { font-size: 38px; font-weight: 900; letter-spacing: -0.02em; }
  .heroName { font-size: 18px; font-weight: 800; }
  .lead { fill: none; stroke: ${C.ink3}; stroke-width: 1.2; }
  .legTitle { font-size: 15px; font-weight: 700; }
  .leg { font-size: 13.5px; font-weight: 500; fill: ${C.ink2}; }
  .brand { font-size: 25px; font-weight: 900; letter-spacing: -0.01em; }
  .note { font-size: 12.5px; font-weight: 400; fill: ${C.ink3}; }
</style>
<rect width="${W}" height="${H}" fill="${C.bg}"/><rect width="${W}" height="${H}" fill="url(#glowA)"/><rect width="${W}" height="${H}" fill="url(#glowB)"/>
<text x="56" y="118" class="title">${esc(title1)}</text>
<text x="56" y="182" class="title">${esc(title2)}</text>
<text x="56" y="230" class="sub">${esc(subtitle)}</text>
<text x="${XL}" y="312" text-anchor="middle" class="col">New</text>
<text x="${XL}" y="333" text-anchor="middle" class="colSub">today's sticker</text>
<text x="${XR}" y="312" text-anchor="middle" class="col">${AGE} years old</text>
<text x="${XR}" y="333" text-anchor="middle" class="colSub">estimated value</text>
${grid}
<g fill="none" stroke-linecap="round">${lines}</g>
${dots}
<g fill="none" stroke-linecap="round">${hero(loser)}${hero(keeper)}</g>
${legend}
${side('msrp').map(it => label(it, true)).join('')}
${side('val').map(it => label(it, false)).join('')}
<text x="56" y="1298" class="brand">🚗 ${esc(BRAND)}</text>
${note.map((t, i) => `<text x="${W - 56}" y="${1274 + i * 18}" text-anchor="end" class="note">${esc(t)}</text>`).join('')}
</svg>`;

// ── Write the SVG, then rasterise it ────────────────────────────────────────
const out = path.join(__dirname, arg('out', 'new-vs-used'));
fs.writeFileSync(out + '.svg', svg);
console.log(`${rows.length} versions, ${nModels} models, age ${AGE}, typical kept ${pct(MID)}, ${hidden} over the cap`);
console.log(`headline: ${title1} ${title2}  (${money(loser.msrp)} → ${money(loser.val)}  vs  ${money(keeper.msrp)} → ${money(keeper.val)})`);
(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:${C.bg}">${svg}</body>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out + '.png' });
  await browser.close();
  console.log('wrote ' + out + '.png');
})();
