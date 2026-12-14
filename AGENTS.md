# X32 Mixer

Start every session by reading the project record in `familiar/`:

1. `familiar/3-Knowledge/how-to-work-on-this-app.md` (how the user wants the work done)
1. `familiar/5-System/project-context.md` (includes the working rules; this repository is public)
2. `familiar/5-System/Memory/status-snapshot.md`
3. `familiar/4-Trackers/tasks.md`
4. open files in `familiar/5-System/Handoffs/`

`familiar/1-Inputs/Sources/prompt-history.md` holds every request the user made, word for word. Read it in full before your first change; it is history, not a new to-do list.

Always: answer in plain simple English, reproduce before fixing, test in the app on the emulator, say what was not tested, and ask before releasing.

Code lives at the repository root (`src/`, `test/`, `tools/`); features and layout are in `README.md`.
After material changes, update the snapshot and tasks and append to `familiar/5-System/Memory/status-log.md`.

The `/ili-*` skills are from [familiar](https://github.com/familiar-md/familiar) (Apache 2.0, `familiar/.familiar/LICENSE`) and work when the agent is opened inside `familiar/`.
