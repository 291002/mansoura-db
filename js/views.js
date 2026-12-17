import { DESIGN, ASSUMPTIONS, A, STATUS, GPM_TO_M3H, FT_TO_BAR, KW_PER_TR, INSTALLED_TR, PROJECT } from './data.js';
import { lineChart, barChart, donut, sparkline, fmt } from './charts.js';
import { eventsBetween, rng, DAY, H } from './sim.js';

const C = { s1: '#338ced', s2: '#e76624', s3: '#00a888', s4: '#d28e05', ref: '#8aa4b6' };
const SER = [C.s1, C.s2, C.s3, C.s4];
const m3h = g => g * GPM_TO_M3H;
export const chip = s => `<span class="chip st-${s}"><i></i>${(STATUS[s] || STATUS.standby).label}</span>`;
const sevChip = s => `<span class="sev sev-${s}"><i></i>${{ critical: 'Critical', serious: 'Major', warning: 'Warning', info: 'Info' }[s]}</span>`;
const bar = (v, max = 1, cls = '') => `<span class="mbar ${cls}"><i style="width:${Math.max(0, Math.min(100, 100 * v / max)).toFixed(1)}%"></i></span>`;
const kv = (k, v, u = '') => `<div class="kv"><span>${k}</span><b>${v}${u ? ' <em>' + u + '</em>' : ''}</b></div>`;
const stat = (label, value, unit, sub = '', id = '') => `<div class="stat"${id ? ` data-k="${id}"` : ''}><label>${label}</label><strong>${value}<em>${unit}</em></strong><small>${sub}</small></div>`;
const panel = (title, body, cls = '', extra = '') => `<section class="panel ${cls}"><div class="panel-h"><h3>${title}</h3>${extra}</div><div class="panel-b">${body}</div></section>`;
const L = (id) => `<div data-live="${id}"></div>`;
const CH = (id, h = 220) => `<div class="chart" data-chart="${id}" style="height:${h}px"></div>`;
const simNote = '<span class="simtag" title="Simulated reading derived from BOQ design data">SIM</span>';
const pts = (arr, f) => arr.map(s => ({ t: s.t, v: f(s) }));
const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 60 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
const dstr = t => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const sum = (a, f) => a.reduce((x, e) => x + f(e), 0);

// ---------- daily aggregation from hourly history ----------
export function daily(month) {
  const map = new Map();
  for (const s of month) { const d = new Date(s.t); d.setHours(0, 0, 0, 0); const k = d.getTime(); if (!map.has(k)) map.set(k, { t: k, kWh: 0, plantKWh: 0, trh: 0, water: 0, n: 0 }); const o = map.get(k); o.kWh += s.power.total; o.plantKWh += s.power.plant; o.trh += s.load; o.water += s.water.makeup; o.n++; }
  return [...map.values()];
}

// ================= CHILLERS =================
export const chillers = {
  html: () => `<div class="grid g4" data-live="cards"></div>
  <div class="grid g2">${panel('Chiller cooling output – last 24 h', CH('load', 230), '', simNote)}${panel('Efficiency – last 24 h', CH('eff', 230), '', '<small class="muted">Chiller-only vs whole-plant kW/TR</small>')}</div>
  <div class="grid g32">${panel('Chiller operating data', L('table'), '')}${panel('Design basis (BOQ Item 1)', designChiller(), '')}</div>`,
  live(S, $) {
    $('cards').innerHTML = S.chillers.map((c, i) => `<div class="eq-card" data-focus="${c.id}">
      <div class="eq-h"><b><i class="sw" style="background:${SER[i]}"></i>${c.id}</b>${chip(c.status)}</div>
      <div class="eq-big">${c.run ? fmt(c.TR) : '—'}<em>TR</em><span>${c.run ? fmt(c.plr * 100) + ' % load' : c.note}</span></div>
      ${bar(c.plr, 1, 'acc')}
      <div class="kvs">${kv('Power', c.run ? fmt(c.kW) : '0', 'kW')}${kv('Efficiency', c.run ? fmt(c.kWTR, 3) : '—', 'kW/TR')}${kv('COP', c.run ? fmt(c.cop, 2) : '—')}${kv('Motor current', c.run ? fmt(c.amps) : '0', 'A')}
      ${kv('CHW in / out', fmt(c.chwEWT, 1) + ' / ' + fmt(c.chwLWT, 1), '°C')}${kv('CW in / out', fmt(c.cwEWT, 1) + ' / ' + fmt(c.cwLWT, 1), '°C')}
      ${kv('Evap / cond pressure', c.run ? fmt(c.evapP) + ' / ' + fmt(c.condP) : '—', 'kPa')}${kv('Lift (sat.)', c.run ? fmt(c.condSat - c.evapSat, 1) : '—', 'K')}</div>
      ${c.warn ? `<div class="eq-warn">⚠ ${c.warn}</div>` : ''}</div>`).join('');
    $('table').innerHTML = `<table class="tbl"><thead><tr><th>Chiller</th><th>Status</th><th>Load TR</th><th>PLR</th><th>kW</th><th>kW/TR</th><th>COP</th><th>CHW ΔT</th><th>CW range</th><th>Evap sat.</th><th>Cond sat.</th></tr></thead><tbody>${S.chillers.map(c => `<tr><td><b>${c.id}</b></td><td>${chip(c.status)}</td><td>${fmt(c.TR)}</td><td>${fmt(c.plr * 100)} %</td><td>${fmt(c.kW)}</td><td>${c.run ? fmt(c.kWTR, 3) : '—'}</td><td>${c.run ? fmt(c.cop, 2) : '—'}</td><td>${c.run ? fmt(c.chwEWT - c.chwLWT, 1) + ' °C' : '—'}</td><td>${c.run ? fmt(c.cwLWT - c.cwEWT, 1) + ' °C' : '—'}</td><td>${c.run ? fmt(c.evapSat, 1) + ' °C' : '—'}</td><td>${c.run ? fmt(c.condSat, 1) + ' °C' : '—'}</td></tr>`).join('')}
      <tr class="tot"><td>Plant</td><td>${S.chillers.filter(c => c.run).length} of 4 running</td><td>${fmt(S.load)}</td><td>${fmt(S.util)} %</td><td>${fmt(S.power.chillers)}</td><td>${fmt(S.chillerKWTR, 3)}</td><td>${fmt(KW_PER_TR / S.chillerKWTR, 2)}</td><td>${fmt(S.hyd.priReturn - S.hyd.chws, 1)} °C</td><td>${fmt(S.hyd.rangeC, 1)} °C</td><td colspan="2">Lead/lag rotation weekly</td></tr></tbody></table>`;
  },
  charts(Hs, $) {
    lineChart($('load'), { series: DESIGN.chiller.tags.map((id, i) => ({ name: id, color: SER[i], values: pts(Hs.day, s => s.chillers[i].TR) })), unit: 'TR', digits: 0, refs: [{ v: 2250, label: 'Rated 2,250 TR' }], zeroBase: true });
    lineChart($('eff'), { series: [{ name: 'Chillers kW/TR', color: C.s1, values: pts(Hs.day, s => s.chillerKWTR) }, { name: 'Plant kW/TR', color: C.s2, values: pts(Hs.day, s => s.kWTR) }], unit: 'kW/TR', digits: 3 });
  }
};
function designChiller() {
  const d = DESIGN.chiller;
  return `<div class="kvs dense">${kv('Quantity', d.qty + ' (' + d.tags.join(', ') + ')')}${kv('Capacity each', '2,250', 'TR')}${kv('Installed capacity', '9,000 TR (4 × 2,250, calculated)')}${kv('Type', d.type)}${kv('Refrigerant', d.refrigerant)}${kv('Power supply', d.supply)}${kv('Starter', d.starter)}${kv('Evaporator in / out', `${d.chwInF} / ${d.chwOutF} °F (${d.chwInC} / ${d.chwOutC} °C)`)}${kv('Condenser in / out', `${d.cwInF} / ${d.cwOutF} °F (${d.cwInC} / ${d.cwOutC} °C)`)}${kv('Controls', d.controls)}${kv('Comms', d.comms + ' · soft starter Modbus')}${kv('Flow switches', '4 × CHW outlet (Item 115)')}${kv('Approved makes', d.brands)}</div>
  <p class="note">Full-load efficiency ${A('chillerKWTR')} kW/TR is an <b>assumption</b> (not in BOQ) used by the simulator – replace with the selected manufacturer's certified data.</p>`;
}

