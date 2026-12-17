import { PROJECT, DESIGN, ASSUMPTIONS, A, STATUS, GPM_TO_M3H, FT_TO_BAR, INSTALLED_TR, KW_PER_TR } from './data.js';
import { evaluate, series, setAnchor, H, DAY } from './sim.js';
import { fmt, sparkline, hideTip } from './charts.js';
import { initTwin, FLOW_COLORS } from './twin.js';
import { POINTS, applyLive, LiveSource, pointsCSV, pointValue } from './integration.js';
import * as V from './views.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('mns.' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('mns.' + k, JSON.stringify(v)) };

// apply saved assumptions
for (const [k, v] of Object.entries(store.get('assumptions', {}))) if (ASSUMPTIONS[k]) ASSUMPTIONS[k].v = v;

const ctx = {
  scenario: ['today', 'summer'].includes(new URLSearchParams(location.search).get('scenario')) ? new URLSearchParams(location.search).get('scenario') : store.get('scenario', 'today'), acked: new Set(store.get('acked', [])), alarmFilter: {}, now: Date.now(),
  trend: { metrics: ['load', 'power', 'kwtr'], range: '24h', compare: false },
  cfg: store.get('source', { mode: 'sim', transport: 'rest', url: '', interval: 5 }),
  Hs: null, history: [], maint: [], energy: {}, live: null
};
let S = null;

// ---------------- history ----------------
function buildHistory() {
  const now = Date.now(); ctx.now = now; setAnchor(now);
  const step5 = 5 * 60e3, d0 = Math.floor((now - DAY) / step5) * step5 + step5;
  const day = series(d0, now, step5, ctx.scenario);
  const h0 = Math.floor((now - 30 * DAY) / H) * H + H;
  const month = series(h0, now, H, ctx.scenario);
  ctx.Hs = { day, month, builtAt: now };
  ctx.history = V.alarmHistory(month, now);
  computeEnergy();
}
function computeEnergy() {
  const { day, month } = ctx.Hs, mid = new Date(); mid.setHours(0, 0, 0, 0);
  const today = day.filter(s => s.t >= mid.getTime()), dh = 5 / 60;
  const e = { todayKWh: V.sum(today, s => s.power.total) * dh, todayTRh: V.sum(today, s => s.load) * dh, waterToday: V.sum(today, s => s.water.makeup) * dh };
  e.monthKWh = V.sum(month, s => s.power.total); e.monthTRh = V.sum(month, s => s.load);
  e.savedKWh = V.sum(month, s => Math.max(0, s.load * A('baselineKWTR') - s.power.plant));
  const cr = A('baselineCOC'), c = A('coc'); e.waterSaved = V.sum(month, s => s.water.evap * (cr / (cr - 1) - c / (c - 1)));
  e.costToday = e.todayKWh * A('tariff') + e.waterToday * A('waterPrice'); e.costPerTRh = e.costToday / Math.max(e.todayTRh, 1);
  e.costMonth = e.monthKWh * A('tariff') + V.sum(month, s => s.water.makeup) * A('waterPrice');
  ctx.energy = e;
}
ctx.trendData = () => {
  const r = ctx.trend.range, { day, month } = ctx.Hs;
  const metrics = V.METRICS.filter(m => ctx.trend.metrics.includes(m.k));
  if (r === '24h') return { metrics, cur: day, prev: ctx.trend.compare ? series(day[0].t - DAY, day.at(-1).t - DAY, 5 * 60e3, ctx.scenario) : null, stepH: 5 / 60, label: 'Last 24 hours (5-min)' };
  const n = r === '7d' ? 168 : 720, cur = month.slice(-n);
  return { metrics, cur, prev: ctx.trend.compare ? (r === '7d' ? month.slice(-2 * n, -n) : series(cur[0].t - 30 * DAY, cur.at(-1).t - 30 * DAY, H, ctx.scenario)) : null, stepH: 1, label: r === '7d' ? 'Last 7 days (hourly)' : 'Last 30 days (hourly)' };
};

