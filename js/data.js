// Project data register — every design value below is taken from the project files.
// BOQ = "كراسه اعمال محطة التكييف المنصوره 9-2-12-2026.PDF" (El Afifi House of Expertise, REV.07 29-11-2026).
// Item numbers refer to the BOQ "م" column. Values marked ASSUMED are not in the files and are
// editable engineering assumptions used only by the simulator (see ASSUMPTIONS).

export const PROJECT = {
  name: 'DISTRICT COOLING PLANT',
  subtitle: 'Central Cooling Plant · Project A70',
  owner: 'Ministry of Interior',
  consultant: 'El Afifi House of Expertise (بيت الخبرة – العفيفي للاستشارات الهندسية)',
  location: 'New Administrative Capital, Egypt',
  duration: '18 months',
  boqRev: 'REV.07 · 29-11-2026',
  sources: [
    'Central air-conditioning plant works specification, Project A70 (38 pp, scanned)',
    'mansoura-digital-twin.html / mansoura-plant.glb (concept 3D model)',
    'equipment-register.json',
    'dashboard-labeled-kpis.png (dashboard design reference)',
    'CT 1-2-3-4.dwg, DCP_Guardian_28_09_2026.dwg, EVAPCO 7.43 X 11.03 m.dwg (not readable without CAD; footprint from filename only)'
  ]
};

const F = f => +((f - 32) * 5 / 9).toFixed(1);
export const GPM_TO_M3H = 0.227125;
export const FT_TO_BAR = 0.0298907;
export const KW_PER_TR = 3.51685;

