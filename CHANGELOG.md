# Change Log

Every change to the project is recorded here as a numbered entry, newest first.
Each entry has a patch file showing exactly what changed and a one-command undo.

## How to use

Run these from anywhere inside the repo (needs Node.js and Git):

| Command | What it does |
|---|---|
| `node tools/changelog.js status` | Lists files changed since the last entry |
| `node tools/changelog.js log "what you changed"` | Records those changes as a new entry |
| `node tools/changelog.js undo 3` | Rolls back entry #3 — the undo is itself logged, so you can undo the undo |

**Workflow:** make a change → test it → `log` it. One entry per logical change keeps rollbacks clean.

**Rules for undo:**
- It only touches the files in that entry. Other work is left alone.
- If a file was changed again after that entry, undo refuses instead of overwriting the newer work.
  Undo the later entries first (newest first), or log/discard your unlogged edits.
- Snapshots are stored as hidden git objects (`refs/changelog/last`) in this clone only. Your branch,
  staging area and commits are never touched. The `changelog/patches/*.patch` files are the portable
  copy — `git apply -R changelog/patches/001.patch` also reverses an entry by hand.

<!-- entries: newest first -->

## #3 — 2026-10-29 10:47 — Write README: project overview, dashboards, running locally, firmware wiring/flashing, repo layout

- `M` README.md

Patch: [changelog/patches/003.patch](changelog/patches/003.patch) · Undo: `node tools/changelog.js undo 3`

## #2 — 2026-10-29 10:44 — Add change-log & rollback tool (tools/changelog.js)

- `A` tools/changelog.js

Patch: [changelog/patches/002.patch](changelog/patches/002.patch) · Undo: `node tools/changelog.js undo 2`

## #1 — 2026-10-29 10:42 — Fix analysis items 1–4: relay console syntax, store write clobbering, single correct NEWS2, doctor drafts/e-sign, bed angle

- `M` app.js
- `M` dashboards/doctor-rounds/app.js
- `M` dashboards/patient-terminal/app.js
- `M` dashboards/relay-control/app.js
- `M` js/shared-store.js

Details:
1. **Relay console** — added the missing `});` closing the self-test click handler; the whole script was a syntax error before.
2. **Store lost writes** — `addRelayLog`/`addNurseCall` were called mid-action and their save was overwritten by the outer save. Split into `_pushRelayLog`/`_pushNurseCall` helpers that mutate the caller's state; each action now saves once. Family messages now reach the nurse station; relay logs are kept.
3. **NEWS2** — one calculator in `js/shared-store.js` (exported as `window.calculateNEWS2`), nurse station's duplicate removed. SpO₂ Scale 2 fixed. Missing/0 readings are no longer treated as normal; they're listed in `missing` and the nurse modal shows "No reading". Temperature key unified to `scores.temp`.
4. **Doctor rounds** — unsaved dictation kept per patient (no longer wiped by re-renders); e-sign always sets rounded (new `setPatientRounded`); saved notes clear the draft so e-sign doesn't duplicate them; mock dictation no longer saves on every click; order removal persisted (new `removeDoctorOrder`). **Patient terminal** — bed angle 0° no longer read as 30°.

Tested: 17/17 store checks pass in Node; `node --check` passes on all dashboard scripts. Doctor-rounds typing and bed buttons not yet tested in a browser.

Patch: [changelog/patches/001.patch](changelog/patches/001.patch) · Undo: `node tools/changelog.js undo 1`
