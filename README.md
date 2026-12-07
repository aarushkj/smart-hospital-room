# Smart Hospital Room

A prototype of an IoT hospital room: ESP32 boards read a patient's vitals and drive the room's
lights, bed and nurse-call lamp, and a set of web dashboards show the ward to nurses, doctors,
patients and family. A NEWS2 early-warning score is calculated from the vitals and flags patients
who are getting worse.

The project is built around a 1:10 scale model of Room 103. See
[MINIATURE_ROOM_MODEL_DESIGN.md](MINIATURE_ROOM_MODEL_DESIGN.md) for the model and
[PROJECT_SPECIFICATION.md](PROJECT_SPECIFICATION.md) for the full target design.

> **Current status:** the dashboards run on simulated data shared between browser tabs. The
> firmware runs on real hardware but is not yet connected to the dashboards — the MQTT broker and
> backend that will join them are still to be built (see [CHECKLIST.md](CHECKLIST.md), section 7).

![Block diagram](docs/smart_hospital_block_diagram.png)

## Dashboards

| Page | Who it's for | What it does |
|---|---|---|
| [index.html](index.html) | Nurses | Ward overview of all rooms, live vitals, NEWS2 scores, nurse calls |
| [dashboards/doctor-rounds/](dashboards/doctor-rounds/) | Doctors | Rounds list, notes and dictation, orders, e-sign |
| [dashboards/patient-terminal/](dashboards/patient-terminal/) | Patients | Bedside screen: own vitals, lights, bed angle, call nurse |
| [dashboards/family-portal/](dashboards/family-portal/) | Family | Patient status and messages to the nurse, opened with a passcode |

`patient.html`, `doctor.html` and `family.html` in the root are short links that
redirect to the pages above.

All dashboards share one state store, [js/shared-store.js](js/shared-store.js), kept in
`localStorage` and synced between open tabs with `BroadcastChannel`. A change made in one tab (a
nurse call, a doctor's order, a bed move) appears in the others straight away. The nurse station
also runs a vitals simulator so the numbers move.

### Running the dashboards

They are plain HTML, CSS and JavaScript — no build step. Serve the folder over HTTP (opening the
files directly with `file://` can stop tabs from syncing):

```sh
npx serve .
# or
python -m http.server 8000
```

Then open `http://localhost:8000/` for the nurse station, and the other pages in more tabs to watch
them stay in sync. The patient terminal takes a `?room=` parameter, e.g.
`dashboards/patient-terminal/index.html?room=103`.

To reset the demo data, clear the site's `localStorage` in your browser's dev tools.

### Deploying

The site is deployed as static files on Vercel; [vercel.json](vercel.json) sets the rewrites and
security headers.

## Firmware

Arduino sketch for the **ESP32 DevKit V1**, in [firmware/](firmware/).

| Sketch | Purpose |
|---|---|
| [esp32_vitals_combined](firmware/esp32_vitals_combined/esp32_vitals_combined.ino) | Main vitals node: MAX30102 (heart rate, SpO₂) and MLX90614 (temperature) on one I2C bus. Prints one JSON reading per second on Serial |

### Wiring

Vitals sensors share the I2C bus (run at 100 kHz, which the MLX90614 needs):

| Sensor pin | ESP32 |
|---|---|
| VIN | 3.3V |
| GND | GND |
| SDA | GPIO 21 |
| SCL | GPIO 22 |

I2C addresses: MAX30102 `0x57`, MLX90614 `0x5A`.

### Flashing

1. Install the Arduino IDE and the **ESP32** board package; select *ESP32 Dev Module*.
2. Install the libraries the sketch needs from the Library Manager:
   - *SparkFun MAX3010x Pulse and Proximity Sensor Library*, *Adafruit MLX90614 Library*
3. Upload, then open the Serial Monitor at **115200** baud.

## Repository layout

```
index.html, app.js, style.css   Nurse station (site entry page)
dashboards/                     Doctor, patient and family dashboards
js/shared-store.js              Shared state, cross-tab sync and the NEWS2 calculator
firmware/                       ESP32 vitals sketch
docs/                           Block diagram and flowcharts (PNG + Mermaid source)
tools/changelog.js              Change log and rollback tool
CHANGELOG.md, changelog/        Logged changes with patches
CHECKLIST.md                    Open work items
```

## Change log

Changes are recorded with a small Node tool so any of them can be rolled back:

```sh
node tools/changelog.js status          # what changed since the last entry
node tools/changelog.js log "message"   # record it
node tools/changelog.js undo 3          # roll back entry #3
```

See [CHANGELOG.md](CHANGELOG.md) for details and the list of entries, and
[CHECKLIST.md](CHECKLIST.md) for what is still to do.

## Disclaimer

This is a student prototype for demonstration. It is not a medical device and must not be used to
monitor real patients.
