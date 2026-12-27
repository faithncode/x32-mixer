<!-- familiar-state-schema: 1.0 -->
<!-- revision: 3 -->
<!-- last-updated: 2026-12-24 -->
# Status Snapshot — X32 Mixer
_As of: 2026-12-24_   |   **Lifecycle:** active   |   **Status: Unknown** — not yet confirmed

- **Current phase:** in use and being improved from feedback; latest release tag v0.2.9.
- **Current work:**
  - v0.2.7: equal strip sizes in Fit 32, FX panels, clearer Live stream screen, level recorder, presets, mix copy, move together, spill, spectrum — next: user tries it on Windows and the console
  - v0.2.8: compressor and gate pictures with a draggable threshold; speech loudness helper on Live stream (gain knob stays put; stream fader first, then sends, up to +10; moves only on a click, with Undo)
  - v0.2.8: Bus levels page (each wedge or bus against its own worship and sermon target; no notifications; faders move only on a click). One features run failed its Bus levels checks once and passed the next six; cause not found, the check now logs the connection state
  - v0.2.9: Keep voices even works on mics that are in mix DCAs (it used to skip them, so with every mic in a DCA it did nothing); clearer messages; “Too quiet” follows the speaking goal
  - v0.2.9: new fader strips (gain readout, solid color names, ON/MUTE on top, compressor picture, long faders with scale and wide meters). Gain is read-only on the strip on purpose: it changes the room
  - Unreleased: opening Monitor mixes no longer freezes (v0.2.9 regression). Causes: a canvas per strip picture, `apply()` redrawing unchanged values, peak marks moved with `bottom`. Strip pictures are SVG now; do not put canvases on strips
  - Unreleased: Bible reader level, 0-12 dB below the other voices (default 3), in Live stream → Voices
- **Next milestone(s):** none dated
- **Open items / actions:** see `4-Trackers/tasks.md`
- **Risks / issues:** tested only against the emulator by the agent; real-console behaviour is unconfirmed — ask the user what they see.
- **Blockers:** none
- **Recent changes (this period):** see the 2026-12-24 entries in `status-log.md`.

## How to work on it
- Run: `npm ci`, `npm run emulator`, `npm start`, connect to 127.0.0.1. Tests: `npm test`; `npm run test:e2e` runs End of service and the newer tools in the app.
- UI checks: start Electron with `X32_AUTOCONNECT`, `X32_PORT`, `X32_USERDATA`, `X32_CAPTURE` and `X32_SCRIPT` (see `../src/main/main.js`).
- Release: `npm test`; commit; `npm version <x.y.z> --no-git-tag-version`; commit "chore: release <x.y.z>"; `git tag v<x.y.z>`; push `main` and the tag; check the Actions run and the release files.
