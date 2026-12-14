<!-- familiar-state-schema: 1.0 -->
<!-- revision: 1 -->
<!-- last-updated: 2026-12-14 -->
# Project Context — X32 Mixer

- **Background:** A church sound team wanted an X32 remote that is easy to use with a mouse and takes extra care of the live stream.
- **Objective:** A desktop remote app (Electron) for the X32 / M32, used mainly on a Windows PC with a mouse.
- **In scope:** mixing, monitor mixes, app-only mix DCAs and mute groups per bus, live stream tools (meter, clip guard, limiter, Sermon mode, End of service), alerts.
- **Out of scope:** anything installed or changed on the console. It is an original app, not a copy of another remote's code or artwork.
- **Stakeholders / roles:** the user (sound team lead) decides features and releases; the AI agent builds them.
- **Constraints:** automatic features touch only the sends and fader they own, and the operator's own moves win. Settings are kept on the computer and survive updates. Builds are not code-signed.
- **Baseline timeline:** No date: features are built as the user asks for them.
- **Standing references:** the project root is one level above this folder: `../README.md` (features, run, layout), `../src/`, `../test/`, `../tools/x32-emulator.js`, `../.github/workflows/build.yml`.

## Working agreements

- The app code is outside this familiar folder. For this project, coding tasks read and write the whole repository; this is the user-approved exception to the workspace boundary.
- **This repository is public.** Never commit personal names, email addresses, venue names, console IP addresses, local file paths or tokens.
- Commit with the repository's own local git identity (the project account), not a machine-wide personal one. Check `git config user.name` before committing.
- Release only when the user says yes. Steps are in `Memory/status-snapshot.md`.
