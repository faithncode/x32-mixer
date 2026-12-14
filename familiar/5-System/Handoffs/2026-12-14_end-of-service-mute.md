<!-- familiar-state-schema: 1.0 -->
<!-- revision: 1 -->
<!-- last-updated: 2026-12-14 -->
# Handoff — End of service mute, v0.2.6

**Covers:** whether End of service now mutes the inputs after the fade
**Status:** open
**Written:** 2026-12-14

## Where I stopped
v0.2.6 is released: the build passed, including tests on Windows, and the release has the Windows installer and both Mac files.

## Next concrete step
Ask the user how End of service behaved on their console with v0.2.6.

## Do not redo
- Cause analysis and fix: `ensureWrites` / `readConsole` / `outroMuteStep` in `../src/renderer/app.js`, `read()` in `../src/main/x32client.js`.
- `npm run test:e2e` passed all six modes: normal, lost messages, slow replies, re-enabled by hand, a real hand move during the fade (left alone), unmute afterwards.

## Decided along the way
- The mute is only on the stream bus: the "End of service" group button in Monitor mixes, or Back to live. Console channel MUTE lights do not change.
- A send goes back to its level only after the console confirms it is off; otherwise it stays faded down.

## Open questions
- Which of the three faults the user actually hit on their console (only the user can tell).

## Artifacts
`../src/renderer/app.js`, `../src/main/x32client.js`, `../README.md`