// ================= PUMPS & HYDRAULICS =================
export const pumps = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g2">${panel('Primary vs secondary chilled-water flow – 24 h', CH('flow', 210), '', simNote)}${panel('Secondary header differential pressure – 24 h', CH('dp', 210))}</div>
  <div class="grid g32">${panel('Pump register – live', L('table'))}${panel('Distribution & ETS (BOQ scope)', L('ets'))}</div>`,
  live(S, $) {
    const h = S.hyd;
    $('stats').innerHTML = stat('Primary flow', fmt(m3h(h.priGPM)), 'm³/h', fmt(h.priGPM) + ' GPM · constant') + stat('Secondary flow', fmt(m3h(h.secGPM)), 'm³/h', fmt(h.secGPM) + ' GPM · variable') +
      stat('Decoupler flow', fmt(m3h(h.decoupler)), 'm³/h', h.decoupler >= 0 ? 'Supply → return (surplus)' : 'Reverse – deficit') + stat('Header DP', fmt(h.dpBar, 2), 'bar', 'Index set-point ' + fmt(h.dpSet, 1) + ' bar') +
      stat('Secondary pump speed', fmt(h.secSpeed * 100), '%', h.nSec + ' duty · VFD') + stat('Pumping power', fmt(S.power.pumps), 'kW', fmt(S.power.pumps / Math.max(S.load, 1), 3) + ' kW/TR') + stat('CHW supply / return', fmt(h.chws, 1) + ' / ' + fmt(h.chwr, 1), '°C', 'ΔT ' + fmt(h.dT, 1) + ' °C');
    const rows = [['Primary CHW', S.chwp, DESIGN.chwp], ['Secondary CHW', S.schwp, DESIGN.schwp], ['Condenser water', S.cwp, DESIGN.cwp], ['Make-up water', S.mkwp, DESIGN.mkwp]];
    $('table').innerHTML = `<table class="tbl"><thead><tr><th>Pump</th><th>Service</th><th>Status</th><th>Role</th><th>Flow m³/h</th><th>Head bar</th><th>Speed</th><th>kW</th><th>Design (BOQ)</th></tr></thead><tbody>${rows.flatMap(([svc, arr, d]) => arr.map(p => `<tr data-focus="${p.id}"><td><b>${p.id}</b></td><td>${svc}</td><td>${chip(p.status)}</td><td>${p.role}</td><td>${p.run ? fmt(m3h(p.flowGPM)) : '0'}</td><td>${p.run ? fmt(p.headFt * FT_TO_BAR, 2) : '—'}</td><td>${p.run ? bar(p.speed, 1, 'acc') + ' ' + fmt(p.speed * 100) + '%' : '—'}</td><td>${fmt(p.kW, 1)}</td><td class="muted">${fmt(d.flowGPM)} GPM @ ${d.headFt} ft · ${d.boq}</td></tr>`)).join('')}</tbody></table>
      <p class="note">${DESIGN.schwp.note} Primary pump motor rating is not stated in the BOQ; its power is calculated from 3,800 GPM @ 90 ft at ${A('pumpEff') * 100}% pump efficiency.</p>`;
    $('ets').innerHTML = `<div class="kvs dense">${kv('Plate heat exchangers', '18 × 800 TR (1,350 GPM) + 2 × 1,000 TR (1,700 GPM)')}${kv('Connected HEX capacity', fmt(18 * 800 + 2 * 1000) + ' TR (diversity vs 9,000 TR plant)')}${kv('HEX duty', 'Primary 40/54 °F · secondary 42/56 °F')}${kv('HEX pumps', '27 × 1,350 GPM (45 kW) + 3 × 1,700 GPM (75 kW), VFD')}${kv('ETS rooms (LCP-08)', DESIGN.etsRooms)}${kv('Expansion tanks', '2 × 3 m³ automatic · 9 × 2 m³ · 1 × 1 m³ static')}${kv('Air separators', '2 × 22" (11,000 GPM) plant · 10 × secondary')}${kv('Anti-surge bypass', 'Modulating BFV 18", 0–10 VDC')}${kv('Buried network', '10" pre-insulated, 210 m (Item 92)')}</div>
      <div class="sub-h">Live (aggregate, simulated)</div><div class="kvs dense">${kv('HEX pumps running', S.ets.hexRun + ' of 30')}${kv('HEX pump power', fmt(S.ets.hexKW), 'kW')}${kv('Expansion system pressure', fmt(S.water.tankP, 2), 'bar')}</div>
      <p class="note">Network topology and HEX-to-building allocation are not in the supplied files, so ETS values are shown as an aggregate only.</p>`;
  },
  charts(Hs, $) {
    lineChart($('flow'), { series: [{ name: 'Primary', color: C.s1, values: pts(Hs.day, s => m3h(s.hyd.priGPM)) }, { name: 'Secondary', color: C.s2, values: pts(Hs.day, s => m3h(s.hyd.secGPM)) }], unit: 'm³/h', digits: 0, zeroBase: true });
    lineChart($('dp'), { series: [{ name: 'Header DP', color: C.s3, values: pts(Hs.day, s => s.hyd.dpBar), area: true }], unit: 'bar', digits: 2, refs: [{ v: A('dpSet'), label: 'Index set-point' }], zeroBase: true });
  }
};

// ================= COOLING TOWERS =================
export const towers = {
  html: () => `<div class="grid g4" data-live="cards"></div>
  <div class="grid g2">${panel('Condenser water vs wet-bulb – 24 h', CH('temps', 220), '', simNote)}${panel('Tower fan power – 24 h', CH('fans', 220))}</div>
  <div class="grid g32">${panel('Condenser water summary', L('sum'))}${panel('Design basis (BOQ Item 2)', designTower())}</div>`,
  live(S, $) {
    $('cards').innerHTML = S.towers.map((x, i) => `<div class="eq-card" data-focus="${x.id}"><div class="eq-h"><b><i class="sw" style="background:${SER[i]}"></i>${x.id}</b>${chip(x.status)}</div>
      <div class="eq-big">${x.run ? fmt(x.approach, 1) : '—'}<em>°C approach</em><span>${x.run ? 'Range ' + fmt(x.range, 1) + ' °C' : x.note}</span></div>
      <div class="fans">${[0, 1].map(k => `<div><span>Fan ${k + 1}</span>${bar(x.fan[k], 1, 'acc')}<b>${fmt(x.fan[k] * 100)}%</b><em class="${x.vib[k] > 4.5 ? 'bad' : ''}">${fmt(x.vib[k], 1)} mm/s</em></div>`).join('')}</div>
      <div class="kvs">${kv('CW in / out', x.run ? fmt(x.cwIn, 1) + ' / ' + fmt(x.cwOut, 1) : '—', '°C')}${kv('Water flow', x.run ? fmt(m3h(x.flowGPM)) : '0', 'm³/h')}${kv('Fan power', fmt(x.fanKW, 1), 'kW')}${kv('Evaporation', fmt(x.evap, 1), 'm³/h')}${kv('Basin level', fmt(x.basin), '%')}</div>
      ${x.warn ? `<div class="eq-warn">⚠ ${x.warn}</div>` : ''}</div>`).join('');
    const h = S.hyd;
    $('sum').innerHTML = `<div class="stats tight">${stat('Wet-bulb', fmt(S.ambient.wb, 1), '°C', 'Design 26.5 °C')}${stat('CW supply (to chillers)', fmt(h.cws, 1), '°C', 'Set-point ' + fmt(h.cwTarget, 1) + ' °C')}${stat('CW return', fmt(h.cwr, 1), '°C', 'Design 95 °F / 35 °C')}${stat('Approach', fmt(h.approach, 1), '°C', h.bypass ? 'Low wet-bulb – min. CW limit' : 'Design ≈ 2.9 °C')}${stat('Fan power', fmt(S.power.ctFans), 'kW', fmt(S.power.ctFans / Math.max(S.load, 1), 3) + ' kW/TR')}${stat('Evaporation', fmt(S.water.evap, 1), 'm³/h', 'All towers')}</div>
      <p class="note">Fan speed is reset by the VFDs to hold condenser water at wet-bulb + 3.2 K (min. 18.5 °C for centrifugal lift). Vibration and basin readings are simulated sensors.</p>`;
  },
  charts(Hs, $) {
    lineChart($('temps'), { series: [{ name: 'CW return (hot)', color: C.s2, values: pts(Hs.day, s => s.hyd.cwr) }, { name: 'CW supply (cold)', color: C.s1, values: pts(Hs.day, s => s.hyd.cws) }, { name: 'Wet-bulb', color: C.s3, values: pts(Hs.day, s => s.ambient.wb), dash: true }], unit: '°C', digits: 1 });
    lineChart($('fans'), { series: DESIGN.tower.tags.map((id, i) => ({ name: id, color: SER[i], values: pts(Hs.day, s => s.towers[i].fanKW) })), unit: 'kW', digits: 1, stacked: true });
  }
};
function designTower() {
  const d = DESIGN.tower;
  return `<div class="kvs dense">${kv('Quantity', d.qty + ' (' + d.tags.join(', ') + ')')}${kv('Flow each', '6,750 GPM (' + fmt(m3h(6750)) + ' m³/h)')}${kv('Water in / out', `95 / 85 °F (${d.inC} / ${d.outC} °C)`)}${kv('Operating wet-bulb', '26.5 °C')}${kv('Fans', d.fans)}${kv('Fan motors', '8 × 55 kW VFD (2 per tower, Item 148)')}${kv('Motor', d.motor)}${kv('Casing / basin', d.casing + ' · ' + d.basin)}${kv('Footprint', d.footprint)}${kv('Isolation', '32 × motorised BFV 12" (Item 65)')}${kv('Approved makes', d.brands)}</div>`;
}

// ================= FANWALL & VENTILATION =================
export const ventilation = {
  html: () => `<div class="banner">The BOQ contains <b>no fan-wall arrays</b>. This view monitors the ventilation equipment that is in scope: 5 AHUs (Items 79–81) and 17 exhaust fans (Items 84–88).</div>
  <div class="stats" data-live="stats"></div><div class="grid g5" data-live="ahus"></div>
  <div class="grid g2">${panel('AHU supply airflow – 24 h', CH('air', 210), '', simNote)}${panel('Exhaust fans (BOQ Items 84–88)', L('efs'))}</div>`,
  live(S, $) {
    const run = S.ahus.filter(a => a.run).length, efRun = S.efs.filter(e => e.run).length;
    $('stats').innerHTML = stat('Supply airflow', fmt(sum(S.ahus, a => a.airflow)), 'CFM', 'Design ' + fmt(sum(DESIGN.ahu, a => a.cfm)) + ' CFM') + stat('Exhaust airflow', fmt(sum(S.efs, e => e.airflow)), 'CFM', 'Design ' + fmt(sum(DESIGN.exhaustFans, g => g.cfm * g.qty)) + ' CFM') + stat('AHU cooling', fmt(sum(S.ahus, a => a.coolTR)), 'TR', 'Design 350 TR') + stat('Fan power', fmt(S.power.ahu + S.power.ef, 1), 'kW', 'AHU ' + fmt(S.power.ahu, 1) + ' · EF ' + fmt(S.power.ef, 1)) + stat('AHU availability', fmt(100 * S.ahus.filter(a => a.status !== 'fault' && a.status !== 'maint').length / 5), '%', run + ' of 5 running') + stat('Exhaust fans', efRun + ' / 17', 'running', 'Time-scheduled');
    $('ahus').innerHTML = S.ahus.map(a => `<div class="eq-card"><div class="eq-h"><b>${a.id}</b>${chip(a.status)}</div><div class="muted small">${a.area} · ${a.tr} TR · ${fmt(a.cfm)} CFM</div>
      <div class="eq-big">${fmt(a.airflow)}<em>CFM</em><span>${fmt(100 * a.airflow / a.cfm)} % of design</span></div>${bar(a.speed, 1, 'acc')}
      <div class="kvs">${kv('Fan speed', fmt(a.speed * 100), '%')}${kv('Static pressure', fmt(a.sp), 'Pa')}${kv('Fan power', fmt(a.kW, 1), 'kW')}${kv('Supply air', a.run ? fmt(a.sat, 1) : '—', '°C')}${kv('CHW valve', fmt(a.valve), '%')}${kv('Filter ΔP', fmt(a.filterDP), 'Pa')}</div>${a.status === 'warn' ? `<div class="eq-warn">⚠ ${a.note}</div>` : ''}</div>`).join('');
    const groups = DESIGN.exhaustFans.map(g => { const list = S.efs.filter(e => e.cfm === g.cfm); return `<tr><td>${g.qty} × EF ${fmt(g.cfm)} CFM</td><td>${list.filter(e => e.run).length} / ${g.qty}</td><td>${fmt(sum(list, e => e.airflow))}</td><td>${fmt(sum(list, e => e.kW), 2)}</td><td class="muted">${g.boq}</td></tr>`; }).join('');
    $('efs').innerHTML = `<table class="tbl"><thead><tr><th>Group</th><th>Running</th><th>Airflow CFM</th><th>kW (est.)</th><th>Ref.</th></tr></thead><tbody>${groups}</tbody></table><p class="note">Fan static pressure and motor ratings are not in the BOQ; power uses an assumed ${A('ahuTSP')} in.wg AHU / 1.0 in.wg exhaust static pressure.</p>`;
  },
  charts(Hs, $) {
    const g = [['DCP plant AHU-01/02', [0, 1]], ['Mosque AHU-03/04', [2, 3]], ['Electrical rooms AHU-05', [4]]];
    lineChart($('air'), { series: g.map(([n, ix], k) => ({ name: n, color: SER[k], values: pts(Hs.day, s => sum(ix, i => s.ahus[i].airflow)) })), unit: 'CFM', digits: 0, zeroBase: true });
  }
};

// ================= ENERGY & EFFICIENCY =================
export const energy = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g3">${panel('Power breakdown – now', CH('donut', 190))}${panel('Plant power by system – 24 h', CH('stack', 190), 'span2', simNote)}</div>
  <div class="grid g3">${panel('Daily energy – 30 days', CH('daily', 200), 'span2')}${panel('Electrical supply (BOQ Items 154–160)', L('elec'))}</div>
  <div class="grid g2">${panel('Plant kW/TR vs reference – 24 h', CH('kwtr', 190))}${panel('Cost basis', L('cost'))}</div>`,
  live(S, $, ctx) {
    const P = S.power, e = ctx.energy;
    $('stats').innerHTML = stat('Total demand', fmt(P.total), 'kW', 'Plant ' + fmt(P.plant) + ' · aux ' + fmt(P.aux)) + stat('Energy today', fmt(e.todayKWh), 'kWh', 'Since 00:00') + stat('Energy – 30 days', fmt(e.monthKWh / 1000, 1), 'MWh', fmt(e.monthTRh / 1e6, 2) + ' M TRh') +
      stat('Plant efficiency', fmt(S.kWTR, 3), 'kW/TR', 'Chillers ' + fmt(S.chillerKWTR, 3)) + stat('Plant COP', fmt(S.cop, 2), '', 'Chillers ' + fmt(KW_PER_TR / S.chillerKWTR, 2)) + stat('Cost today', fmt(e.costToday), 'EGP', fmt(e.todayKWh * A('tariff')) + ' energy + ' + fmt(e.waterToday * A('waterPrice')) + ' water') + stat('Production cost', fmt(e.costPerTRh, 3), 'EGP/TRh', 'Today, energy + water');
    const el = S.elec;
    $('elec').innerHTML = `<div class="kvs dense">${kv('6.6 kV bus (chillers)', fmt(el.mvKVA), 'kVA')}<div class="kv"><span>TR-01..03 · 3 × 4,000 kVA 22/6.6 kV</span><b>${fmt(el.tr66Load * 100)} %</b></div>${bar(el.tr66Load, 1, 'acc')}
      ${kv('0.4 kV (pumps, fans, aux)', fmt(el.lvKVA), 'kVA')}<div class="kv"><span>TR-04/05 · 2 × 2,500 kVA 22/0.4 kV</span><b>${fmt(el.tr04Load * 100)} %</b></div>${bar(el.tr04Load, 1, 'acc')}
      ${kv('Power factor', fmt(el.pf, 2))}${kv('MV switchgear', 'MVSG-01 22 kV · MVSG-02 6.6 kV')}${kv('LV', 'MDB-01/02 · busduct 5,000 A / 1,600 A')}</div>`;
    $('cost').innerHTML = `<div class="kvs dense">${kv('Electricity tariff', fmt(A('tariff'), 2), 'EGP/kWh')}${kv('Water price', fmt(A('waterPrice'), 2), 'EGP/m³')}${kv('Cost – 30 days', fmt(e.costMonth), 'EGP')}${kv('Avg. cost – 30 days', fmt(e.costMonth / Math.max(e.monthTRh, 1), 3), 'EGP/TRh')}${kv('Reference plant', fmt(A('baselineKWTR'), 2), 'kW/TR')}${kv('Savings vs reference – 30 days', fmt(e.savedKWh / 1000, 1) + ' MWh · ' + fmt(e.savedKWh * A('tariff')) + ' EGP')}</div><p class="note">Tariffs and the reference plant are <b>assumptions</b> – edit them in Settings to match the utility contract.</p>`;
  },
  charts(Hs, $, ctx, S) {
    const P = S.power;
    donut($('donut'), { items: [{ name: 'Chillers', value: P.chillers, color: C.s1 }, { name: 'Pumps', value: P.pumps, color: C.s2 }, { name: 'Tower fans', value: P.ctFans, color: C.s3 }, { name: 'Aux (AHU, EF, make-up, misc.)', value: P.aux, color: C.s4 }], center: fmt(P.total), sub: 'kW total', unit: 'kW' });
    lineChart($('stack'), { series: [{ name: 'Chillers', color: C.s1, values: pts(Hs.day, s => s.power.chillers) }, { name: 'Pumps', color: C.s2, values: pts(Hs.day, s => s.power.pumps) }, { name: 'Tower fans', color: C.s3, values: pts(Hs.day, s => s.power.ctFans) }, { name: 'Aux', color: C.s4, values: pts(Hs.day, s => s.power.aux) }], unit: 'kW', digits: 0, stacked: true });
    const d = daily(Hs.month);
    barChart($('daily'), { labels: d.map(x => new Date(x.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })), series: [{ name: 'Plant', color: C.s1, values: d.map(x => x.plantKWh / 1000) }, { name: 'Auxiliary', color: C.s4, values: d.map(x => (x.kWh - x.plantKWh) / 1000) }], unit: 'MWh', digits: 1, stacked: true });
    lineChart($('kwtr'), { series: [{ name: 'Plant kW/TR', color: C.s1, values: pts(Hs.day, s => s.kWTR) }], unit: 'kW/TR', digits: 3, refs: [{ v: A('baselineKWTR'), label: 'Reference ' + A('baselineKWTR') }] });
  }
};

