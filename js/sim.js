// Physics-based plant simulator driven only by BOQ design data + the editable ASSUMPTIONS.
// Deterministic: the same timestamp always yields the same readings, so 24 h / 30 day history
// is reproduced by evaluating the model at past times. Every value it produces is SIMULATED.
import { DESIGN, INSTALLED_TR, A, KW_PER_TR, GPM_TO_M3H, FT_TO_BAR } from './data.js';

const H = 3600e3, DAY = 24 * H;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- deterministic noise ----------
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = Math.imul(n, 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
function hstr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function vnoise(key, x) { const k = hstr(key), i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); const a = hash(k + i * 7919), b = hash(k + (i + 1) * 7919); return (a + (b - a) * u) * 2 - 1; }
const nz = (key, t, periodMin = 30) => vnoise(key, t / (periodMin * 60e3));

// ---------- simulated equipment events (faults / maintenance / warnings) ----------
const EVENT_POOL = [
  ['CH-1', 'fault', 'Compressor high discharge temperature trip'], ['CH-2', 'fault', 'Evaporator low refrigerant temperature trip'],
  ['CH-3', 'maint', 'Planned maintenance – oil & filter change'], ['CH-4', 'fault', 'Condenser high pressure cut-out'],
  ['CHWP-02', 'maint', 'Planned maintenance – mechanical seal inspection'], ['CWP-03', 'fault', 'Motor overload trip (MCC-02)'],
  ['SCHWP-01', 'fault', 'VFD DC-bus over-voltage fault'], ['SCHWP-03', 'maint', 'Planned maintenance – bearing lubrication'],
  ['CT-1', 'maint', 'Basin cleaning & strainer check'], ['CT-2', 'fault', 'Fan VFD communication loss (BACnet)'],
  ['CT-4', 'warn', 'Fan gearbox oil level low'], ['MKWP-02', 'fault', 'Make-up pump dry-run protection'],
  ['AHU-01', 'warn', 'Bag filter differential pressure high'], ['AHU-03', 'fault', 'Supply fan motor overload'],
  ['CHWP-04', 'warn', 'Pump bearing vibration high'], ['CH-2', 'warn', 'Condenser approach high – tube fouling suspected'],
  ['SCHWP-02', 'warn', 'VFD heatsink temperature high'], ['AHU-05', 'maint', 'Planned maintenance – belt & filter change']
];
let ANCHOR = Math.floor(Date.now() / H) * H;
export function setAnchor(t) { ANCHOR = Math.floor(t / H) * H; }
function demoEvents() {
  return [
    { id: 'SCHWP-04', type: 'maint', text: 'Planned maintenance – coupling alignment & seal replacement', from: ANCHOR - 3 * H, to: ANCHOR + 4 * H, demo: true },
    { id: 'CT-3', type: 'warn', text: 'Fan F2 vibration high (gearbox) – monitor', from: ANCHOR - 30 * H, to: ANCHOR + 48 * H, demo: true },
    { id: 'AHU-04', type: 'warn', text: 'Bag filter differential pressure high', from: ANCHOR - 5 * H, to: ANCHOR + 20 * H, demo: true }
  ];
}
const evCache = new Map();
function eventsForDay(d) {
  if (evCache.has(d)) return evCache.get(d);
  const r = rng(d * 2654435761), out = [];
  const n = r() < 0.55 ? 1 : 0, m = r() < 0.3 ? 1 : 0;
  for (let k = 0; k < n + m; k++) {
    const p = EVENT_POOL[Math.floor(r() * EVENT_POOL.length)];
    const from = d * DAY + Math.floor(r() * 22) * H + Math.floor(r() * 4) * 15 * 60e3;
    const dur = p[1] === 'fault' ? (0.5 + r() * 5) * H : p[1] === 'maint' ? (3 + r() * 5) * H : (2 + r() * 10) * H;
    out.push({ id: p[0], type: p[1], text: p[2], from, to: from + dur });
  }
  evCache.set(d, out); return out;
}
export function eventsBetween(t0, t1) {
  const out = [];
  for (let d = Math.floor(t0 / DAY) - 1; d <= Math.floor(t1 / DAY); d++) for (const e of eventsForDay(d)) if (e.to > t0 && e.from < t1 && e.from < ANCHOR) out.push(e);
  for (const e of demoEvents()) if (e.to > t0 && e.from < t1) out.push(e);
  return out.sort((a, b) => a.from - b.from);
}
function activeEvents(t) { return eventsBetween(t, t + 1).filter(e => e.from <= t && e.to > t && e.from <= Math.max(t, ANCHOR)); }

