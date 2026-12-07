# Project Checklist

Work items from the code analysis, roughly in priority order. Tick a box when done and record the
change with `node tools/changelog.js log "..."` (see [CHANGELOG.md](CHANGELOG.md)) so it can be rolled back.

## 1. Critical bugs (dashboards)

- [x] Relay console script didn't parse (missing `});`) — [dashboards/relay-control/app.js](dashboards/relay-control/app.js) · changelog #1
- [x] Store lost writes (nested save overwrote relay logs and family-message nurse calls) — [js/shared-store.js](js/shared-store.js) · changelog #1
- [x] Doctor e-sign un-rounded the patient — [dashboards/doctor-rounds/app.js](dashboards/doctor-rounds/app.js) · changelog #1
- [x] Doctor dictation wiped on every store update; removed orders came back — changelog #1
- [x] Nurse station temperature never flagged (`scores.temperature` vs `scores.temp`) — [app.js](app.js) · changelog #1
- [x] Bed "down" at 0° raised the bed (`|| 30` falsy-zero) — [dashboards/patient-terminal/app.js](dashboards/patient-terminal/app.js) · changelog #1
- [ ] **Escape user text before `innerHTML`** — family messages now reach the nurse station as raw HTML (XSS). Add an `escapeHtml()` helper and use it for nurse-call messages, timelines, orders, dictations and relay logs (29 `innerHTML` sites)
- [ ] Simulated vitals random-walk away from baselines (`p.baselines` missing on store patients) — [app.js](app.js) `simulateVitals`
- [ ] Only one tab should run the vitals simulator (every open nurse-station tab writes vitals)
- [ ] Random nurse calls vanish (added to local state only) — [app.js](app.js) `maybeGenerateNurseCall` → use `store.addNurseCall`
- [ ] `resolveNurseCall` clears `nurseCallActive` even if the room has other pending calls — [js/shared-store.js](js/shared-store.js)
- [x] Relay console "Clear" immediately re-seeds two fake log entries — console rewritten; `store.clearRelayLogs` · relay rewrite (v2)

## 2. Clinical logic (NEWS2)

- [x] Single NEWS2 calculator shared by all dashboards · changelog #1
- [x] SpO₂ Scale 2 bands correct (≥93% only scores on oxygen; 88–92% = 0) · changelog #1
- [x] Missing / 0 / NaN readings not treated as normal (`missing`, `complete` fields) · changelog #1
- [ ] Show incomplete scores in the UI (e.g. "NEWS 3*" badge on ward cards when `news2.complete` is false)
- [ ] Add a nurse UI for manual vitals (resp rate, BP, consciousness, O₂) — `updateManualVitals` exists but nothing calls it
- [ ] Patient terminal shows "Fever Warning" for low temperature too — [dashboards/patient-terminal/app.js](dashboards/patient-terminal/app.js)
- [ ] Family portal "Last clinical check" shows the current time, not a real check time — [dashboards/family-portal/app.js](dashboards/family-portal/app.js)

## 3. Browser testing still needed

- [ ] Doctor rounds: type a note with the nurse station open in another tab — text should stay, caret shouldn't jump
- [ ] Doctor rounds: Save note, then E-sign — one dictation saved, patient shows ✓
- [ ] Patient terminal: bed at 0° → Down does nothing; Up goes to 5°
- [ ] Relay console: all buttons, self-test, nurse call and dome lamp modes work — in simulation *and* with the live link to a flashed ESP32
- [ ] Family portal: send a message → appears in the nurse station calls list
- [ ] Add the 17-check Node store test (written during the analysis session) to the repo as `tests/store.test.js`

## 4. Firmware — relay controller ([esp32_relay_controller.ino](firmware/esp32_relay_controller/esp32_relay_controller.ino))

- [x] **CH2 drive design**: CH2 is now a plain on/off reading lamp (no dimming) · relay rewrite (v2)
- [x] **Clamp bed motor duration**: bed is now a servo driven by angle, clamped to 0–60° everywhere · relay rewrite (v2)
- [x] Call `mqttClient.setBufferSize(...)` — set to 1024 · relay rewrite (v2)
- [x] Write relay pins HIGH *before* `pinMode(OUTPUT)`; CH4 moved to GPIO 13 · relay rewrite (v2)
- [x] Latch emergency stop until an explicit reset · relay rewrite (v2)
- [x] Bed angle is open-loop — replaced by an SG90 servo that goes to an exact angle · relay rewrite (v2)
- [x] Don't use `retain=true` for nurse-call events · relay rewrite (v2)
- [x] Escape the `state` argument echoed back in `/api/dome_lamp` JSON — endpoint removed; all replies built with ArduinoJson · relay rewrite (v2)

## 5. Firmware — vitals node

- [ ] Add Wi-Fi + MQTT publishing to [esp32_vitals_combined.ino](firmware/esp32_vitals_combined/esp32_vitals_combined.ino) (topic `hospital/<ward>/<room>/<bed>/vitals`)
- [ ] Decide on one HR/SpO₂ algorithm: the combined node still uses Maxim's, which the v2 test replaced as "too noisy"
- [ ] Calibrate `TEMP_OFFSET_C` against a clinical thermometer

## 6. Security & privacy

- [x] **Move Wi-Fi / SoftAP passwords out of source** into a gitignored `secrets.h` (relay controller) · relay rewrite (v2)
- [x] Add authentication to the ESP32 REST API (API key on every command; CORS kept so LAN dashboards can read status) and MQTT broker credentials · relay rewrite (v2)
- [ ] Family portal: accept only the token, not room number or patient id — [js/shared-store.js](js/shared-store.js) `getPatient`
- [ ] Family portal: stop listing valid tokens in the hint chips and the "invalid passcode" alert

## 7. Architecture (connect hardware to dashboards)

- [ ] MQTT broker (Mosquitto) on the LAN
- [ ] Small backend (FastAPI per the spec): subscribe to MQTT, compute NEWS2, store readings
- [ ] WebSocket push from backend to dashboards; replace `localStorage` as the source of truth
- [ ] Dashboards publish relay commands to the backend instead of simulating them
- [ ] Turn off the browser vitals simulator when live data is present

## 8. Code quality & docs

- [x] Write [README.md](README.md): what the project is, how to run dashboards and flash firmware
- [ ] Remove duplicated patient lists (fallbacks in `app.js`, doctor rounds, family portal) — keep one in the store
- [ ] Fix placeholder patient name "Abhibnand jiji" in [app.js](app.js) fallback data
- [ ] Make room cards keyboard-accessible (`button` or `tabindex` + Enter handler)
- [ ] Stop rebuilding the open patient modal every 2 s (resets scroll)
- [ ] Shorten `Cache-Control` for JS/CSS in [vercel.json](vercel.json) (1 h stale after deploys)
- [ ] Commit work regularly with meaningful messages (recent commits: "updats", "r")