export const DESIGN = {
  chiller: {
    qty: 4, tags: ['CH-1', 'CH-2', 'CH-3', 'CH-4'], capacityTR: 2250, boq: 'Item 1',
    type: 'Water-cooled centrifugal, electric-driven', refrigerant: 'R134a',
    supply: '6600 V / 3 ph / 50 Hz', starter: '6.6 kV solid-state soft starter (Modbus interface)',
    comms: 'BACnet interface', controls: 'Remote start/stop kit, lead-lag & sequence controller',
    chwInF: 53.6, chwOutF: 39.2, chwInC: F(53.6), chwOutC: F(39.2),
    cwInF: 85, cwOutF: 95, cwInC: F(85), cwOutC: F(95),
    brands: 'York – Trane – Carrier or approved equal'
  },
  tower: {
    qty: 4, tags: ['CT-1', 'CT-2', 'CT-3', 'CT-4'], flowGPM: 6750, boq: 'Item 2',
    wetBulbC: 26.5, inF: 95, outF: 85, inC: F(95), outC: F(85),
    supply: '380 V / 3 ph / 50 Hz', fans: 'Axial, aluminium alloy blades, direct driven with gearbox',
    motor: 'Class F, VFD operated', fanVFDs: 8, fanKW: 55, fansPerTower: 2, vfdBoq: 'Item 148',
    casing: 'Zinc/Mg structure & side casing', basin: 'FRP/PVC', footprint: '7.43 × 11.03 m (DWG filename)',
    brands: 'Baltimore – Evapco – Marley – GIA – Hon Ming or approved equal'
  },
  chwp: { qty: 4, tags: ['CHWP-01', 'CHWP-02', 'CHWP-03', 'CHWP-04'], flowGPM: 3800, headFt: 90, boq: 'Item 3',
    desc: 'Primary chilled-water pump, vertical split case', drive: 'Constant speed (MCC-01/02)', motorKW: null },
  schwp: { qty: 4, tags: ['SCHWP-01', 'SCHWP-02', 'SCHWP-03', 'SCHWP-04'], flowGPM: 5300, headFt: 185, boq: 'Item 4',
    desc: 'Secondary chilled-water pump, vertical split case', drive: 'VFD 250 kW, IP54, BACnet (Item 146)', motorKW: 250,
    note: 'Tag text reads "SCHWP-01 to 05" but the quantity column and VFD item 146 give 4 pumps.' },
  cwp: { qty: 4, tags: ['CWP-01', 'CWP-02', 'CWP-03', 'CWP-04'], flowGPM: 6750, headFt: 110, boq: 'Item 5',
    desc: 'Condenser-water pump, vertical split case', drive: 'Soft starter 200 kW (Item 147)', motorKW: 200 },
  mkwp: { qty: 2, tags: ['MKWP-01', 'MKWP-02'], flowGPM: 600, headFt: 135, boq: 'Item 6',
    desc: 'Cooling-tower make-up water pump', drive: 'VFD 37 kW (Item 149)', motorKW: 37 },
  hexPumps: [
    { qty: 27, flowGPM: 1350, headFt: 135, motorKW: 45, boq: 'Items 7, 150', desc: 'H.EX pump, horizontal split case (ETS)' },
    { qty: 3, flowGPM: 1700, headFt: 135, motorKW: 75, boq: 'Items 8, 151', desc: 'H.EX pump, horizontal split case (ETS)' }
  ],
  hex: [
    { qty: 18, tr: 800, gpm: 1350, boq: 'Item 9' },
    { qty: 2, tr: 1000, gpm: 1700, boq: 'Item 10' }
  ],
  hexSpec: 'Plate type, AHRI certified, ≥490 plates, 0.4 mm AISI 316L, 13 bar design / 18 bar test. Primary 40/54 °F, secondary 42/56 °F',
  etsRooms: 9, // LCP-08 quantity (Item 134)
  expansion: [
    { qty: 2, vol: 3, type: 'Automatic (pump + control panel, BACnet to SCADA)', boq: 'Item 11' },
    { qty: 9, vol: 2, type: 'Static', boq: 'Item 12' },
    { qty: 1, vol: 1, type: 'Static', boq: 'Item 13' }
  ],
  airSeparators: { plant: { qty: 2, size: '22"', gpm: 11000, boq: 'Item 14' }, ets: { qty: 10, boq: 'Item 15' } },
  ahu: [
    { id: 'AHU-01', tr: 90, cfm: 26000, area: 'DCP plant', boq: 'Item 79', lcp: 'LCP-02', mcc: 'MCC-05' },
    { id: 'AHU-02', tr: 90, cfm: 26000, area: 'DCP plant', boq: 'Item 79', lcp: 'LCP-03', mcc: 'MCC-05' },
    { id: 'AHU-03', tr: 75, cfm: 25000, area: 'Mosque', boq: 'Item 80', lcp: 'LCP-04', mcc: 'MCC-06' },
    { id: 'AHU-04', tr: 75, cfm: 25000, area: 'Mosque', boq: 'Item 80', lcp: 'LCP-04', mcc: 'MCC-06' },
    { id: 'AHU-05', tr: 20, cfm: 9000, area: 'Electrical rooms', boq: 'Item 81', lcp: 'LCP-04', mcc: 'MCC-06' }
  ],
  exhaustFans: [
    { cfm: 1620, qty: 7, boq: 'Item 84' }, { cfm: 2000, qty: 4, boq: 'Item 85' }, { cfm: 2500, qty: 2, boq: 'Item 86' },
    { cfm: 4000, qty: 2, boq: 'Item 87' }, { cfm: 6000, qty: 2, boq: 'Item 88' }
  ],
  waterTreatment: [
    { system: 'Condenser water & cooling towers', qty: 1, boq: 'Items 120, 122' },
    { system: 'Chilled water network', qty: 1, boq: 'Items 119, 123' },
    { system: 'Secondary networks (HEX rooms)', qty: 10, boq: 'Items 121, 124' }
  ],
  electrical: {
    tr66: { qty: 3, kva: 4000, ratio: '22 / 6.6 kV', type: 'Dry, AN/AF', boq: 'Item 154' },
    tr04: { qty: 2, kva: 2500, ratio: '22 / 0.4 kV', type: 'Dry', boq: 'Item 155' },
    mvsg: ['MVSG-01 22 kV (2 incomers, 6 outgoing, riser, bus coupler) – Item 159', 'MVSG-02 6.6 kV (3 incomers, 4 outgoing, 2 risers, 2 couplers) – Item 160'],
    mdb: ['MDB-01', 'MDB-02'], busduct: 'Al busduct 5000 A (MDB-01/02), 1600 A (MCC-01..04)'
  },
  bms: {
    lcps: [
      'LCP-01 – Chillers + pumps + sewage pumps', 'LCP-02 (×2) – AHU-01 + electrical MDB', 'LCP-03 – AHU-02',
      'LCP-04 – AHU-03/04/05 (Mosque)', 'LCP-05 – MVSG-01/02 + TR-01..05 + 6.6 kV soft starters 1–4',
      'LCP-06 – CLTWR-01/02', 'LCP-07 – CLTWR-03/04', 'LCP-08 (×9) – ETS rooms'
    ],
    protocols: 'Ethernet, Ethernet/IP, BACnet/IP, Modbus/IP', ddc: 'Standalone on comms loss, 20-min UPS, ≥20% spare I/O',
    brands: 'Honeywell, Siemens or approved equal', boq: 'Items 126–134'
  },
  valves: { antiSurge: 'Modulating butterfly 18" 0–10 VDC (anti-surge bypass) – Item 66', ctIsolation: '32 × on/off motorised butterfly 12" (cooling towers) – Item 65', flowSwitches: '4 × chiller CHW outlet flow switch – Item 115' }
};