// ---------- helpers ----------
function seasonOf(t) { const d = new Date(t); const doy = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / DAY; return 0.5 - 0.5 * Math.cos(2 * Math.PI * (doy - 20) / 365); }
function es(T) { return 0.6108 * Math.exp(17.27 * T / (T + 237.3)); }
function rhFrom(db, wb) { const e = es(wb) - 0.00066 * (1 + 0.00115 * wb) * 101.3 * (db - wb); return clamp(100 * e / es(db), 5, 100); }
// R134a saturation pressure (kPa abs) – table interpolation
const R134 = [[-10, 200.6], [0, 292.8], [10, 414.6], [20, 571.7], [30, 770.2], [40, 1016.6], [50, 1318.1]];
function psat(T) { for (let i = 1; i < R134.length; i++) if (T <= R134[i][0] || i === R134.length - 1) { const [a, pa] = R134[i - 1], [b, pb] = R134[i]; return pa + (pb - pa) * (T - a) / (b - a); } }
const gpmToKgs = g => g * 0.0630902;
function pumpElec(gpm, ft, eff) { return 9.81 * (gpm * 6.30902e-5) * (ft * 0.3048) / eff / A('motorEff'); }

// ---------- main model ----------
export function evaluate(t, scenario = 'today') {
  const d = new Date(t), h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600, dow = d.getDay();
  const s = scenario === 'summer' ? 0.97 : seasonOf(t);
  const ev = activeEvents(t);
  const evOf = id => ev.filter(e => e.id === id);
  const down = id => evOf(id).some(e => e.type === 'fault' || e.type === 'maint');
  const stateOf = id => { const e = evOf(id); if (e.some(x => x.type === 'fault')) return 'fault'; if (e.some(x => x.type === 'maint')) return 'maint'; return null; };
  const warnOf = id => evOf(id).find(x => x.type === 'warn');

  // ambient
  const dbMean = 15 + 14 * s, amp = 4.5 + 2.5 * s, diurnal = Math.sin(2 * Math.PI * (h - 9) / 24);
  const db = dbMean + amp * diurnal + 0.8 * nz('db', t, 90);
  const wb = Math.min(db - 1, db - (3.5 + 6.5 * s * (0.5 + 0.5 * diurnal)) + 0.4 * nz('wb', t, 120));
  const rh = rhFrom(db, wb);

  // cooling demand (campus via ETS)
  const weekend = dow === 5 || dow === 6; // Fri / Sat
  const prof = 0.56 + 0.44 * Math.exp(-(((h - 14.2) / 5.6) ** 2)) + (h > 8 && h < 16 && !weekend ? 0.05 : 0);
  let demand = INSTALLED_TR * (0.30 + 0.50 * s) * prof * (weekend ? 0.74 : 1) + 110 * (db - dbMean) + 0.025 * INSTALLED_TR * 0.5 * nz('load', t, 25);
  demand = clamp(demand, 900, 9400);

  // secondary loop flow from demand and achieved ΔT
  const dTsec = clamp(7.0 + 0.8 * s + 0.25 * nz('dt', t, 40), 5.0, 8.4);
  let secKgs = demand * KW_PER_TR / (4.186 * dTsec);
  let secGPM = secKgs / 0.0630902;

  // chiller availability & staging (lead/lag rotation weekly; primary/condenser pump dedicated)
  const week = Math.floor(t / (7 * DAY));
  const order = [0, 1, 2, 3].map(i => (i + week) % 4);
  const chUsable = i => !down(DESIGN.chiller.tags[i]) && !down(DESIGN.chwp.tags[i]) && !down(DESIGN.cwp.tags[i]);
  const avail = order.filter(chUsable);
  const nLoad = Math.ceil(demand / (0.9 * DESIGN.chiller.capacityTR));
  const nFlow = Math.ceil(secGPM / (DESIGN.chwp.flowGPM * 1.02));
  const nRun = clamp(Math.max(nLoad, nFlow, 1), 1, Math.max(avail.length, 1));
  const running = avail.slice(0, nRun);
  const availCapTR = avail.length * DESIGN.chiller.capacityTR;
  const servedTR = Math.min(demand, running.length * DESIGN.chiller.capacityTR);
  const unmet = demand - servedTR;

  // primary loop
  const priGPM = running.length * DESIGN.chwp.flowGPM;
  const lwtSet = DESIGN.chiller.chwOutC; // 4.0 °C
  const lwt = lwtSet + 0.06 * nz('lwt', t, 15) + (unmet > 0 ? 0.6 : 0);
  if (unmet > 0) { secKgs = servedTR * KW_PER_TR / (4.186 * dTsec); secGPM = secKgs / 0.0630902; }
  const chwr = lwt + dTsec;
  const decoupler = priGPM - secGPM; // + = supply→return bypass
  const chws = decoupler >= 0 ? lwt : (priGPM * lwt + (-decoupler) * chwr) / secGPM;
  const priReturn = (secGPM * chwr + Math.max(0, decoupler) * lwt) / priGPM;

  // secondary pumps (3 duty + 1 standby, VFD)
  const sAvail = DESIGN.schwp.tags.map((id, i) => ({ id, i })).filter(p => !down(p.id));
  const sOrder = [...sAvail].sort((a, b) => ((a.i + week) % 4) - ((b.i + week) % 4));
  const nSec = clamp(Math.ceil(secGPM / (0.92 * DESIGN.schwp.flowGPM)), 1, sAvail.length);
  const qEach = secGPM / nSec;
  const dpSetFt = A('dpSet') / FT_TO_BAR, Qdes = 3 * DESIGN.schwp.flowGPM;
  const Hreq = dpSetFt + (DESIGN.schwp.headFt - dpSetFt) * (secGPM / Qdes) ** 2;
  const Hs = 1.2 * DESIGN.schwp.headFt, c = (Hs - DESIGN.schwp.headFt) / DESIGN.schwp.flowGPM ** 2;
  const spd = clamp(Math.sqrt((Hreq + c * qEach * qEach) / Hs), 0.35, 1);
  const effS = A('pumpEff') * (1 - 0.3 * (1 - spd) ** 2);
  const secKWeach = pumpElec(qEach, Hreq, effS) / 0.975;

  // condenser / towers / chillers (iterate for heat-rejection coupling)
  const chillers = DESIGN.chiller.tags.map((id, i) => ({ id, i, run: running.includes(i) }));
  const nRunCh = Math.max(running.length, 1), trEach = servedTR / nRunCh, plr = trEach / DESIGN.chiller.capacityTR;
  const cwKgs = gpmToKgs(DESIGN.cwp.flowGPM);
  let kwtr = A('chillerKWTR'), cws = 29.4, approach = 2.9, fanSpd = 1, rangeC = 5.5, qrej = 0;
  for (let k = 0; k < 3; k++) {
    qrej = trEach * KW_PER_TR + trEach * kwtr;
    rangeC = qrej / (cwKgs * 4.186);
    const r = qrej / 9173;
    const aFull = 2.9 * Math.pow(Math.max(r, 0.1), 0.75) * (1 + 0.035 * (26.5 - wb));
    const target = clamp(wb + 3.2, 18.5, DESIGN.chiller.cwInC);
    fanSpd = clamp(Math.pow(aFull / Math.max(target - wb, 0.4), 1 / 0.6), 0.25, 1);
    approach = aFull * Math.pow(fanSpd, -0.6);
    cws = Math.max(wb + approach, 18.5); approach = cws - wb;
    const plf = 1.25 - 0.55 * plr + 0.30 * plr * plr;
    kwtr = A('chillerKWTR') * plf * Math.max(0.84, 1 + 0.022 * (cws - DESIGN.chiller.cwInC)) * (1 + 0.018 * (lwtSet - lwt));
  }
  const cwr = cws + rangeC;
  const chillerOut = chillers.map(c => {
    const id = c.id;
    const w = warnOf(id);
    if (!c.run) return { id, status: stateOf(id) || (chUsable(c.i) ? 'standby' : 'blocked'), note: stateOf(id) ? evOf(id)[0].text : (!chUsable(c.i) ? 'Dedicated pump unavailable' : 'Standby – lead/lag sequence'), run: false, TR: 0, plr: 0, kW: 0, kWTR: 0, cop: 0, chwEWT: chwr - 0.5, chwLWT: chwr - 0.3, cwEWT: Math.max(wb + 2, 18), cwLWT: Math.max(wb + 2, 18), evapSat: null, condSat: null, evapP: 0, condP: 0, amps: 0, flowCHW: 0, flowCW: 0, warn: w ? w.text : null };
    const n = 1 + 0.004 * nz(id + 'n', t, 20);
    const TR = trEach * n, kW = TR * kwtr * (1 + 0.006 * nz(id + 'k', t, 30)) * (id === 'CH-2' ? 1.02 : 1);
    const evSat = lwt - 1.4 - 0.4 * plr, cdSat = cwr + 1.1 + 0.5 * plr + (id === 'CH-2' ? 0.6 : 0);
    return { id, status: w ? 'warn' : 'run', note: w ? w.text : 'Running', run: true, TR, plr: TR / DESIGN.chiller.capacityTR, kW, kWTR: kW / TR, cop: TR * KW_PER_TR / kW,
      chwEWT: priReturn + 0.05 * nz(id + 'e', t, 10), chwLWT: lwt + 0.05 * nz(id + 'l', t, 10), cwEWT: cws + 0.08 * nz(id + 'ce', t, 10), cwLWT: cwr + 0.08 * nz(id + 'cl', t, 10),
      evapSat: evSat, condSat: cdSat, evapP: psat(evSat), condP: psat(cdSat), amps: kW / (1.732 * 6.6 * 0.9), flowCHW: DESIGN.chwp.flowGPM, flowCW: DESIGN.cwp.flowGPM, warn: w ? w.text : null };
  });

  // towers – one per running chiller
  const tAvail = DESIGN.tower.tags.map((id, i) => ({ id, i })).filter(x => !down(x.id));
  const tRun = [...tAvail].sort((a, b) => ((a.i + week) % 4) - ((b.i + week) % 4)).slice(0, running.length).map(x => x.i);
  const fanKWfull = A('ctFanFullKW');
  const towers = DESIGN.tower.tags.map((id, i) => {
    const run = tRun.includes(i), w = warnOf(id), st = stateOf(id);
    const lvl = 70 + 6 * nz(id + 'lv', t, 18);
    if (!run) return { id, run: false, status: st || 'standby', note: st ? evOf(id)[0].text : 'Standby', fan: [0, 0], fanKW: 0, cwIn: null, cwOut: null, approach: null, range: 0, flowGPM: 0, evap: 0, basin: lvl, vib: [0.4, 0.4], warn: w ? w.text : null };
    const f1 = fanSpd * (1 + 0.01 * nz(id + 'f1', t, 8)), f2 = fanSpd * (1 + 0.01 * nz(id + 'f2', t, 8));
    const vib = [1.6 + 0.3 * nz(id + 'v1', t, 30), (id === 'CT-3' && w ? 6.1 : 1.7) + 0.3 * nz(id + 'v2', t, 30)];
    return { id, run: true, status: w ? 'warn' : 'run', note: w ? w.text : 'Running', fan: [clamp(f1, 0, 1), clamp(f2, 0, 1)], fanKW: fanKWfull * (f1 ** 3 + f2 ** 3), cwIn: cwr, cwOut: cws + 0.05 * nz(id + 'o', t, 12),
      approach: approach + 0.05 * nz(id + 'o', t, 12), range: rangeC, flowGPM: DESIGN.tower.flowGPM, evap: qrej / 2430 * 0.95 * 3.6, basin: lvl, vib, warn: w ? w.text : null };
  });

  // pumps
  const chwpKW = pumpElec(DESIGN.chwp.flowGPM, DESIGN.chwp.headFt, A('pumpEff'));
  const cwpKW = pumpElec(DESIGN.cwp.flowGPM, DESIGN.cwp.headFt, A('pumpEff') + 0.02);
  const pump = (id, run, extra) => { const st = stateOf(id), w = warnOf(id); return { id, run, status: st || (run ? (w ? 'warn' : 'run') : 'standby'), note: st ? evOf(id)[0].text : w ? w.text : run ? 'Running' : 'Standby', warn: w ? w.text : null, ...extra }; };
  const chwp = DESIGN.chwp.tags.map((id, i) => { const run = running.includes(i); return pump(id, run, { role: 'Duty (dedicated to ' + DESIGN.chiller.tags[i] + ')', flowGPM: run ? DESIGN.chwp.flowGPM * (1 + 0.004 * nz(id, t, 9)) : 0, headFt: run ? DESIGN.chwp.headFt : 0, speed: run ? 1 : 0, kW: run ? chwpKW * (1 + 0.006 * nz(id + 'k', t, 9)) : 0, vfd: false }); });
  const cwp = DESIGN.cwp.tags.map((id, i) => { const run = running.includes(i); return pump(id, run, { role: 'Duty (dedicated to ' + DESIGN.chiller.tags[i] + ')', flowGPM: run ? DESIGN.cwp.flowGPM * (1 + 0.004 * nz(id, t, 9)) : 0, headFt: run ? DESIGN.cwp.headFt : 0, speed: run ? 1 : 0, kW: run ? cwpKW * (1 + 0.006 * nz(id + 'k', t, 9)) : 0, vfd: false }); });
  const secRunIds = sOrder.slice(0, nSec).map(p => p.id);
  const schwp = DESIGN.schwp.tags.map(id => { const run = secRunIds.includes(id); return pump(id, run, { role: run ? 'Duty' : (down(id) ? '—' : 'Standby'), flowGPM: run ? qEach : 0, headFt: run ? Hreq : 0, speed: run ? spd + 0.004 * nz(id, t, 7) : 0, kW: run ? secKWeach : 0, vfd: true }); });

  // water side
  const evapM3h = towers.reduce((a, x) => a + x.evap, 0);
  const circM3h = towers.filter(x => x.run).length * DESIGN.tower.flowGPM * GPM_TO_M3H;
  const coc = A('coc') * (1 + 0.03 * nz('coc', t, 240));
  const blowdown = evapM3h / (coc - 1), drift = circM3h * 0.00005, makeup = evapM3h + blowdown + drift;
  const mkCap = 0.9 * DESIGN.mkwp.flowGPM * GPM_TO_M3H;
  const duty = clamp(makeup / mkCap, 0, 1);
  const mkLead = (week % 2 === 0 && !down('MKWP-01')) || down('MKWP-02') ? 0 : 1;
  const period = 20 * 60e3, phase = (t % period) / period, mkOn = phase < duty;
  const basinBase = mkOn ? 62 + 16 * (phase / Math.max(duty, 0.01)) : 78 - 16 * ((phase - duty) / Math.max(1 - duty, 0.01));
  towers.forEach((x, i) => x.basin = clamp(basinBase + 2.2 * nz(x.id + 'lv', t, 30) + (i - 1.5) * 0.8, 0, 100));
  const mkwp = DESIGN.mkwp.tags.map((id, i) => { const run = i === mkLead && mkOn && makeup > 0.5; const sp = clamp(duty * 1.4, 0.45, 1); return pump(id, run, { role: i === mkLead ? 'Duty' : 'Standby', flowGPM: run ? mkCap / GPM_TO_M3H : 0, headFt: run ? DESIGN.mkwp.headFt * sp * sp : 0, speed: run ? sp : 0, kW: run ? pumpElec(mkCap / GPM_TO_M3H, DESIGN.mkwp.headFt, 0.72) * sp : 0, vfd: true }); });
  const quality = {
    cwCond: A('makeupCond') * coc * (1 + 0.02 * nz('cond', t, 60)), cwPH: 8.25 + 0.08 * nz('ph', t, 90), cwORP: 420 + 25 * nz('orp', t, 60),
    inhibitor: 7.8 + 0.6 * nz('inh', t, 300), turbidity: 2.6 + 0.6 * nz('turb', t, 120), bacteria: 1e3 * (2 + nz('bac', t, 900)),
    chwPH: 9.35 + 0.05 * nz('cph', t, 300), chwCond: 1250 + 40 * nz('ccond', t, 600), nitrite: 720 + 30 * nz('nit', t, 900)
  };
  const tankP = 2.0 + 0.04 * nz('tank', t, 60) + (chws - 4) * 0.01;

  // AHUs & exhaust fans
  const ahuSched = a => {
    if (a.area === 'Mosque') {
      const prayers = [5.5, 11.8, 14.8, 17.0, 18.4], fri = dow === 5;
      let occ = 0.3; for (const p of prayers) occ = Math.max(occ, Math.exp(-(((h - p - 0.25) / 0.45) ** 2)));
      if (fri) occ = Math.max(occ, h > 11 && h < 13.5 ? 1 : 0); return clamp(0.32 + 0.66 * occ, 0.3, 1);
    }
    if (a.area === 'Electrical rooms') return 0.82 + 0.06 * s;
    return 0.68 + 0.2 * s + 0.05 * diurnal;
  };
  const ahus = DESIGN.ahu.map(a => {
    const st = stateOf(a.id), w = warnOf(a.id);
    if (st) return { ...a, run: false, status: st, note: evOf(a.id)[0].text, speed: 0, airflow: 0, sp: 0, kW: 0, sat: null, valve: 0, coolTR: 0, filterDP: 0 };
    const sp = clamp(ahuSched(a) + 0.02 * nz(a.id, t, 15), 0.3, 1);
    const tsp = A('ahuTSP'), kW = a.cfm * tsp / (6356 * 0.65) * 0.746 / 0.93 * sp ** 3 * (w ? 1.06 : 1);
    return { ...a, run: true, status: w ? 'warn' : 'run', note: w ? w.text : 'Running', speed: sp, airflow: a.cfm * sp, sp: tsp * sp * sp * 249.1, kW, sat: 13 + 0.3 * nz(a.id + 's', t, 20) + (1 - sp) * 1.5, valve: clamp(sp * (0.55 + 0.45 * s) * 100, 8, 100), coolTR: a.tr * sp * (0.55 + 0.45 * s), filterDP: (w ? 265 : 140 + 30 * nz(a.id + 'f', t, 600)) };
  });
  let efIdx = 0;
  const efs = DESIGN.exhaustFans.flatMap(g => Array.from({ length: g.qty }, () => { efIdx++; const id = 'EF-' + String(efIdx).padStart(2, '0'); const run = !(efIdx === 6 && h > 1 && h < 6); const kW = run ? g.cfm * 1.0 / (6356 * 0.5) * 0.746 / 0.9 : 0; return { id, cfm: g.cfm, run, status: run ? 'run' : 'standby', note: run ? 'Running' : 'Off – time schedule', airflow: run ? g.cfm * (0.97 + 0.02 * nz(id, t, 30)) : 0, kW }; }));

  // ETS aggregate (heat-exchanger pumps) – simulated aggregate, distribution topology not in files
  const hexRun = clamp(Math.round(30 * servedTR / INSTALLED_TR * 1.15), 6, 30);
  const hexKW = hexRun * 45 * 0.72;

  // power
  const P = {
    chillers: chillerOut.reduce((a, x) => a + x.kW, 0),
    chwp: chwp.reduce((a, x) => a + x.kW, 0), schwp: schwp.reduce((a, x) => a + x.kW, 0), cwp: cwp.reduce((a, x) => a + x.kW, 0),
    ctFans: towers.reduce((a, x) => a + x.fanKW, 0), mkwp: mkwp.reduce((a, x) => a + x.kW, 0),
    ahu: ahus.reduce((a, x) => a + x.kW, 0), ef: efs.reduce((a, x) => a + x.kW, 0), auxBase: 38 + 4 * nz('aux', t, 60)
  };
  P.pumps = P.chwp + P.schwp + P.cwp;
  P.plant = P.chillers + P.pumps + P.ctFans;
  P.aux = P.mkwp + P.ahu + P.ef + P.auxBase;
  P.total = P.plant + P.aux;
  const kWTRplant = P.plant / Math.max(servedTR, 1);

  // electrical
  const mvKVA = P.chillers / 0.9, lvKVA = (P.total - P.chillers) / 0.88;
  const elec = { mvKVA, lvKVA, tr66Load: mvKVA / (DESIGN.electrical.tr66.qty * DESIGN.electrical.tr66.kva), tr04Load: lvKVA / (DESIGN.electrical.tr04.qty * DESIGN.electrical.tr04.kva), pf: 0.9 + 0.02 * nz('pf', t, 120) };

  // equipment counts
  const all = [...chillerOut, ...towers, ...chwp, ...schwp, ...cwp, ...mkwp, ...ahus];
  const installed = all.length, runningCount = all.filter(x => x.run).length, unavailable = all.filter(x => x.status === 'fault' || x.status === 'maint').length;
  const availability = 100 * (installed - unavailable) / installed;

  const state = {
    t, scenario, season: s, ambient: { db, wb, rh },
    demand, load: servedTR, unmet, capacity: { installed: INSTALLED_TR, available: availCapTR, running: running.length * DESIGN.chiller.capacityTR },
    util: 100 * servedTR / INSTALLED_TR, utilAvail: 100 * servedTR / Math.max(availCapTR, 1),
    chillers: chillerOut, towers, chwp, schwp, cwp, mkwp, ahus, efs,
    hyd: { priGPM, secGPM, decoupler, chws, chwr, dT: chwr - chws, priReturn, dpBar: Hreq * FT_TO_BAR, dpSet: A('dpSet'), headFt: Hreq, secSpeed: spd, nSec, cws, cwr, rangeC, approach, fanSpd, wb, cwTarget: clamp(wb + 3.2, 18.5, DESIGN.chiller.cwInC), bypass: wb + approach <= 18.55 && fanSpd <= 0.26 },
    water: { evap: evapM3h, blowdown, drift, makeup, coc, circ: circM3h, quality, tankP, mkDuty: duty, mkOn },
    ets: { hexRun, hexKW, rooms: DESIGN.etsRooms },
    power: P, kWTR: kWTRplant, cop: KW_PER_TR / kWTRplant, chillerKWTR: P.chillers / Math.max(servedTR, 1),
    elec, counts: { installed, running: runningCount, unavailable }, availability, events: ev
  };
  state.alarms = deriveAlarms(state);
  return state;
}

