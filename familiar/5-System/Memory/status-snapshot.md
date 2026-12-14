<!-- familiar-state-schema: 1.0 -->
<!-- revision: 2 -->
<!-- last-updated: 2026-12-14 -->
# Status Snapshot — X32 Mixer
_As of: 2026-12-14_   |   **Lifecycle:** active   |   **Status: Unknown** — not yet confirmed

- **Current phase:** in use and being improved from feedback; latest release tag v0.2.6.
- **Current work:**
  - End of service mute fix (v0.2.6) — current file: ../src/renderer/app.js — next: user tries it on their console and reports back
- **Next milestone(s):** none dated
- **Open items / actions:** see `4-Trackers/tasks.md`
- **Risks / issues:** tested only against the emulator by the agent; real-console behaviour is unconfirmed — ask the user what they see.
- **Blockers:** none
- **Recent changes (this period):** v0.2.6 reads mutes back from the console and no longer treats its own late replies as a hand on the fader.

## How to work on it
- Run: `npm ci`, `npm run emulator`, `npm start`, connect to 127.0.0.1. Tests: `npm test`; `npm run test:e2e` runs End of service in the app.
- UI checks: start Electron with `X32_AUTOCONNECT`, `X32_PORT`, `X32_USERDATA`, `X32_CAPTURE` and `X32_SCRIPT` (see `../src/main/main.js`).
- Release: `npm test`; commit; `npm version <x.y.z> --no-git-tag-version`; commit "chore: release <x.y.z>"; `git tag v<x.y.z>`; push `main` and the tag; check the Actions run and the release files.