// ---------------- KPI strip ----------------
const KPIS = [
  { k: 'cap', l: 'Cooling capacity', u: 'TR', v: S => fmt(S.capacity.available), sub: S => `Available of ${fmt(INSTALLED_TR)} TR installed (4 × 2,250)`, sp: null },
  { k: 'load', l: 'Cooling load', u: 'TR', v: S => fmt(S.load), sub: S => S.unmet > 0 ? `Unmet ${fmt(S.unmet)} TR` : `${S.chillers.filter(c => c.run).length} chillers · ${fmt(S.ambient.wb, 1)} °C WB`, sp: s => s.load },
  { k: 'util', l: 'Capacity utilisation', u: '%', v: S => fmt(S.util, 1), sub: S => `${fmt(S.utilAvail, 1)} % of available capacity`, sp: s => s.util },
  { k: 'kwtr', l: 'Plant efficiency', u: 'kW/TR', v: S => fmt(S.kWTR, 3), sub: S => `Chillers ${fmt(S.chillerKWTR, 3)} kW/TR`, sp: s => s.kWTR },
  { k: 'cop', l: 'Coefficient of performance', u: 'COP', v: S => fmt(S.cop, 2), sub: S => `Chillers ${fmt(KW_PER_TR / S.chillerKWTR, 2)}`, sp: s => s.cop },
  { k: 'pow', l: 'Total power demand', u: 'kW', v: S => fmt(S.power.total), sub: S => `Chillers ${fmt(S.power.chillers)} · pumps ${fmt(S.power.pumps)} · fans ${fmt(S.power.ctFans)}`, sp: s => s.power.total },
  { k: 'kwh', l: 'Energy consumption', u: 'kWh today', v: () => fmt(ctx.energy.todayKWh), sub: () => `${fmt(ctx.energy.monthKWh / 1000, 1)} MWh last 30 days`, sp: null },
  { k: 'cost', l: 'Cooling production cost', u: 'EGP/TRh', v: () => fmt(ctx.energy.costPerTRh, 3), sub: () => `Today ${fmt(ctx.energy.costToday)} EGP · ${A('tariff')} EGP/kWh`, sp: null }
];
function renderKPIs() {
  const host = $('#kpis');
  if (!host.children.length) host.innerHTML = KPIS.map(k => `<div class="kpi" data-k="${k.k}"><label>${k.l}</label><div class="kv-line"><strong></strong><em>${k.u}</em></div><small></small><div class="spark"></div></div>`).join('');
  for (const k of KPIS) { const el = $(`.kpi[data-k="${k.k}"]`, host); $('strong', el).textContent = k.v(S); $('small', el).textContent = k.sub(S); }
}
function renderSparks() {
  for (const k of KPIS) { const el = $(`.kpi[data-k="${k.k}"] .spark`); if (!el) continue; if (k.sp) sparkline(el, ctx.Hs.day.filter((_, i) => i % 3 === 0).map(k.sp), 'var(--accent)', { height: 22 }); else if (k.k === 'kwh') sparkline(el, ctx.Hs.day.filter((_, i) => i % 3 === 0).map(s => s.power.total), 'var(--accent)', { height: 22 }); else if (k.k === 'cost') sparkline(el, ctx.Hs.day.filter((_, i) => i % 3 === 0).map(s => (s.power.total * A('tariff') + s.water.makeup * A('waterPrice')) / Math.max(s.load, 1)), 'var(--accent)', { height: 22 }); else el.innerHTML = `<div class="capbar">${S.chillers.map(c => `<i class="st-${c.status}" title="${c.id}: ${STATUS[c.status].label}"></i>`).join('')}</div>`; }
}

// ---------------- overview side panel ----------------
function renderSide() {
  const h = S.hyd, grp = [['Chillers', S.chillers], ['Cooling towers', S.towers], ['Primary CHW pumps', S.chwp], ['Secondary CHW pumps', S.schwp], ['Condenser pumps', S.cwp], ['Make-up pumps', S.mkwp], ['AHUs', S.ahus]];
  const al = S.alarms;
  $('#ovSide').innerHTML = `
  <div class="side-sec"><div class="side-h">Chilled water</div>
    <div class="tri"><div><label>Supply</label><b>${fmt(h.chws, 1)}<em>°C</em></b></div><div><label>Return</label><b>${fmt(h.chwr, 1)}<em>°C</em></b></div><div><label>ΔT</label><b>${fmt(h.dT, 1)}<em>°C</em></b></div></div>
    <div class="duo"><div><label>Flow (secondary)</label><b>${fmt(h.secGPM * GPM_TO_M3H)}<em>m³/h</em></b></div><div><label>Differential pressure</label><b>${fmt(h.dpBar, 2)}<em>bar</em></b></div></div>
    <div class="mini-note">Design 4.0 / 12.0 °C (39.2 / 53.6 °F) · primary ${fmt(h.priGPM * GPM_TO_M3H)} m³/h · CW ${fmt(h.cws, 1)} → ${fmt(h.cwr, 1)} °C</div></div>
  <div class="side-sec"><div class="side-h">Equipment running / installed</div>
    ${grp.map(([n, a]) => `<div class="eqrow"><span>${n}</span><span class="dots">${a.map(e => `<i class="st-${e.status}" title="${e.id} – ${STATUS[e.status].label}"></i>`).join('')}</span><b>${a.filter(e => e.run).length}/${a.length}</b></div>`).join('')}</div>
  <div class="side-sec two"><div><label>Plant availability</label><b>${fmt(S.availability, 1)}<em>%</em></b><small>${S.counts.unavailable} unit(s) unavailable</small></div><div class="click" data-go="alarms"><label>Active alarms</label><b class="${al.some(a => a.sev === 'critical') ? 'txt-crit' : al.length ? 'txt-warn' : ''}">${al.length}</b><small>${al.filter(a => !ctx.acked.has(a.key)).length} unacknowledged</small></div></div>
  <div class="side-sec grow"><div class="side-h">Latest alarms <a data-go="alarms">View all ›</a></div>
    <div class="alist">${al.slice(0, 5).map(a => `<div class="aitem" data-focus="${a.id}">${V.sevChip(a.sev)}<div><b>${a.id}</b><span>${a.text}</span></div></div>`).join('') || '<div class="empty">No active alarms</div>'}</div></div>`;
}

