# District Cooling Plant – Monitoring Dashboard

Central cooling plant dashboard (4 × 2,250 TR) built from the project BOQ and specifications, with a three.js digital twin as the overview.

- 11 tabs: overview, chillers, pumps & hydraulics, cooling towers, fanwall & ventilation, energy, water, alarms, maintenance, sustainability, trends
- Digital twin with live twin / system layers modes
- Light and dark themes (toggle in the left rail)
- Integration readiness: SCADA, BMS, OPC UA, Modbus, BACnet tag map (Settings)

All readings are **simulated** from BOQ design data until a live source is configured.

## Run

Any static web server works, for example:

```
python -m http.server 5192
```

then open http://localhost:5192 (or double-click `start.bat` on Windows).
