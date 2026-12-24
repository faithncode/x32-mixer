<!-- familiar-state-schema: 1.0 -->
<!-- revision: 3 -->
<!-- last-updated: 2026-12-24 -->
# Status Log — X32 Mixer

## [2026-12-14] kickoff | Project record created from the build conversation
Dates of earlier releases are not recorded here; see `git log` and the GitHub Releases page.

## [2026-12-14] progress | Features through v0.2.5
Mixer and monitor views, app-only mix DCAs (up to 24) and mute groups (up to 6) per bus, multi-group membership, DCA meters, DCAs only, All 32 / Fit 32, mouse drag scrolling, pan and send pan, local settings file, live stream tools, Sermon mode, End of service; Windows and Mac builds by GitHub Actions.

## [2026-12-14] progress | v0.2.6: End of service mute confirmed with the console
Inputs could stay audible after the fade (late replies read as a hand move, lost messages, a send re-enabled by hand under another group). Fixed and checked on the emulator.

## [2026-12-14] progress | familiar added as the project record
Folder `familiar/`; open a session at the repository root or in that folder.

## [2026-12-14] progress | Handover for another agent
Added the request history, the working method, and the End of service app test (`npm run test:e2e`).

## [2026-12-24] progress | EQ panel fits, click to close
The channel panel fits without scrolling, the window opens no larger than the screen, and clicking an open channel closes it. Comparison with Mixing Station written from its public manual only; its licence forbids reverse engineering.

## [2026-12-24] progress | FX panels, clearer Live stream, recorder, mixing tools
Fit 32 gives every strip the same width (the pinned DCAs had been left out on purpose earlier; the user now wants them equal). Effects have named controls; slots 5-8 had been read with the list for slots 1-4 and showed wrong names, now fixed. Live stream screen rebuilt around one plain answer and three switches; the automation itself is unchanged. New: level recorder (off by default), Levels tab, presets, mix copy and save, move together, spill, live spectrum. Checked on the emulator only.

## [2026-12-24] progress | Hand pointer instead of resize arrows
The user saw a faded arrow when hovering and pulling. Taken to be the system's thin resize pointer on the dark screen; faders, knobs, pan and graphic EQ now show a hand that closes while dragging, and the browser's drag image is blocked. Not confirmed on Windows.