export const INSTALLED_TR = DESIGN.chiller.qty * DESIGN.chiller.capacityTR; // 9,000 TR (calculated)

// Engineering assumptions — NOT in project files. Shown in the UI and editable in Settings.
export const ASSUMPTIONS = {
  chillerKWTR: { v: 0.56, unit: 'kW/TR', label: 'Chiller full-load efficiency at AHRI conditions', note: 'Typical 2,250 TR centrifugal; replace with selected manufacturer data' },
  pumpEff: { v: 0.80, unit: '', label: 'Pump hydraulic efficiency', note: 'Typical vertical split case' },
  motorEff: { v: 0.95, unit: '', label: 'Motor efficiency', note: 'IE3 class' },
  ctFanFullKW: { v: 52, unit: 'kW', label: 'Tower fan input at 100 % speed', note: '55 kW motor (Item 148) at ~94 % load' },
  ahuTSP: { v: 3.0, unit: 'in.wg', label: 'AHU fan total static pressure', note: 'Typical; not in design data' },
  coc: { v: 4.0, unit: '×', label: 'Cooling-tower cycles of concentration', note: 'Water-treatment design target' },
  dpSet: { v: 1.0, unit: 'bar', label: 'Index-circuit DP set-point', note: 'Secondary loop control' },
  tariff: { v: 2.10, unit: 'EGP/kWh', label: 'Electricity tariff (MV)', note: 'Set to the actual utility tariff' },
  waterPrice: { v: 15, unit: 'EGP/m³', label: 'Make-up water price', note: 'Set to the actual utility tariff' },
  gridEF: { v: 0.47, unit: 'kgCO₂/kWh', label: 'Grid emission factor (Egypt)', note: 'Indicative national grid factor' },
  baselineKWTR: { v: 0.85, unit: 'kW/TR', label: 'Reference plant efficiency for savings', note: 'Constant-speed reference plant' },
  baselineCOC: { v: 2.5, unit: '×', label: 'Reference cycles of concentration', note: 'For water-savings calculation' },
  makeupCond: { v: 550, unit: 'µS/cm', label: 'Make-up water conductivity', note: 'Typical Nile municipal supply' }
};
export const A = k => ASSUMPTIONS[k].v;

export const STATUS = {
  run: { label: 'Running', color: 'var(--good)' },
  standby: { label: 'Standby', color: 'var(--idle)' },
  avail: { label: 'Available', color: 'var(--idle)' },
  blocked: { label: 'Unavailable', color: 'var(--serious)' },
  warn: { label: 'Warning', color: 'var(--warn)' },
  maint: { label: 'Maintenance', color: 'var(--serious)' },
  fault: { label: 'Fault', color: 'var(--critical)' }
};
