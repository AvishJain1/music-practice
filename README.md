<div align="center">

<img src="icons/icon.svg" width="88" alt="Ostinato icon">

# Ostinato

**A metronome, a tuner and a practice log that know about each other.**

Free, works offline, installs to your home screen, and needs no account.

[**Open Ostinato →**](https://avishjain1.github.io/music-practice/)

<img src="docs/screenshots/practice.png" width="760" alt="Ostinato with the metronome running beside the practice list">

</div>

## Why

Most practice setups are three apps: one that clicks, one that tunes, one that nags. Ostinato puts them on one screen. Finish a session and the tempo on the metronome is already filled in.

## Features

**Metronome**
- 20 to 320 bpm, up to 12 beats, with eighths, triplets and sixteenths
- Press any beat to make it accented, normal or silent, or pick a grouping such as 6/4 as 3+3 or 7/8 as 2+2+3
- Tap tempo that ignores one late tap
- Speed trainer: start slow and climb a few bpm every few bars
- Silent bars: the click drops out so you can test your own time
- Four sounds, and the screen stays awake while it runs

**Grooves**
- Twelve drum patterns, from straight rock to jazz swing, with odd bars: 5/4, 6/4, 6/8 and 7/8
- Mute a drum and play that part yourself, on the keyboard or a pad. Ostinato tells you how early or late each note was
- Press the squares to change a beat, or write your own
- The current step lights up as it plays, with an optional bar of count-in

**Tuner**
- Reads any instrument or voice through the microphone, accurate to a few cents
- Reference tones for all twelve notes, and A from 415 to 466 Hz
- Audio is analysed on the device and never recorded

**Practice log**
- Keep pieces, scales and exercises, each with a tempo to reach
- The piece you've left alone longest comes first
- A practice timer that logs minutes, tempo and a note for next time
- Your week drawn as notes on a staff
- Tempo over time for each piece, minutes a day, streaks
- Light and dark themes

## Screenshots

<img src="docs/screenshots/progress.png" width="420" alt="Practice minutes and sessions">
<img src="docs/screenshots/grooves.png" width="420" alt="The groove trainer, with the snare left to you">
<img src="docs/screenshots/dark.png" width="420" alt="Ostinato in dark theme">
<img src="docs/screenshots/phone-practice.png" width="200" alt="Practice list on a phone">
<img src="docs/screenshots/phone-grooves.png" width="200" alt="Grooves on a phone">
<img src="docs/screenshots/phone-metronome.png" width="200" alt="Metronome on a phone">

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Start or stop the metronome |
| `T` | Tap the tempo |
| `↑` `↓` | Change the tempo by 1 (hold `Shift` for 10) |

In Grooves, `A` `S` `D` `F` play the muted kick, snare, hi-hat and ride.

**Fill with example practice** on the first screen adds six weeks of made-up sessions, and one press takes them out again.

## How it's built

Plain HTML, CSS and JavaScript modules on top of Web Audio. No framework, build step or dependencies.

```
js/rhythm.js     tempo, tapping, the sequence of clicks (pure logic, tested)
js/grooves.js    drum patterns, stepping, marking your timing (tested)
js/pitch.js      pitch detection and note names (tested)
js/practice.js   pieces, sessions, suggestions, totals (tested)
js/audio.js      sound output, microphone, reference tones
js/ticker.js     a worker that keeps time when the tab is in the background
js/charts.js     bar and line charts in SVG
js/app.js        screens and events
sw.js            offline cache
```

- **Timing.** Clicks are queued slightly ahead on the audio clock rather than played from a page timer, so a busy page can't make them late.
- **Pitch** uses McLeod's method (normalised autocorrelation). Tests check it from a bass guitar's low E up to C6 at two sample rates.

## Limits

- Bluetooth headphones add a delay between the sound and the moving arm. The clicks themselves stay even. They also throw off the timing marks in Grooves, so use a cable or the speaker there.
- Phones may stop the metronome when the screen locks.
- Your log lives in this browser. Use **Settings → Back up** to keep a copy or move to another device.

## Run it locally

```bash
git clone https://github.com/AvishJain1/music-practice.git
cd music-practice
npm start   # serves http://localhost:8080 (needs Python 3)
npm test    # runs the logic tests (Node 20+)
```

There is nothing to install or build. If you change a file, bump `VERSION` in `sw.js` so installed copies update.

Fonts are bundled under the SIL Open Font License; the licence texts are in `fonts/`.