// ---------------- twin & detail card ----------------
let twin = null, introT = 0;
const findEq = id => { for (const k of ['chillers', 'towers', 'chwp', 'schwp', 'cwp', 'mkwp']) { const e = S[k].find(x => x.id === id); if (e) return [e, k]; } return [null, id?.startsWith('AS') ? 'as' : id?.startsWith('EXT') ? 'ext' : null]; };
function pinText(id, e, s) {
  if (id.startsWith('AS-')) return fmt(s.hyd.priGPM * GPM_TO_M3H / 2) + ' m³/h';
  if (id.startsWith('EXT-')) return fmt(s.water.tankP, 2) + ' bar';
  if (!e) return '';
  if (e.status === 'fault' || e.status === 'maint' || e.status === 'blocked') return STATUS[e.status].label;
  if (id.startsWith('CH-')) return e.run ? fmt(e.TR) + ' TR · ' + fmt(e.kWTR, 2) : 'Standby';
  if (id.startsWith('CT-')) return e.run ? 'Fan ' + fmt(e.fan[0] * 100) + '% · ' + fmt(e.cwOut, 1) + '°C' : 'Standby';
  if (id.startsWith('SCHWP') || id.startsWith('MKWP')) return e.run ? fmt(e.speed * 100) + '% · ' + fmt(e.kW) + ' kW' : 'Standby';
  return e.run ? fmt(e.flowGPM * GPM_TO_M3H) + ' m³/h' : 'Off';
}
const TAB_OF = { chillers: 'chillers', towers: 'towers', chwp: 'pumps', schwp: 'pumps', cwp: 'pumps', mkwp: 'water', as: 'pumps', ext: 'water' };
function detailHTML(id) {
  const [e, k] = findEq(id); const kvs = []; let title = id, desc = '', spark = null, sparkLabel = '';
  const kv = (a, b, u = '') => kvs.push(`<div class="kv"><span>${a}</span><b>${b}${u ? ' <em>' + u + '</em>' : ''}</b></div>`);
  if (k === 'chillers') { desc = 'Water-cooled centrifugal chiller · 2,250 TR · R134a · 6.6 kV · BOQ Item 1'; kv('Cooling output', fmt(e.TR), 'TR'); kv('Load', fmt(e.plr * 100), '%'); kv('Power', fmt(e.kW), 'kW'); kv('Efficiency', e.run ? fmt(e.kWTR, 3) : '—', 'kW/TR'); kv('COP', e.run ? fmt(e.cop, 2) : '—'); kv('CHW in / out', fmt(e.chwEWT, 1) + ' / ' + fmt(e.chwLWT, 1), '°C'); kv('CW in / out', fmt(e.cwEWT, 1) + ' / ' + fmt(e.cwLWT, 1), '°C'); kv('Evap / cond', e.run ? fmt(e.evapP) + ' / ' + fmt(e.condP) : '—', 'kPa'); kv('Motor current', fmt(e.amps), 'A'); const i = S.chillers.indexOf(e); spark = ctx.Hs.day.map(s => s.chillers[i].TR); sparkLabel = 'Cooling output 24 h (TR)'; }
  else if (k === 'towers') { desc = 'Induced-draft axial-fan tower · 6,750 GPM · 2 × 55 kW VFD fans · BOQ Item 2'; kv('CW in / out', e.run ? fmt(e.cwIn, 1) + ' / ' + fmt(e.cwOut, 1) : '—', '°C'); kv('Approach', e.run ? fmt(e.approach, 1) : '—', '°C'); kv('Range', fmt(e.range, 1), '°C'); kv('Fan 1 / 2', fmt(e.fan[0] * 100) + ' / ' + fmt(e.fan[1] * 100), '%'); kv('Fan power', fmt(e.fanKW, 1), 'kW'); kv('Vibration F1 / F2', fmt(e.vib[0], 1) + ' / ' + fmt(e.vib[1], 1), 'mm/s'); kv('Basin level', fmt(e.basin), '%'); kv('Evaporation', fmt(e.evap, 1), 'm³/h'); const i = S.towers.indexOf(e); spark = ctx.Hs.day.map(s => s.towers[i].fan[0] * 100); sparkLabel = 'Fan speed 24 h (%)'; }
  else if (e) { const d = DESIGN[k]; desc = `${d.desc} · ${fmt(d.flowGPM)} GPM @ ${d.headFt} ft · ${d.drive} · BOQ ${d.boq}`; kv('Role', e.role); kv('Flow', fmt(e.flowGPM * GPM_TO_M3H), 'm³/h'); kv('Head', e.run ? fmt(e.headFt * FT_TO_BAR, 2) : '—', 'bar'); kv('Speed', e.run ? fmt(e.speed * 100) : '0', '%'); kv('Power', fmt(e.kW, 1), 'kW'); if (e.run) kv('Specific power', fmt(e.kW / Math.max(e.flowGPM * GPM_TO_M3H, 1) * 1000, 0), 'W per m³/h'); const i = S[k].indexOf(e); spark = ctx.Hs.day.map(s => s[k][i].flowGPM * GPM_TO_M3H); sparkLabel = 'Flow 24 h (m³/h)'; }
  else if (k === 'as') { desc = 'Air separator 22" · 11,000 GPM · auto air vent & strainer · BOQ Item 14'; kv('Through-flow (est.)', fmt(S.hyd.priGPM * GPM_TO_M3H / 2), 'm³/h'); kv('Rated flow', fmt(11000 * GPM_TO_M3H), 'm³/h'); kv('Loading', fmt(S.hyd.priGPM / 2 / 11000 * 100), '%'); spark = ctx.Hs.day.map(s => s.hyd.priGPM * GPM_TO_M3H / 2); sparkLabel = 'Flow 24 h (m³/h)'; }
  else if (k === 'ext') { desc = 'Automatic expansion tank 3 m³ with pressurisation pumps & control panel (BACnet) · BOQ Item 11'; kv('System pressure', fmt(S.water.tankP, 2), 'bar'); kv('Volume', '3', 'm³'); kv('Static tanks', '9 × 2 m³ + 1 × 1 m³'); spark = ctx.Hs.day.map(s => s.water.tankP); sparkLabel = 'System pressure 24 h (bar)'; }
  const st = e ? e.status : 'run', alarms = S.alarms.filter(a => a.id === id);
  ctx._spark = spark;
  return `<div class="dc-h"><div><b>${title}</b>${V.chip(st)}</div><button class="x" data-act="closecard" aria-label="Close">×</button></div>
    <div class="dc-d">${desc}</div>${e && e.note && e.note !== 'Running' ? `<div class="dc-note">${e.note}</div>` : ''}
    <div class="kvs dense">${kvs.join('')}</div>
    ${alarms.length ? `<div class="dc-al">${alarms.map(a => `<div>${V.sevChip(a.sev)} ${a.text}</div>`).join('')}</div>` : ''}
    ${spark ? `<div class="dc-sp"><label>${sparkLabel}</label><div class="sp" data-sp></div></div>` : ''}
    <div class="dc-b"><button class="btn sm" data-act="focus">Zoom to</button>${TAB_OF[k] ? `<button class="btn sm" data-go="${TAB_OF[k]}">Open ${TAB_OF[k]} tab ›</button>` : ''}</div><div class="dc-sim">${live && S.liveCount ? 'Live where mapped · BOQ design basis' : 'SIMULATED reading · BOQ design basis'}</div>`;
}
function renderCard() {
  const card = $('#detail'), id = twin?.selected;
  if (!id) { card.hidden = true; return; }
  card.hidden = false; card.innerHTML = detailHTML(id);
  const sp = $('[data-sp]', card); if (sp && ctx._spark) sparkline(sp, ctx._spark.filter((_, i) => i % 2 === 0), 'var(--accent)', { height: 40 });
}

