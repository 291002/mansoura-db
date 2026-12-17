// Integration layer — prepares the dashboard for Schneider Electric EcoStruxure / AVEVA (System Platform, PI, Edge),
// SCADA, BMS (LCP-01..08 DDCs, BACnet/IP), OPC UA and Modbus TCP.
// The dashboard consumes a flat JSON object {"<tag>": value, ...} delivered by REST polling or WebSocket from a
// gateway (e.g. AVEVA Edge / EcoStruxure Building Operation / Node-RED / Kepware). Field addresses are left "TBD":
// they are not in the project files and must come from the BMS/SCADA points schedule at commissioning.
import { DESIGN, KW_PER_TR } from './data.js';

const P = 'MNS.DCP.';
const tagId = id => id.replace(/-/g, '');
const points = [];
function add(equip, idx, coll, key, point, desc, unit, proto, system) {
  points.push({ tag: P + tagId(equip) + '.' + point, equip, path: [coll, idx, key], desc, unit, proto, system, address: 'TBD' });
}
DESIGN.chiller.tags.forEach((id, i) => {
  const b = ['BACnet/IP', 'Chiller controller (BACnet interface, BOQ Item 1) via LCP-01'];
  add(id, i, 'chillers', 'run', 'RUN', 'Run status', 'bool', ...b);
  add(id, i, 'chillers', 'TR', 'CAP_TR', 'Cooling output', 'TR', ...b);
  add(id, i, 'chillers', 'chwEWT', 'CHW_EWT', 'Evaporator entering water temperature', '°C', ...b);
  add(id, i, 'chillers', 'chwLWT', 'CHW_LWT', 'Evaporator leaving water temperature', '°C', ...b);
  add(id, i, 'chillers', 'cwEWT', 'CW_EWT', 'Condenser entering water temperature', '°C', ...b);
  add(id, i, 'chillers', 'cwLWT', 'CW_LWT', 'Condenser leaving water temperature', '°C', ...b);
  add(id, i, 'chillers', 'evapP', 'EVAP_P', 'Evaporator refrigerant pressure', 'kPa', ...b);
  add(id, i, 'chillers', 'condP', 'COND_P', 'Condenser refrigerant pressure', 'kPa', ...b);
  add(id, i, 'chillers', 'kW', 'KW', 'Input power (6.6 kV soft starter)', 'kW', 'Modbus TCP', '6.6 kV soft starter SS-0' + (i + 1) + ' (Modbus interface, BOQ Item 1) via LCP-05');
  add(id, i, 'chillers', 'amps', 'AMPS', 'Motor current', 'A', 'Modbus TCP', '6.6 kV soft starter SS-0' + (i + 1) + ' via LCP-05');
});
DESIGN.tower.tags.forEach((id, i) => {
  const b = ['BACnet/IP', 'Tower fan VFDs (BACnet, BOQ Item 148) via LCP-0' + (i < 2 ? 6 : 7)];
  add(id, i, 'towers', 'run', 'RUN', 'Run status', 'bool', ...b);
  add(id, i, 'towers', 'fan.0', 'FAN1_SPD', 'Fan 1 speed', '%', ...b);
  add(id, i, 'towers', 'fan.1', 'FAN2_SPD', 'Fan 2 speed', '%', ...b);
  add(id, i, 'towers', 'fanKW', 'FAN_KW', 'Fan input power', 'kW', ...b);
  add(id, i, 'towers', 'cwIn', 'CW_IN_T', 'Condenser water inlet temperature', '°C', 'BACnet/IP', 'DDC LCP-0' + (i < 2 ? 6 : 7));
  add(id, i, 'towers', 'cwOut', 'CW_OUT_T', 'Condenser water outlet temperature', '°C', 'BACnet/IP', 'DDC LCP-0' + (i < 2 ? 6 : 7));
  add(id, i, 'towers', 'basin', 'BASIN_LVL', 'Basin level', '%', 'BACnet/IP', 'DDC LCP-0' + (i < 2 ? 6 : 7));
});
for (const [coll, d, sys] of [['chwp', DESIGN.chwp, 'MCC-01/02 via LCP-01'], ['schwp', DESIGN.schwp, 'VFD (BACnet, BOQ Item 146) via LCP-01'], ['cwp', DESIGN.cwp, 'Soft starter (BOQ Item 147) / MCC-01/02 via LCP-01'], ['mkwp', DESIGN.mkwp, 'VFD (BACnet, BOQ Item 149) / MCC-07 via LCP-01']])
  d.tags.forEach((id, i) => {
    add(id, i, coll, 'run', 'RUN', 'Run status', 'bool', 'BACnet/IP', sys);
    add(id, i, coll, 'flowGPM', 'FLOW', 'Flow', 'GPM', 'BACnet/IP', sys);
    if (coll === 'schwp' || coll === 'mkwp') add(id, i, coll, 'speed', 'SPEED', 'Drive speed', '%', 'BACnet/IP', sys);
    add(id, i, coll, 'kW', 'KW', 'Input power', 'kW', coll === 'schwp' || coll === 'mkwp' ? 'BACnet/IP' : 'Modbus TCP', sys);
  });
