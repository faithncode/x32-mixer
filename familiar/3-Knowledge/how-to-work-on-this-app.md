# How the work was done (keep doing it this way)

Source: `../1-Inputs/Sources/prompt-history.md` and the build session, 2026-11-22 to 2026-12-14.

## Talking with the user
- They type quickly, in informal English, often from voice-like phrasing. Read for intent and compare with what the app does now. When a sentence can mean two opposite things, ask (once "pan option should be not present" meant *pan is missing*, and was wrongly read as *remove pan*).
- Answer in short, plain, simple English. No jargon. Say what to click.
- A question ("is this possible?", "will it work on Windows?") gets an answer first, not a code change.
- Mixing Station is the reference for how things should look and feel. Build an original app; copy no code or artwork.

## Doing a change
1. Reproduce the problem first, on the emulator, inside the real app.
2. Fix it where it starts.
3. Check it in the app (screenshots through the `X32_CAPTURE` hooks for anything visual), then `npm test`; for End of service also `npm run test:e2e`.
4. Update `README.md` when behaviour changes.
5. Say honestly what was not tested. The agent has never had a real console or the user's Windows PC.
6. Ask before releasing. The user answers "Yes, release vX.Y.Z".

## Product rules the user asked for
- Everything works with a mouse alone, on Windows first.
- Custom features (mix DCAs, mute groups) are per bus and never touch the room or other mixes; a channel can be in several groups.
- Automatic features act on the live stream bus only, are all on/off toggles, never jump the level, and the operator's own moves win.
- The stream must not clip, and people speaking must stay audible.
- Setup is saved on the computer and never has to be entered again.
- After End of service, inputs are left muted by a mute group the user unmutes at the next service.

## Releases
| Tag | What it added |
|---|---|
| v0.1.0 | first Mac and Windows builds |
| v0.2.0 | End of service |
| v0.2.1 | drag to scroll, 32-channel view |
| v0.2.2 | several mix DCAs per channel, saved settings file, End of service always visible |
| v0.2.3 | pan, more mix DCAs, DCAs only |
| v0.2.4 | DCA meters |
| v0.2.5 | send pan in monitor mixes |
| v0.2.6 | End of service mute confirmed with the console |

## Setting up a new computer
- Node 22 and Git, then `npm ci`, `npm test`, `npm run emulator`, `npm start`.
- To push: access to the project's GitHub account (for example `gh auth login`). Nothing secret is in this repository.
- Before the first commit, set this repository's `user.name` and `user.email` to the ones on the latest commit (`git log -1 --format='%an %ae'`).