// ================= WATER MANAGEMENT =================
export const water = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g2">${panel('Cooling-tower water balance – 24 h', CH('bal', 210), '', simNote)}${panel('Daily make-up water – 30 days', CH('daily', 210))}</div>
  <div class="grid g3">${panel('Water quality (simulated analysers)', L('q'), 'span2')}${panel('Levels, pressure & make-up pumps', L('lv'))}</div>`,
  live(S, $, ctx) {
    const w = S.water;
    $('stats').innerHTML = stat('Make-up flow', fmt(w.makeup, 1), 'm³/h', fmt(w.makeup / GPM_TO_M3H) + ' GPM') + stat('Make-up today', fmt(ctx.energy.waterToday), 'm³', 'Since 00:00') + stat('Evaporation', fmt(w.evap, 1), 'm³/h', 'Heat-rejection based') + stat('Blow-down', fmt(w.blowdown, 1), 'm³/h', 'Drift ' + fmt(w.drift, 2) + ' m³/h') + stat('Cycles of concentration', fmt(w.coc, 2), '×', 'Target ' + A('coc')) + stat('Water use intensity', fmt(1000 * w.makeup / Math.max(S.load, 1), 2), 'L/TRh', 'Make-up per TRh') + stat('Condenser circulation', fmt(w.circ), 'm³/h', S.towers.filter(t => t.run).length + ' towers');
    const q = w.quality, row = (n, v, u, lo, hi, d = 1) => { const ok = (lo == null || v >= lo) && (hi == null || v <= hi); return `<tr><td>${n}</td><td><b>${fmt(v, d)}</b> ${u}</td><td class="muted">${lo == null ? "≤ " + hi : lo + " – " + hi}</td><td>${ok ? '<span class="chip st-run"><i></i>In range</span>' : '<span class="chip st-warn"><i></i>Out of range</span>'}</td></tr>`; };
    $('q').innerHTML = `<table class="tbl"><thead><tr><th>Parameter</th><th>Value</th><th>Control range</th><th>Status</th></tr></thead><tbody>
      <tr class="grp"><td colspan="4">Condenser water / cooling towers</td></tr>${row('Conductivity', q.cwCond, 'µS/cm', null, 2600, 0)}${row('pH', q.cwPH, '', 7.8, 8.8, 2)}${row('ORP (biocide)', q.cwORP, 'mV', 350, 550, 0)}${row('Corrosion inhibitor', q.inhibitor, 'ppm', 6, 10, 1)}${row('Turbidity', q.turbidity, 'NTU', null, 5, 1)}${row('Total bacteria count', q.bacteria, 'CFU/ml', null, 10000, 0)}
      <tr class="grp"><td colspan="4">Closed chilled-water loop</td></tr>${row('pH', q.chwPH, '', 9.0, 10.0, 2)}${row('Conductivity', q.chwCond, 'µS/cm', null, 2500, 0)}${row('Nitrite inhibitor', q.nitrite, 'ppm', 600, 1000, 0)}</tbody></table>
      <p class="note">Chemical treatment & dosing systems in scope: condenser/towers (1), chilled-water network (1), secondary networks in HEX rooms (10) – BOQ Items 119–124. Analyser types are not specified; values and ranges are typical and simulated.</p>`;
    $('lv').innerHTML = `${S.towers.map(t => `<div class="kv"><span>${t.id} basin level</span><b>${fmt(t.basin)} %</b></div>${bar(t.basin, 100, t.basin < 58 ? 'warn' : 'acc')}`).join('')}
      <div class="kvs dense">${kv('Expansion system pressure', fmt(w.tankP, 2), 'bar')}${kv('Make-up pump duty cycle', fmt(w.mkDuty * 100), '%')}</div>
      <table class="tbl"><tbody>${S.mkwp.map(p => `<tr><td><b>${p.id}</b></td><td>${chip(p.status)}</td><td>${p.role}</td><td>${p.run ? fmt(m3h(p.flowGPM)) + ' m³/h' : '—'}</td></tr>`).join('')}</tbody></table>
      <p class="note">Make-up pumps 2 × 600 GPM @ 135 ft, VFD 37 kW (Items 6, 149).</p>`;
  },
  charts(Hs, $) {
    lineChart($('bal'), { series: [{ name: 'Make-up', color: C.s1, values: pts(Hs.day, s => s.water.makeup) }, { name: 'Evaporation', color: C.s2, values: pts(Hs.day, s => s.water.evap) }, { name: 'Blow-down', color: C.s3, values: pts(Hs.day, s => s.water.blowdown) }], unit: 'm³/h', digits: 1, zeroBase: true });
    const d = daily(Hs.month);
    barChart($('daily'), { labels: d.map(x => new Date(x.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })), series: [{ name: 'Make-up', color: C.s1, values: d.map(x => x.water) }], unit: 'm³', digits: 0 });
  }
};

// ================= ALARMS & EVENTS =================
export function alarmHistory(month, now) {
  const ev = eventsBetween(now - 30 * DAY, now).map(e => ({ sev: e.type === 'fault' ? 'critical' : e.type === 'maint' ? 'info' : 'warning', id: e.id, text: e.text, from: e.from, to: e.to > now ? null : e.to, kind: e.type === 'maint' ? 'Maintenance' : e.type === 'fault' ? 'Equipment fault' : 'Equipment warning' }));
  const proc = new Map();
  for (const s of month) for (const a of s.alarms) if (a.kind === 'Process') { const k = a.key; const cur = proc.get(k); if (cur && cur.last === s.t - H) { cur.last = s.t; cur.to = s.t + H; } else { const o = { sev: a.sev, id: a.id, text: a.text, from: s.t, to: s.t + H, last: s.t, kind: 'Process' }; proc.set(k, o); ev.push(o); } }
  return ev.filter(e => e.from <= now).sort((a, b) => b.from - a.from);
}
export const alarms = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g32">${panel('Active alarms', L('active'), '', '<button class="btn sm" data-act="ackall">Acknowledge all</button>')}${panel('Alarms per day – 30 days', CH('perday', 230))}</div>
  ${panel('Alarm & event history – 30 days', `<div class="filters"><select data-f="sev"><option value="">All severities</option><option value="critical">Critical</option><option value="serious">Major</option><option value="warning">Warning</option><option value="info">Info</option></select><input data-f="q" placeholder="Filter equipment or text…"><button class="btn sm" data-act="csv">Export CSV</button></div>` + L('hist'))}`,
  live(S, $, ctx) {
    const a = S.alarms, c = s => a.filter(x => x.sev === s).length, un = a.filter(x => !ctx.acked.has(x.key)).length;
    $('stats').innerHTML = stat('Active alarms', a.length, '', un + ' unacknowledged') + stat('Critical', c('critical'), '', 'Equipment trips') + stat('Major', c('serious'), '', 'Process limits') + stat('Warning', c('warning'), '', 'Early warnings') + stat('Info', c('info'), '', 'Maintenance / notices') + stat('Events – 30 days', ctx.history.length, '', 'Incl. cleared');
    $('active').innerHTML = a.length ? `<table class="tbl"><thead><tr><th>Severity</th><th>Source</th><th>Message</th><th>Since</th><th>Type</th><th></th></tr></thead><tbody>${a.map(x => `<tr class="${ctx.acked.has(x.key) ? 'acked' : 'unack'}"><td>${sevChip(x.sev)}</td><td><b>${x.id}</b></td><td>${x.text}</td><td>${x.since ? ago(x.since) : 'now'}</td><td class="muted">${x.kind}</td><td>${ctx.acked.has(x.key) ? '<span class="muted small">ACK</span>' : `<button class="btn xs" data-ack="${x.key}">Ack</button>`}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No active alarms</div>';
    const f = ctx.alarmFilter, q = (f.q || '').toLowerCase();
    const list = ctx.history.filter(e => (!f.sev || e.sev === f.sev) && (!q || (e.id + ' ' + e.text).toLowerCase().includes(q)));
    $('hist').innerHTML = `<div class="scroll-y" style="max-height:300px"><table class="tbl"><thead><tr><th>Severity</th><th>Source</th><th>Message</th><th>Raised</th><th>Cleared</th><th>Duration</th><th>Type</th></tr></thead><tbody>${list.slice(0, 300).map(e => `<tr><td>${sevChip(e.sev)}</td><td><b>${e.id}</b></td><td>${e.text}</td><td>${dstr(e.from)}</td><td>${e.to ? dstr(e.to) : '<b class="txt-warn">Active</b>'}</td><td>${e.to ? fmt((e.to - e.from) / H, 1) + ' h' : ago(e.from)}</td><td class="muted">${e.kind}</td></tr>`).join('')}</tbody></table></div><p class="note">${list.length} records · simulated event log generated from equipment and process conditions.</p>`;
  },
  charts(Hs, $, ctx) {
    const days = []; for (let i = 29; i >= 0; i--) { const d = new Date(ctx.now - i * DAY); d.setHours(0, 0, 0, 0); days.push(d.getTime()); }
    const cnt = s => days.map(d => ctx.history.filter(e => e.sev === s && e.from >= d && e.from < d + DAY).length);
    barChart($('perday'), { labels: days.map(d => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })), series: [{ name: 'Critical', color: '#dc3c3d', values: cnt('critical') }, { name: 'Major', color: '#f18a59', values: cnt('serious') }, { name: 'Warning', color: '#fbb315', values: cnt('warning') }, { name: 'Info', color: '#6f8797', values: cnt('info') }], stacked: true, unit: 'alarms' });
  }
};