// ---------------- views ----------------
const VIEWS = { overview: null, chillers: V.chillers, pumps: V.pumps, towers: V.towers, ventilation: V.ventilation, energy: V.energy, water: V.water, alarms: V.alarms, maintenance: V.maintenance, sustainability: V.sustainability, trends: V.trends };
let active = 'overview';
const built = {};
const vq = root => key => root.querySelector(`[data-live="${key}"],[data-chart="${key}"]`);
function showView(id, push = true) {
  if (!VIEWS.hasOwnProperty(id)) id = 'overview';
  active = id; hideTip();
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + id));
  if (push) history.replaceState(null, '', '#' + id);
  document.body.dataset.view = id;
  const tb = $(`#tabs [data-tab="${id}"]`); if (tb) { const nm = tb.title; $('#pageTitle').textContent = nm; document.title = `${nm} · Mansoura Cooling Plant`; }
  if (id === 'overview') { renderSparks(); return; }
  const root = $('#v-' + id), view = VIEWS[id];
  if (!built[id] || id === 'trends') { root.innerHTML = view.html(ctx); built[id] = true; }
  if (id === 'maintenance' || id === 'alarms') ctx.maint = V.maintenanceModel(S, ctx.Hs.month, ctx.now);
  view.live(S, vq(root), ctx);
  fitView(root);
  requestAnimationFrame(() => view.charts(ctx.Hs, vq(root), ctx, S));
}

