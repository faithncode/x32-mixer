<!-- familiar-state-schema: 1.0 -->
<!-- revision: 3 -->
<!-- last-updated: 2026-12-24 -->
# Tasks — X32 Mixer

Conventions: `.familiar/core/state-schema.md` → Tracker conventions.

## Open

- [ ] T-01 Try End of service on the real console: inputs end up muted, unmuting at the next service restores them. Owner: user. No date: next service.
- [x] T-03 Sermon mode and clip guard could mistake a late console reply for a hand move. Now the app asks the console again before treating it as one; covered by `tools/e2e/leveling.js`. Owner: agent.
- [ ] T-05 Verify on a real console the items in `../README.md` → "Not yet verified on a real console". Owner: user. No date: needs the console.
- [ ] T-06 Scene change during an announcement video can drop or mute playback; advised X32 Channel Safe on the playback channel (console setting, no app change). Owner: user. No date: user to try.
- [ ] T-08 Compare a few effect panels, the live spectrum and the EQ height with the real console and a Windows PC. Owner: user. No date: after v0.2.7.
- [ ] T-09 Check the compressor and gate pictures and “Is speaking loud enough on the stream?” on the real console. The knee width and the bus reduction meters follow the public protocol notes, not a real console. Owner: user. No date: after the next release.
- [ ] T-10 On the real console: Keep voices even with the speaking mics in mix DCAs, and the new fader strips on the Windows PC. Owner: user. No date: rehearsal after the next release.

## Done

(see `Memory/status-log.md`)