DESIGN.ahu.forEach((a, i) => {
  add(a.id, i, 'ahus', 'run', 'RUN', 'Supply fan status', 'bool', 'BACnet/IP', 'DDC ' + a.lcp);
  add(a.id, i, 'ahus', 'speed', 'SPEED', 'Supply fan speed', '%', 'BACnet/IP', 'DDC ' + a.lcp);
  add(a.id, i, 'ahus', 'airflow', 'AIRFLOW', 'Supply airflow', 'CFM', 'BACnet/IP', 'DDC ' + a.lcp);
  add(a.id, i, 'ahus', 'sat', 'SAT', 'Supply air temperature', '°C', 'BACnet/IP', 'DDC ' + a.lcp);
});
for (const [k, pt, desc, unit] of [['chws', 'CHWS_T', 'Plant CHW supply temperature', '°C'], ['chwr', 'CHWR_T', 'Plant CHW return temperature', '°C'], ['secGPM', 'SEC_FLOW', 'Secondary CHW flow (flow meter)', 'GPM'], ['dpBar', 'DP', 'Secondary header differential pressure', 'bar']])
  points.push({ tag: P + 'PLANT.' + pt, equip: 'PLANT', path: ['hyd', null, k], desc, unit, proto: 'BACnet/IP', system: 'DDC LCP-01', address: 'TBD' });
points.push({ tag: P + 'PLANT.OA_WB', equip: 'PLANT', path: ['ambient', null, 'wb'], desc: 'Outdoor wet-bulb temperature', unit: '°C', proto: 'BACnet/IP', system: 'Weather station via LCP-06', address: 'TBD' });
points.push({ tag: P + 'PLANT.MAKEUP_FLOW', equip: 'PLANT', path: ['water', null, 'makeup'], desc: 'Cooling-tower make-up flow', unit: 'm³/h', proto: 'BACnet/IP', system: 'Water meter via LCP-06/07', address: 'TBD' });
points.push({ tag: P + 'ELEC.MV_KVA', equip: 'ELEC', path: ['elec', null, 'mvKVA'], desc: '6.6 kV bus apparent power (TR-01..03)', unit: 'kVA', proto: 'Modbus TCP', system: 'MVSG-02 power meters via LCP-05', address: 'TBD' });
export const POINTS = points;

function getPath(S, [c, i, k]) { let o = i == null ? S[c] : S[c][i]; for (const p of k.split('.')) o = o?.[p]; return o; }
function setPath(S, [c, i, k], v) { let o = i == null ? S[c] : S[c][i]; const ks = k.split('.'); for (const p of ks.slice(0, -1)) o = o[p]; o[ks.at(-1)] = v; }

export function pointValue(S, p) { const v = getPath(S, p.path); return typeof v === 'boolean' ? (v ? 1 : 0) : v; }

// Apply live values onto the simulated state, then recompute dependent KPIs so everything stays interconnected.
export function applyLive(S, live) {
  if (!live || !Object.keys(live).length) return S;
  let n = 0; S.liveTags = new Set();
  for (const p of points) if (p.tag in live) { let v = live[p.tag]; if (p.unit === 'bool') v = !!v; if (p.unit === '%' && v > 1.5) v /= 100; setPath(S, p.path, v); S.liveTags.add(p.tag); n++; }
  if (!n) return S;
  const P = S.power, sum = (a, k) => a.reduce((x, e) => x + (e[k] || 0), 0);
  P.chillers = sum(S.chillers, 'kW'); P.chwp = sum(S.chwp, 'kW'); P.schwp = sum(S.schwp, 'kW'); P.cwp = sum(S.cwp, 'kW'); P.ctFans = sum(S.towers, 'fanKW'); P.mkwp = sum(S.mkwp, 'kW');
  P.pumps = P.chwp + P.schwp + P.cwp; P.plant = P.chillers + P.pumps + P.ctFans; P.aux = P.mkwp + P.ahu + P.ef + P.auxBase; P.total = P.plant + P.aux;
  const tr = sum(S.chillers.filter(c => c.run), 'TR'); if (tr > 0) S.load = tr;
  S.chillers.forEach(c => { if (c.run && c.TR > 0) { c.kWTR = c.kW / c.TR; c.cop = c.TR * KW_PER_TR / c.kW; c.plr = c.TR / DESIGN.chiller.capacityTR; } });
  S.kWTR = P.plant / Math.max(S.load, 1); S.cop = KW_PER_TR / S.kWTR; S.util = 100 * S.load / S.capacity.installed; S.hyd.dT = S.hyd.chwr - S.hyd.chws;
  S.liveCount = n; return S;
}

// Live data source (REST polling or WebSocket). Keeps last values; caller merges them each tick.
export class LiveSource {
  constructor(cfg, onStatus) { this.cfg = cfg; this.values = {}; this.onStatus = onStatus; this.status = 'idle'; }
  start() {
    const { transport, url, interval = 5 } = this.cfg; if (!url) return this.set('No endpoint configured');
    if (transport === 'ws') {
      try { this.ws = new WebSocket(url); this.ws.onopen = () => this.set('connected'); this.ws.onmessage = e => { try { Object.assign(this.values, JSON.parse(e.data)); this.last = Date.now(); } catch { } }; this.ws.onerror = () => this.set('error'); this.ws.onclose = () => this.set('closed'); } catch (e) { this.set('error: ' + e.message); }
    } else {
      const poll = async () => { try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); Object.assign(this.values, await r.json()); this.last = Date.now(); this.set('connected'); } catch (e) { this.set('error: ' + e.message); } };
      poll(); this.timer = setInterval(poll, Math.max(1, interval) * 1000);
    }
  }
  set(s) { this.status = s; this.onStatus?.(s); }
  stop() { clearInterval(this.timer); this.ws?.close(); this.values = {}; }
  stale() { return !this.last || Date.now() - this.last > 60e3; }
}

export function pointsCSV(S) {
  const rows = [['Tag', 'Equipment', 'Description', 'Unit', 'Protocol', 'Source system', 'Field address', 'Current value (sim)']];
  for (const p of points) { const v = pointValue(S, p); rows.push([p.tag, p.equip, p.desc, p.unit, p.proto, p.system, p.address, v == null ? '' : (+v).toFixed(3)]); }
  return rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