// ---------------- no-scroll fitting: long tables paginate to the rows that fit; last resort, the tab scales down ----------------
const pages = {};
const desktop = () => innerWidth > 1000;
function paginate(root) {
  let stuck = false;
  for (const p of root.querySelectorAll('.panel-b')) {
    const panel = p.closest('.panel'), head = panel.querySelector('.panel-h'), key = root.id + ':' + (head?.querySelector('h3')?.textContent || '');
    const tb = p.querySelector('table.tbl tbody'), rows = tb ? [...tb.rows].filter(r => !r.classList.contains('tot')) : [];
    rows.forEach(r => r.hidden = false);
    let pager = head?.querySelector('.pager');
    const over = () => p.scrollHeight > p.clientHeight + 1;
    if (!desktop() || !over() || rows.length < 5) { if (pager) pager.hidden = true; if (desktop() && over() && !p.querySelector('.chart')) stuck = true; continue; }
    const rh = rows[0].offsetHeight || 24;
    let per = Math.max(3, rows.length - Math.ceil((p.scrollHeight - p.clientHeight) / rh));
    const show = pg => rows.forEach((r, i) => r.hidden = i < pg * per || i >= (pg + 1) * per);
    show(0); while (over() && per > 3) { per--; show(0); }
    if (over()) stuck = true;
    const n = Math.ceil(rows.length / per), pg = Math.min(pages[key] || 0, n - 1); pages[key] = pg; show(pg);
    if (!pager) { pager = document.createElement('div'); pager.className = 'pager'; head.appendChild(pager); }
    pager.hidden = false; pager.dataset.key = key;
    pager.innerHTML = `<button data-pg="-1" ${pg ? '' : 'disabled'} aria-label="Previous rows">‹</button><span>${pg * per + 1}–${Math.min(rows.length, (pg + 1) * per)} of ${rows.length}</span><button data-pg="1" ${pg < n - 1 ? '' : 'disabled'} aria-label="Next rows">›</button>`;
  }
  return stuck || root.scrollHeight > root.clientHeight + 1;
}
function fitView(root) {
  root.style.zoom = '';
  if (!desktop() || root.id === 'v-overview') return;
  let f = 1;
  const floor = innerHeight < 640 ? 0.68 : innerHeight < 700 ? 0.72 : 0.8;
  while (paginate(root) && f > floor) { f = +(f - 0.04).toFixed(2); root.style.zoom = f; }
  if (f < 1) paginate(root);
}
function liveActive() {
  if (active === 'overview') return;
  const root = $('#v-' + active), view = VIEWS[active];
  if (active === 'trends') return; // static period view
  if (active === 'maintenance') ctx.maint = V.maintenanceModel(S, ctx.Hs.month, ctx.now);
  view.live(S, vq(root), ctx);
  if (paginate(root) && !root.style.zoom) fitView(root);
}
function redrawCharts() { if (active === 'overview') { renderSparks(); return; } VIEWS[active].charts(ctx.Hs, vq($('#v-' + active)), ctx, S); }

// ---------------- tick ----------------
let live = null;
function tick() {
  const now = Date.now(); ctx.now = now;
  S = evaluate(now, ctx.scenario);
  if (live) { applyLive(S, live.values); }
  if (ctx.Hs && now - ctx.Hs.builtAt > 5 * 60e3) { buildHistory(); redrawCharts(); }
  $('#clock').innerHTML = `<b>${new Date(now).toLocaleTimeString('en-GB')}</b><span>${new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span>`;
  $('#amb').innerHTML = `<span>Dry-bulb <b>${fmt(S.ambient.db, 1)} °C</b></span><span>Wet-bulb <b>${fmt(S.ambient.wb, 1)} °C</b></span><span>RH <b>${fmt(S.ambient.rh)} %</b></span>`;
  const un = S.alarms.filter(a => !ctx.acked.has(a.key)).length; $('#bellN').textContent = S.alarms.length; $('#bell').classList.toggle('hot', un > 0); $('#bell').classList.toggle('crit', S.alarms.some(a => a.sev === 'critical'));
  renderKPIs(); renderSide(); twin?.update(S, pinText); if (twin?.selected) renderCard();
  liveActive();
  const badge = $('#modeBadge');
  if (live && S.liveCount) { badge.className = 'badge live'; badge.textContent = `LIVE · ${S.liveCount} TAGS`; }
  else if (live) { badge.className = 'badge warn'; badge.textContent = 'LIVE · NO DATA – SIMULATED'; }
  else { badge.className = 'badge sim'; badge.textContent = ctx.scenario === 'summer' ? 'SIMULATED · SUMMER DESIGN DAY' : 'SIMULATED DATA'; }
}