// ---------- alarms derived from state ----------
const SEV = { fault: 'critical', maint: 'info', warn: 'warning' };
function deriveAlarms(S) {
  const a = [];
  for (const e of S.events) a.push({ key: e.id + '|' + e.text, sev: SEV[e.type], id: e.id, text: e.text, since: e.from, kind: e.type === 'maint' ? 'Maintenance' : e.type === 'fault' ? 'Equipment fault' : 'Equipment warning' });
  const add = (key, sev, id, text, kind = 'Process') => a.push({ key, sev, id, text, since: null, kind });
  if (S.hyd.dT < 5.5) add('lowdt', 'warning', 'CHW LOOP', `Low chilled-water ΔT ${S.hyd.dT.toFixed(1)} °C (< 5.5 °C)`);
  if (S.hyd.decoupler < -200) add('decoup', 'serious', 'DECOUPLER', `Decoupler reverse flow ${Math.round(-S.hyd.decoupler)} GPM – supply temperature rising`);
  if (S.hyd.chws > 5.2) add('chws', 'serious', 'CHW LOOP', `Chilled-water supply ${S.hyd.chws.toFixed(1)} °C above 5.2 °C limit`);
  for (const c of S.chillers) if (c.run && c.plr > 0.98) add('plr' + c.id, 'warning', c.id, `Chiller load ${Math.round(c.plr * 100)} % – next chiller start pending`);
  for (const x of S.towers) if (x.run && x.cwOut > S.hyd.cwTarget + 0.9) add('appr' + x.id, 'warning', x.id, `Tower approach ${x.approach.toFixed(1)} °C high`);
  for (const x of S.towers) if (x.basin < 58) add('basin' + x.id, 'warning', x.id, `Basin level low ${Math.round(x.basin)} %`);
  if (S.water.quality.cwCond > 2600) add('cond', 'warning', 'WATER TREATMENT', `Condenser-water conductivity ${Math.round(S.water.quality.cwCond)} µS/cm high – blow-down`);
  if (S.unmet > 0) add('cap', 'critical', 'PLANT', `Demand exceeds available capacity by ${Math.round(S.unmet)} TR`);
  if (S.capacity.available - S.load < 2250 && S.unmet <= 0) add('margin', 'serious', 'PLANT', 'Less than one chiller of spare capacity (N+1 lost)');
  const spare = S.schwp.filter(p => p.status === 'standby').length;
  if (spare === 0) add('sparesec', 'info', 'SCHWP', 'No standby secondary pump available');
  const order = { critical: 0, serious: 1, warning: 2, info: 3 };
  return a.sort((x, y) => order[x.sev] - order[y.sev]);
}

// ---------- history ----------
export function series(t0, t1, stepMs, scenario) { const out = []; for (let t = t0; t <= t1; t += stepMs) out.push(evaluate(t, scenario)); return out; }
export { H, DAY, clamp };
