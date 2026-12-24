# X32 Mixer

Desktop remote control for Behringer X32 / Midas M32 consoles, built for church sound teams: easy to use with only a mouse, with extra care for the live stream.

It talks to the console over the network with the X32's standard OSC protocol (UDP port 10023), the same way other X32 remote apps do. Nothing needs to be installed or changed on the console, and it can run at the same time as other remote apps.

## Features

**Mixing**
- Layers: channels 1–32, aux inputs, FX returns, buses, matrix, DCA, plus a ★ Custom layer, with Mono and Main LR always visible.
- Each strip has a fader, mute, solo, pan, meter with clip light, EQ curve preview, and Ø / low cut / gate / compressor buttons.
- Channel panel: input source, preamp gain and +48V (it follows the console's own channel-to-preamp table and asks before turning on phantom power), trim, EQ with a draggable curve, gate, compressor, bus sends, and DCA / mute group assignment.
- Copy / paste processing (EQ, gate, compressor, input) between strips of the same type, with confirmation.
- **Presets…** in the channel panel saves a channel's EQ, compressor, gate, trim and low cut on this computer; load all of it or only some parts.
- **Move together:** click several channel names, then moving one fader moves them all by the same number of dB. Mute follows too.
- **SPILL** on a DCA (console or mix DCA) shows only the channels in it.
- **Live spectrum** behind the EQ curve (off by default). It borrows the console's single analyzer and gives it back when the EQ closes.
- Mute groups, clear solo, scenes (recall and save, always confirmed).

**FX rack**
- Every effect has its own front panel with its real controls and units: decay and echo pictures, tap tempo for delays, 31-band graphic EQ with real faders.
- Change the effect in a slot, choose what feeds it, set how much comes back, and save presets on this computer. Slots 5–8 have their own, shorter list of effects, as on the console.

**Monitor mixes**
- Pick a bus and the faders become each input's send to it.
- Mix groups per bus: mix DCAs and mix mute groups that affect only that mix (stored in the app). A channel can be in several of them; DCA moves add up in dB. Each mix DCA has a meter showing roughly what its loudest member sends into the bus. Up to 24 mix DCAs and 6 mix mute groups per bus.
- Monitor mixes on a stereo-linked bus pair show each channel's pan into that pair (a mono bus has no pan).
- **Copy / save mix…** copies another monitor mix here, or saves and loads this one, with undo. Refused while something is muted by a mix group on that bus.
- **DCAs only** in Monitor mixes shows just that bus's mix DCAs and its master.
- Everything you set up (mix groups, stream bus, speech/band mapping, End of service, screen choices) is saved on the computer in `settings.json` in the app's data folder, with a backup copy. It stays after restarts, updates and a changed console IP.

**Live stream**
- One plain answer at the top (Sounds good, Too loud, Too quiet, Silent), a 10-minute graph, and advice when speaking and songs differ too much.
- Three switches, each showing what it is doing now: **Keep voices even** (Sermon mode), **Step back when too loud** (Clip guard), **Catch sudden shouts** (limiter).
- Clip guard (optional): lowers the stream bus fader up to 6 dB if the stream gets close to clipping, then eases it back.
- Optional limiter on the stream bus, using the X32's own bus compressor, with undo.
- Sermon mode (optional): keeps the pastor, translator and Bible readers at an even level on the stream bus only.
  - Holds during songs, detected from the band group's combined level against a line you set.
  - Compensates when two people talk at once, and never boosts past the fader's +10 dB.
  - Glides back to your levels when switched off.
- End of service, on the Live stream tab (at the top while it is running); needs only the stream bus and playback channel, not Sermon mode (one click, confirmed): fades every input's send to the stream bus down while the playback channel(s) fade up, so the closing slides roll with music on the stream.
  - Only the stream bus changes: the room, wedges, channel faders and mutes stay as they are.
  - When the fade ends, the inputs are held off by an "End of service" mute group on the stream bus, and their sends go back to their normal levels underneath it.
  - The app reads each send back from the console and sends the mute again until it is confirmed. A send goes back to its level only once it is confirmed off.
  - Next service, unmute that group (Monitor mixes) or click **Back to live**: the inputs return at their levels and the playback fades back down. Any send moved by hand in between is left where you put it.
  - Playback channels, playback level and fade time are set in its Setup. A top-bar badge shows while the stream is on playback.

**Levels and recorder**
- The **Levels** tab shows every meter on one screen; click one to open that channel.
- The level recorder is off until you click **Start recording**. It writes the highest level of every channel and bus once a second to a CSV file in Documents/X32 Mixer recordings (about 3 MB for two hours). No sound is recorded.
- Mark the parts of the service (Worship, Sermon, …) while it runs, then compare their levels in the app or in Excel.
- It uses the meters the console already sends, so the console does no extra work. It stops by itself after 8 hours.

**Alerts:** clipping on the live stream and main mix (all channels optional), a live input going silent, and an input running unusually low.

**Mouse-friendly:**
- Right-click menus for presets (0 dB, −10, off, center pan, reset, rename, color).
- **All 32** layer (Mixer) and **Fit 32** button (Monitor mixes) narrow every strip, DCAs and masters included, so 32 channels fit on screen. Click a channel name to open it, and click it again to close it.
- Drag any part of the strip row that isn’t a control (meters, dB readouts, names, gaps) left or right to move through the channels.
- The wheel moves faders in 0.5 dB steps.
- Knobs and sliders only take the wheel after you click them.
- Screen size setting, and auto-reconnect to the last console.

**Safety:**
- Controls lock while disconnected.
- The app reads the console on connect and only writes what you change.
- Automatic features only touch the sends and fader they own, and your own moves always win.

## Download

Ready-to-install builds are made automatically on GitHub for every push to `main`:

1. Open the repo's **Actions** tab, then the latest **Build** run.
2. Under **Artifacts**, download `mac-dmg-apple-silicon`, `mac-dmg-intel` or `windows-exe`.
   - Mac: `X32-Mixer-…-mac-arm64.dmg` for Apple Silicon (M1 and later), `…-mac-x64.dmg` for Intel Macs.
   - Windows: `X32-Mixer-…-win-x64.exe` (installer).

To publish a numbered release with the files attached, push a tag: `git tag v0.2.0 && git push origin v0.2.0`.

The builds are not code-signed yet:
- **Mac:** the first time, right-click the app and choose **Open**, then **Open** again. If macOS still says it is damaged, run `xattr -cr "/Applications/X32 Mixer.app"`.
- **Windows:** on the SmartScreen warning, click **More info**, then **Run anyway**.

Build locally with `npm run dist:mac` or `npm run dist:win` (output in `dist/`).

## Run

```bash
npm install
npm start
```

Type the console's IP and click **Connect**, or click **Scan**. The computer must be on the same network as the console. On Windows, allow network access when asked.

## Without a console

```bash
npm run emulator      # fake X32 on udp/10023
npm start             # then connect to 127.0.0.1
npm test              # protocol, model and emulator tests
```

## Not yet verified on a real console

- Whether the stream bus meter reads after the bus fader. Clip guard needs it to.
- The channel-to-preamp mapping (`/-ha/NN/index`) and the input source list.
- Scene save argument format, and send-level step size.
- Effect names, controls and ranges follow the published protocol document; compare a few with the console's own screen.
- The live spectrum and its analyzer source switching.

## Layout

- `src/main/osc.js`: OSC codec and X32 meter decoding
- `src/main/x32client.js`: UDP session (keepalive, meter subscriptions, query queue with retries, reconnect/resync, discovery)
- `src/main/main.js`, `src/main/preload.js`: Electron main process and bridge
- `src/shared/x32.js`: X32 parameter paths, value types, unit conversions, meter layout
- `src/shared/x32fx.js`: effect types per slot, their controls and ranges
- `src/main/recorder.js`: level recorder
- `src/renderer/`: user interface (`app.js` main screens and automation, `fx.js` FX rack, `live.js` Live stream screen, `levels.js` Levels and recorder, `tools.js` presets, mix copy, move together, spill, spectrum)
- `tools/x32-emulator.js`: fake console for development and tests
- `test/`: automated tests (`npm test`); `tools/e2e/`: checks inside the running app (`npm run test:e2e`)