// ---------------- settings ----------------
function openSettings(tab = 'source') {
  const m = $('#settings'); m.hidden = false;
  const c = ctx.cfg;
  $('#set-body').innerHTML = `
  <div class="set-tabs">${[['source', 'Data source'], ['assume', 'Assumptions'], ['points', 'Integration point list'], ['about', 'Project & sources']].map(([k, n]) => `<button data-st="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div class="set-pane" ${tab === 'source' ? '' : 'hidden'} data-pane="source">
    <p>The dashboard runs on a <b>physics-based simulator</b> fed only by the BOQ design data until a live source is connected. Connect it to a gateway (AVEVA Edge / System Platform / PI Web API, Schneider EcoStruxure Building Operation, SCADA, OPC UA or Modbus via Kepware / Node-RED) that publishes a flat JSON object of tag values, for example <code>{"MNS.DCP.CH01.KW": 1185.4, "MNS.DCP.PLANT.CHWS_T": 4.1}</code>. Tags not received stay simulated, and every KPI is recalculated from the merged values.</p>
    <div class="form"><label>Mode<select id="f-mode"><option value="sim" ${c.mode === 'sim' ? 'selected' : ''}>Simulation (design-based)</option><option value="live" ${c.mode === 'live' ? 'selected' : ''}>Live – external gateway</option></select></label>
    <label>Transport<select id="f-tr"><option value="rest" ${c.transport === 'rest' ? 'selected' : ''}>REST polling (JSON)</option><option value="ws" ${c.transport === 'ws' ? 'selected' : ''}>WebSocket (JSON push)</option></select></label>
    <label>Endpoint URL<input id="f-url" value="${c.url || ''}" placeholder="https://gateway.local/api/dcp/values or wss://…"></label>
    <label>Poll interval (s)<input id="f-int" type="number" min="1" value="${c.interval || 5}"></label></div>
    <div class="set-status">Status: <b id="f-status">${live ? live.status : 'Simulation'}</b></div>
    <div class="row"><button class="btn" data-act="savesrc">Apply</button></div>
    <p class="note">Protocol mapping in the project: chillers – BACnet interface; 6.6 kV soft starters – Modbus; pump/tower VFDs – BACnet (IP54); expansion tanks – BACnet to SCADA; DDC panels LCP-01..08 – Ethernet, BACnet/IP, Modbus/IP (BOQ Items 1, 11, 126–151).</p></div>
  <div class="set-pane" ${tab === 'assume' ? '' : 'hidden'} data-pane="assume">
    <p>These values are <b>not in the project files</b>. They drive the simulator and the cost, carbon and savings calculations. Changes apply immediately and are saved in this browser.</p>
    <table class="tbl"><thead><tr><th>Assumption</th><th>Value</th><th>Unit</th><th>Note</th></tr></thead><tbody>${Object.entries(ASSUMPTIONS).map(([k, a]) => `<tr><td>${a.label}</td><td><input class="num" data-as="${k}" type="number" step="any" value="${a.v}"></td><td>${a.unit}</td><td class="muted">${a.note}</td></tr>`).join('')}</tbody></table>
    <div class="row"><button class="btn" data-act="saveas">Apply assumptions</button><button class="btn ghost" data-act="resetas">Reset defaults</button></div></div>
  <div class="set-pane" ${tab === 'points' ? '' : 'hidden'} data-pane="points">
    <p>${POINTS.length} integration points are mapped to dashboard values. Field addresses (BACnet object IDs, Modbus registers, OPC UA node IDs) are <b>TBD</b>: they come from the BMS/SCADA points schedule at commissioning.</p>
    <div class="row"><button class="btn" data-act="ptcsv">Export point list (CSV)</button></div>
    <div class="scroll-y" style="max-height:52vh"><table class="tbl"><thead><tr><th>Tag</th><th>Description</th><th>Unit</th><th>Protocol</th><th>Source system</th><th>Address</th><th>Value</th></tr></thead><tbody>${POINTS.map(p => { const v = pointValue(S, p); return `<tr><td><code>${p.tag}</code></td><td>${p.desc}</td><td>${p.unit}</td><td>${p.proto}</td><td class="muted">${p.system}</td><td>${p.address}</td><td>${v == null ? '—' : fmt(v, 2)}${S.liveTags?.has(p.tag) ? ' <span class="chip st-run"><i></i>live</span>' : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
  <div class="set-pane" ${tab === 'about' ? '' : 'hidden'} data-pane="about">
    <div class="kvs dense">${[['Project', PROJECT.subtitle], ['Owner', PROJECT.owner], ['Consultant', PROJECT.consultant], ['Location', PROJECT.location], ['Duration', PROJECT.duration], ['BOQ revision', PROJECT.boqRev]].map(([a, b]) => `<div class="kv"><span>${a}</span><b>${b}</b></div>`).join('')}</div>
    <div class="sub-h">Files analysed</div><ul>${PROJECT.sources.map(s => `<li>${s}</li>`).join('')}</ul>
    <div class="sub-h">Data integrity</div><ul><li>Equipment quantities, capacities, flows, heads, motor/VFD ratings, temperatures, electrical and BMS scope are taken from the BOQ (item numbers shown in each view).</li><li>Fan-wall arrays are not in the BOQ: the ventilation tab covers the AHUs and exhaust fans that are.</li><li>All live readings, alarms, run hours and history are <b>simulated</b> from the design data and the listed assumptions until a live source is connected.</li><li>The 3D model is a concept: positions, pipe routes and shapes are illustrative; the DWG drawings could not be read without CAD software.</li></ul></div>`;
  $('#f-mode')?.addEventListener('change', () => { });
}
function startSource() {
  live?.stop(); live = null;
  if (ctx.cfg.mode === 'live') { live = new LiveSource(ctx.cfg, s => { const el = $('#f-status'); if (el) el.textContent = s; }); live.start(); }
}

// ---------------- export helpers ----------------
function download(name, text, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const csv = rows => rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');

// ---------------- events ----------------
document.addEventListener('click', e => {
  const th = e.target.closest('[data-theme-set]'); if (th) { setTheme(th.dataset.themeSet, th); return; }
  const pgb = e.target.closest('[data-pg]'); if (pgb) { const k = pgb.parentElement.dataset.key; pages[k] = Math.max(0, (pages[k] || 0) + +pgb.dataset.pg); return paginate($('#v-' + active)); }
  const t = e.target.closest('[data-tab],[data-go],[data-focus],[data-act],[data-ack],[data-st],[data-range],[data-filter],[data-cam],[data-mode]'); if (!t) return;
  if (t.dataset.tab) return showView(t.dataset.tab);
  if (t.dataset.go) { $('#settings').hidden = true; return showView(t.dataset.go); }
  if (t.dataset.mode) { clearTimeout(introT); $('#lyCap').classList.remove('on'); return twin?.setLayers(t.dataset.mode === 'layers'); }
  if (t.dataset.filter) { $$('[data-filter]').forEach(b => b.setAttribute('aria-pressed', b === t)); return twin?.setFilter(t.dataset.filter); }
  if (t.dataset.cam) { const c = t.dataset.cam; if (c === 'home') twin.home(); if (c === 'top') twin.top(); if (c === 'labels') t.setAttribute('aria-pressed', twin.toggleLabels()); if (c === 'flow') { const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); twin.setFlows(on); } return; }
  if (t.dataset.focus) { const id = t.dataset.focus; const [eq, k] = findEq(id); if (!eq && !k) return showView('alarms'); showView('overview'); twin.select(id); twin.focus(id); renderCard(); return; }
  if (t.dataset.ack) { ctx.acked.add(t.dataset.ack); store.set('acked', [...ctx.acked]); return liveActive(); }
  if (t.dataset.st) return openSettings(t.dataset.st);
  if (t.dataset.range) { ctx.trend.range = t.dataset.range; return showView('trends'); }
  const a = t.dataset.act;
  if (a === 'closecard') { twin.select(null); renderCard(); }
  else if (a === 'focus') twin.focus(twin.selected);
  else if (a === 'ackall') { S.alarms.forEach(x => ctx.acked.add(x.key)); store.set('acked', [...ctx.acked]); liveActive(); }
  else if (a === 'csv') download('alarm-history.csv', csv([['Severity', 'Source', 'Message', 'Raised', 'Cleared', 'Type'], ...ctx.history.map(h => [h.sev, h.id, h.text, new Date(h.from).toISOString(), h.to ? new Date(h.to).toISOString() : 'active', h.kind])]));
  else if (a === 'tcsv') { const R = ctx.trendData(); download(`trend-${ctx.trend.range}.csv`, csv([['Timestamp', ...R.metrics.map(m => m.n + (m.u ? ' (' + m.u + ')' : ''))], ...R.cur.map(s => [new Date(s.t).toISOString(), ...R.metrics.map(m => m.f(s).toFixed(m.d + 1))])])); }
  else if (a === 'print') window.print();
  else if (a === 'settings') openSettings();
  else if (a === 'closeset') $('#settings').hidden = true;
  else if (a === 'savesrc') { ctx.cfg = { mode: $('#f-mode').value, transport: $('#f-tr').value, url: $('#f-url').value.trim(), interval: +$('#f-int').value || 5 }; store.set('source', ctx.cfg); startSource(); tick(); }
  else if (a === 'saveas') { const o = {}; $$('[data-as]').forEach(i => { const v = parseFloat(i.value); if (!isNaN(v)) { ASSUMPTIONS[i.dataset.as].v = v; o[i.dataset.as] = v; } }); store.set('assumptions', o); rebuild(); openSettings('assume'); }
  else if (a === 'resetas') { localStorage.removeItem('mns.assumptions'); location.reload(); }
  else if (a === 'ptcsv') download('mansoura-dcp-point-list.csv', pointsCSV(S));
  else if (a === 'snap') { const url = twin.snapshot(); const w = document.createElement('a'); w.href = url; w.download = 'mansoura-digital-twin.png'; w.click(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'scenario') { ctx.scenario = t.value; store.set('scenario', t.value); rebuild(); }
  if (t.dataset.f) { ctx.alarmFilter[t.dataset.f] = t.value; liveActive(); }
  if (t.dataset.m) { const s = new Set(ctx.trend.metrics); t.checked ? s.add(t.dataset.m) : s.delete(t.dataset.m); ctx.trend.metrics = V.METRICS.map(m => m.k).filter(k => s.has(k)); showView('trends'); }
  if (t.hasAttribute('data-cmp')) { ctx.trend.compare = t.checked; showView('trends'); }
});
document.addEventListener('input', e => { if (e.target.dataset.f === 'q') { ctx.alarmFilter.q = e.target.value; liveActive(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#settings').hidden = true; if (twin?.selected) { twin.select(null); renderCard(); } } });
let rT, lastH = 0; const refit = () => { clearTimeout(rT); rT = setTimeout(() => { if (active !== 'overview') fitView($('#v-' + active)); redrawCharts(); }, 120); };
addEventListener('resize', refit);
new ResizeObserver(([e]) => { const h = Math.round(e.contentRect.height) * 10000 + Math.round(e.contentRect.width); if (h !== lastH) { lastH = h; refit(); } }).observe($('#main'));

function rebuild() { Object.keys(built).forEach(k => delete built[k]); buildHistory(); tick(); showView(active, false); }

// ---------------- search: equipment id or section name → focus it ----------------
function initSearch() {
  const ids = ['chillers', 'towers', 'chwp', 'schwp', 'cwp', 'mkwp'].flatMap(k => (S[k] || []).map(e => e.id));
  const tabs = [...document.querySelectorAll('#tabs button')];
  $('#eqList').innerHTML = ids.map(i => `<option value="${i}">`).join('') + tabs.map(b => `<option value="${b.title}">`).join('');
  const f = $('#searchForm'), inp = $('#search'), norm = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  f.addEventListener('submit', e => {
    e.preventDefault(); const q = norm(inp.value); if (!q) return;
    const hit = ids.find(i => norm(i) === q) || ids.find(i => norm(i).startsWith(q));
    const tab = !hit && tabs.find(b => norm(b.title).includes(q));
    f.classList.toggle('miss', !hit && !tab);
    if (hit && twin) { showView('overview'); twin.select(hit); twin.focus(hit); renderCard(); inp.value = hit; inp.blur(); }
    else if (tab) { showView(tab.dataset.tab); inp.value = ''; inp.blur(); }
  });
  inp.addEventListener('input', () => f.classList.toggle('miss', false));
  addEventListener('keydown', e => { const t = document.activeElement?.tagName; if (e.key === '/' && t !== 'INPUT' && t !== 'SELECT') { e.preventDefault(); inp.focus(); } });
}

// ---------------- light / dark theme: circular reveal from the toggle (as in the reference video) ----------------
const THEME_KEY = 'mns.theme';
function paintTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=color-scheme]')?.setAttribute('content', t);
  $$('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', b.dataset.themeSet === t));
  twin?.setTheme?.(t);
}
function setTheme(t, from) {
  if (t === document.documentElement.dataset.theme) return;
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || still) { paintTheme(t); return; }
  const r = from?.getBoundingClientRect(), x = r ? r.left + r.width / 2 : 0, y = r ? r.top + r.height / 2 : 0;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => paintTheme(t));
  setTimeout(() => { if (document.documentElement.dataset.theme !== t) { vt.skipTransition?.(); paintTheme(t); } }, 900); // never leave the switch half-done
  vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 760, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { });
}

// ---------------- boot ----------------
function boot() {
  $('#scenario').value = ctx.scenario;
  $('#flowLegend').innerHTML = [['chws', 'CHW supply'], ['chwr', 'CHW return'], ['cwc', 'Condenser to chiller'], ['cwh', 'Condenser to tower'], ['mk', 'Make-up']].map(([k, n]) => `<span><i style="background:${FLOW_COLORS[k]}"></i>${n}</span>`).join('');
  buildHistory();
  S = evaluate(Date.now(), ctx.scenario);
  try { twin = initTwin($('#twin'), { onSelect: () => renderCard(), onMode: m => $$('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); }) }); } catch (err) { $('#twin').innerHTML = `<div class="empty">3D view could not start (${err.message}). Use a browser with WebGL enabled.</div>`; }
  paintTheme(document.documentElement.dataset.theme || 'light');
  startSource();
  initSearch();
  tick();
  showView((location.hash || '#overview').slice(1), false);
  setInterval(tick, 2000);
  $('#loading')?.remove();
  // deep links for presentations: ?select=CH-1  ·  ?settings=points
  const q = new URLSearchParams(location.search);
  if (q.get('select') && twin) setTimeout(() => { twin.select(q.get('select')); twin.focus(q.get('select')); renderCard(); }, 300);
  if (q.get('settings')) openSettings(q.get('settings'));
  // intro (once per session, as in the reference video): engineering layers → assemble into the live twin
  if (twin && (q.get('layers') === '1' || (!q.get('select') && !sessionStorage.getItem('mns.intro') && active === 'overview'))) {
    twin.setLayers(true, { instant: true });
    if (q.get('layers') !== '1') {
      sessionStorage.setItem('mns.intro', '1'); const cap = $('#lyCap'); cap.textContent = 'System layers → assembling live digital twin'; cap.classList.add('on');
      introT = setTimeout(() => { twin.setLayers(false); cap.classList.remove('on'); }, 3400);
    }
  }
}
boot();