// ================= MAINTENANCE =================
const TASKS = {
  chiller: [['Operating log & refrigerant leak check', 30], ['Oil analysis & filter check', 90], ['Condenser tube brushing & eddy-current test', 365]],
  tower: [['Basin & strainer cleaning', 30], ['Gearbox oil level & fan blade check', 90], ['Fill & drift eliminator inspection', 180]],
  pump: [['Vibration & alignment check', 90], ['Bearing lubrication & seal inspection', 180]],
  ahu: [['Filter inspection / replacement', 30], ['Belt, bearing & coil cleaning', 90]]
};
export function maintenanceModel(S, month, now) {
  const all = [...S.chillers.map(e => [e, 'chiller']), ...S.towers.map(e => [e, 'tower']), ...S.chwp.map(e => [e, 'pump']), ...S.schwp.map(e => [e, 'pump']), ...S.cwp.map(e => [e, 'pump']), ...S.mkwp.map(e => [e, 'pump']), ...S.ahus.map(e => [e, 'ahu'])];
  const key = { chiller: 'chillers', tower: 'towers', ahu: 'ahus' };
  const ev = eventsBetween(now - 30 * DAY, now);
  return all.map(([e, type]) => {
    const r = rng([...e.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const coll = key[type] || (e.id.startsWith('SCHWP') ? 'schwp' : e.id.startsWith('CHWP') ? 'chwp' : e.id.startsWith('CWP') ? 'cwp' : 'mkwp');
    const idx = S[coll].findIndex(x => x.id === e.id);
    let runH = 0, starts = 0, prev = false; for (const s of month) { const on = s[coll][idx].run; if (on) runH++; if (on && !prev) starts++; prev = on; }
    const base = Math.round((type === 'chiller' ? 5200 : type === 'ahu' ? 7400 : 4600) + r() * 2600);
    const myEv = ev.filter(x => x.id === e.id && x.type !== 'warn');
    const down = myEv.reduce((a, x) => a + (Math.min(x.to, now) - x.from) / H, 0), faults = myEv.filter(x => x.type === 'fault').length;
    const health = Math.max(35, Math.round(97 - faults * 7 - (e.status === 'warn' ? 9 : 0) - (e.status === 'fault' ? 20 : 0) - r() * 6));
    const tasks = TASKS[type].map(([name, days], k) => { const last = now - Math.floor(r() * days * 1.08) * DAY; return { id: e.id, type, name, days, last, next: last + days * DAY }; });
    return { id: e.id, type, status: e.status, runH: base + runH, runH30: runH, starts: Math.round(40 + r() * 60) + starts, starts30: starts, down, faults, health, mtbf: faults ? Math.round(720 / faults) : null, tasks };
  });
}
export const maintenance = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g32">${panel('Equipment health & running hours', L('table'))}${panel('Upcoming planned maintenance – next 30 days', L('pm'))}</div>
  <div class="grid g2">${panel('Running hours – last 30 days', CH('hours', 210), '', simNote)}${panel('Downtime – last 30 days', CH('down', 210))}</div>`,
  live(S, $, ctx) {
    const M = ctx.maint, now = ctx.now;
    const tasks = M.flatMap(m => m.tasks).filter(t => t.next < now + 30 * DAY).sort((a, b) => a.next - b.next);
    const overdue = tasks.filter(t => t.next < now).length;
    $('stats').innerHTML = stat('Fleet health', fmt(sum(M, m => m.health) / M.length), '%', 'Average health index') + stat('Equipment in maintenance', M.filter(m => m.status === 'maint').length, '', 'Planned work active') + stat('Faulted', M.filter(m => m.status === 'fault').length, '', 'Awaiting repair') + stat('Downtime – 30 days', fmt(sum(M, m => m.down), 1), 'h', 'Faults + planned') + stat('PM due ≤ 30 days', tasks.length, '', overdue + ' overdue') + stat('Plant availability', fmt(S.availability, 1), '%', 'Equipment not in fault/maint.');
    $('table').innerHTML = `<div class="scroll-y" style="max-height:330px"><table class="tbl"><thead><tr><th>Equipment</th><th>Status</th><th>Health</th><th>Run hours</th><th>Hours 30 d</th><th>Starts 30 d</th><th>Downtime 30 d</th><th>Faults</th><th>Next PM</th></tr></thead><tbody>${M.map(m => { const n = m.tasks.reduce((a, b) => a.next < b.next ? a : b); return `<tr data-focus="${m.id}"><td><b>${m.id}</b></td><td>${chip(m.status)}</td><td>${bar(m.health, 100, m.health < 70 ? 'warn' : 'acc')} ${m.health}%</td><td>${fmt(m.runH)}</td><td>${m.runH30}</td><td>${m.starts30}</td><td>${fmt(m.down, 1)} h</td><td>${m.faults}</td><td class="${n.next < now ? 'txt-warn' : ''}">${new Date(n.next).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</td></tr>`; }).join('')}</tbody></table></div>`;
    $('pm').innerHTML = `<div class="scroll-y" style="max-height:330px"><table class="tbl"><thead><tr><th>Due</th><th>Equipment</th><th>Task</th><th>Interval</th></tr></thead><tbody>${tasks.map(t => `<tr><td class="${t.next < now ? 'txt-warn' : ''}">${t.next < now ? 'Overdue ' + Math.ceil((now - t.next) / DAY) + ' d' : new Date(t.next).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</td><td><b>${t.id}</b></td><td>${t.name}</td><td>${t.days} d</td></tr>`).join('')}</tbody></table></div><p class="note">Task intervals follow typical manufacturer O&M practice; replace with the approved O&M manuals at hand-over.</p>`;
  },
  charts(Hs, $, ctx) {
    const M = ctx.maint.filter(m => m.type !== 'ahu');
    barChart($('hours'), { labels: M.map(m => m.id), series: [{ name: 'Run hours', color: C.s1, values: M.map(m => m.runH30) }], unit: 'h', refs: [{ v: 720, label: '720 h' }] });
    const D = ctx.maint.filter(m => m.down > 0);
    if (!D.length) { $('down').innerHTML = '<div class="empty">No downtime recorded</div>'; return; }
    barChart($('down'), { labels: D.map(m => m.id), series: [{ name: 'Downtime', color: C.s2, values: D.map(m => m.down) }], unit: 'h', digits: 1 });
  }
};

// ================= SUSTAINABILITY =================
export const sustainability = {
  html: () => `<div class="stats" data-live="stats"></div>
  <div class="grid g2">${panel('Daily CO₂ emissions vs reference plant – 30 days', CH('co2', 230), '', simNote)}${panel('Daily efficiency – 30 days', CH('eff', 230))}</div>
  <div class="grid g2">${panel('Daily water use vs reference – 30 days', CH('water', 200))}${panel('Basis of calculation', basis())}</div>`,
  live(S, $, ctx) {
    const e = ctx.energy, ef = A('gridEF');
    $('stats').innerHTML = stat('Energy saved – 30 d', fmt(e.savedKWh / 1000, 1), 'MWh', 'vs ' + A('baselineKWTR') + ' kW/TR reference') + stat('CO₂ avoided – 30 d', fmt(e.savedKWh * ef / 1000, 1), 't', 'Grid factor ' + ef + ' kg/kWh') + stat('CO₂ emitted – 30 d', fmt(e.monthKWh * ef / 1000, 1), 't', 'Scope 2, electricity') + stat('Carbon intensity', fmt(S.power.total * ef / Math.max(S.load, 1), 3), 'kgCO₂/TRh', 'Now') + stat('Water saved – 30 d', fmt(e.waterSaved), 'm³', 'COC ' + A('coc') + ' vs ' + A('baselineCOC')) + stat('Cost avoided – 30 d', fmt(e.savedKWh * A('tariff') + e.waterSaved * A('waterPrice')), 'EGP', 'Energy + water');
  },
  charts(Hs, $) {
    const d = daily(Hs.month), ef = A('gridEF'), lab = d.map(x => new Date(x.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }));
    barChart($('co2'), { labels: lab, series: [{ name: 'Actual', color: C.s1, values: d.map(x => x.kWh * ef / 1000) }, { name: 'Reference plant', color: C.ref, values: d.map(x => (x.trh * A('baselineKWTR') + (x.kWh - x.plantKWh)) * ef / 1000) }], unit: 't CO₂', digits: 1 });
    lineChart($('eff'), { series: [{ name: 'Plant kW/TR (daily)', color: C.s1, values: d.map(x => ({ t: x.t, v: x.plantKWh / Math.max(x.trh, 1) })) }], unit: 'kW/TR', digits: 3, refs: [{ v: A('baselineKWTR'), label: 'Reference' }] });
    const cocR = A('baselineCOC');
    barChart($('water'), { labels: lab, series: [{ name: 'Actual make-up', color: C.s3, values: d.map(x => x.water) }, { name: 'Reference (COC ' + cocR + ')', color: C.ref, values: d.map(x => x.water * (cocR / (cocR - 1)) / (A('coc') / (A('coc') - 1))) }], unit: 'm³', digits: 0 });
  }
};
function basis() {
  return `<div class="kvs dense">${['gridEF', 'baselineKWTR', 'baselineCOC', 'coc', 'tariff', 'waterPrice'].map(k => kv(ASSUMPTIONS[k].label, ASSUMPTIONS[k].v, ASSUMPTIONS[k].unit)).join('')}</div><p class="note">Savings compare the simulated plant against a constant-speed reference plant. All factors are assumptions, editable under Settings, and are not from the project files.</p>`;
}

// ================= TRENDS & REPORTS =================
export const METRICS = [
  { k: 'load', n: 'Cooling load', u: 'TR', f: s => s.load, d: 0 }, { k: 'power', n: 'Total power', u: 'kW', f: s => s.power.total, d: 0 },
  { k: 'kwtr', n: 'Plant efficiency', u: 'kW/TR', f: s => s.kWTR, d: 3 }, { k: 'cop', n: 'Plant COP', u: '', f: s => s.cop, d: 2 },
  { k: 'chws', n: 'CHW supply temp.', u: '°C', f: s => s.hyd.chws, d: 1 }, { k: 'chwr', n: 'CHW return temp.', u: '°C', f: s => s.hyd.chwr, d: 1 }, { k: 'dt', n: 'CHW ΔT', u: '°C', f: s => s.hyd.dT, d: 1 },
  { k: 'flow', n: 'Secondary flow', u: 'm³/h', f: s => m3h(s.hyd.secGPM), d: 0 }, { k: 'dp', n: 'Header DP', u: 'bar', f: s => s.hyd.dpBar, d: 2 },
  { k: 'cws', n: 'CW supply temp.', u: '°C', f: s => s.hyd.cws, d: 1 }, { k: 'wb', n: 'Wet-bulb', u: '°C', f: s => s.ambient.wb, d: 1 }, { k: 'db', n: 'Dry-bulb', u: '°C', f: s => s.ambient.db, d: 1 },
  { k: 'makeup', n: 'Make-up water', u: 'm³/h', f: s => s.water.makeup, d: 1 }, { k: 'util', n: 'Capacity utilisation', u: '%', f: s => s.util, d: 1 }
];
export const trends = {
  html: (ctx) => `<div class="filters big"><label>Metrics</label><div class="msel">${METRICS.map(m => `<label class="cb"><input type="checkbox" data-m="${m.k}" ${ctx.trend.metrics.includes(m.k) ? 'checked' : ''}>${m.n}${m.u ? ' <em>' + m.u + '</em>' : ''}</label>`).join('')}</div>
    <div class="seg">${['24h', '7d', '30d'].map(r => `<button data-range="${r}" class="${ctx.trend.range === r ? 'on' : ''}">${r}</button>`).join('')}</div><label class="cb"><input type="checkbox" data-cmp ${ctx.trend.compare ? 'checked' : ''}>Compare previous period</label>
    <button class="btn sm" data-act="tcsv">Export CSV</button><button class="btn sm" data-act="print">Print report</button></div>
    <div class="trend-body"><div data-live="charts" class="trend-charts"></div>
    <div class="trend-side">${panel('Period statistics', L('stats'))}${panel('Operations report', L('report'))}</div></div>`,
  live(S, $, ctx) {
    const R = ctx.trendData();
    $('stats').innerHTML = `<table class="tbl"><thead><tr><th>Metric</th><th>Min</th><th>Average</th><th>Max</th>${ctx.trend.compare ? '<th>Prev. avg</th><th>Change</th>' : ''}</tr></thead><tbody>${R.metrics.map(m => { const v = R.cur.map(m.f), av = v.reduce((a, b) => a + b, 0) / v.length; const pv = R.prev ? R.prev.map(m.f) : null, pav = pv ? pv.reduce((a, b) => a + b, 0) / pv.length : null; return `<tr><td>${m.n} ${m.u ? '<em class="muted">' + m.u + '</em>' : ''}</td><td>${fmt(Math.min(...v), m.d)}</td><td><b>${fmt(av, m.d)}</b></td><td>${fmt(Math.max(...v), m.d)}</td>${pv ? `<td>${fmt(pav, m.d)}</td><td>${fmt(100 * (av - pav) / Math.abs(pav || 1), 1)} %</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
    const e = ctx.energy;
    $('report').innerHTML = `<div class="kvs dense">${kv('Report period', R.label)}${kv('Cooling delivered', fmt(sum(R.cur, s => s.load) * R.stepH) + ' TRh')}${kv('Energy consumed', fmt(sum(R.cur, s => s.power.total) * R.stepH) + ' kWh')}${kv('Average plant efficiency', fmt(sum(R.cur, s => s.power.plant) / Math.max(sum(R.cur, s => s.load), 1), 3) + ' kW/TR')}${kv('Peak load', fmt(Math.max(...R.cur.map(s => s.load))) + ' TR')}${kv('Make-up water', fmt(sum(R.cur, s => s.water.makeup) * R.stepH) + ' m³')}${kv('Energy + water cost', fmt(sum(R.cur, s => s.power.total * A('tariff') + s.water.makeup * A('waterPrice')) * R.stepH) + ' EGP')}${kv('CO₂ (scope 2)', fmt(sum(R.cur, s => s.power.total) * R.stepH * A('gridEF') / 1000, 1) + ' t')}${kv('Today: production cost', fmt(e.costPerTRh, 3) + ' EGP/TRh')}</div><p class="note">All figures are derived from simulated readings unless a live source is connected.</p>`;
  },
  charts(Hs, $, ctx) {
    const R = ctx.trendData(), host = $('charts'); host.innerHTML = '';
    const byUnit = new Map(); for (const m of R.metrics) { if (!byUnit.has(m.u)) byUnit.set(m.u, []); byUnit.get(m.u).push(m); }
    for (const [u, ms] of byUnit) {
      const d = document.createElement('div'); d.className = 'panel'; d.innerHTML = `<div class="panel-h"><h3>${ms.map(m => m.n).join(' · ')} ${u ? '(' + u + ')' : ''}</h3>${simNote}</div><div class="panel-b"><div class="chart" style="height:${byUnit.size > 2 ? 170 : 230}px"></div></div>`; host.appendChild(d);
      const series = []; ms.forEach((m, i) => { const col = SER[(METRICS.indexOf(m)) % 4]; series.push({ name: m.n, color: SER[i % 4], values: R.cur.map(s => ({ t: s.t, v: m.f(s) })) }); if (R.prev) series.push({ name: m.n + ' (prev.)', color: SER[i % 4], dash: true, values: R.prev.map((s, k) => ({ t: R.cur[k]?.t ?? s.t, v: m.f(s) })) }); });
      requestAnimationFrame(() => lineChart(d.querySelector('.chart'), { series: series.slice(0, 8), unit: u, digits: ms[0].d }));
    }
    if (!R.metrics.length) host.innerHTML = '<div class="empty">Select at least one metric</div>';
  }
};
export { C, SER, m3h, sevChip, ago, dstr, sum, bar, kv };
