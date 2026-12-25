<div align="center">

<img src="icons/icon.svg" width="88" alt="Ostinato icon">

# Ostinato

**Practice that listens. Play a piece or a rudiment, and Ostinato marks every note.**

Free, works offline, installs to your home screen, and needs no account.

[**Open Ostinato →**](https://avishjain1.github.io/music-practice/)

<img src="docs/screenshots/player.png" width="760" alt="A run through Hänschen klein, with each note coloured, a timing chart and the worst bars">

</div>

## Why

Most practice apps log your time and leave the listening to you. Ostinato follows along on the page, tells you which bars went wrong, and gives you those bars to loop. The metronome, tuner and log are on the same screen.

## Features

**Playing a piece**
- The music as notation, with a cursor that moves as you play. Each note turns the colour of what happened: on time, early, late, wrong note or missed. Each also has its own mark, so it doesn't rely on colour
- **Wait for me** holds still until you find the note. **Keep time** goes on without you, and shows the timing of every note
- Loop any range of bars, change the tempo, and practise hands apart with the other hand played for you
- After each run: accuracy, a timing chart, and the bars that went wrong most
- Every run is remembered, so each piece knows which bars you keep missing

**What it listens to**
- A microphone, for one note at a time
- A digital piano or electronic drum kit over MIDI, which gets chords and both hands exactly
- The computer keyboard, or keys on the screen
- A seven-second set-up measures the noise in the room and the delay between playing and hearing
- Sound is analysed on the device. It's never recorded or sent

**Library**
- 48 pieces and tunes and 18 piano exercises, from Initial to Grade 8, with scales, arpeggios and broken thirds in every key
- The titles on Trinity College London's piano and drum kit lists, grade by grade, with the ones you can play here marked
- Add your own from MusicXML (`.musicxml`, `.xml`, `.mxl`) or ABC

**Drums**
- The 40 essential rudiments with their stickings, and a button that picks one for you. It favours the ones you're weakest at
- Play on a pad, a kit, or the keyboard: `F` is your left hand, `J` your right, `Space` the kick
- Five levels, from Starter to Expert, marked on every rudiment
- Random bars: ten fresh bars built around one rudiment, with everyday rhythms dotted in between and harder ones at each level
- A delay setting for Bluetooth, speakers and microphones, with a tap test that finds it. If a whole run is late by the same amount, Ostinato says so and marks it again without the delay
- The tempo steps up when you're accurate and back down when you aren't
- Timing and steadiness for each hand, and progress over time for each rudiment
- 18 drum kit exercises by grade, and twelve grooves to play along with

**Free practice**
- Play anything and see it written down, with how even it was and which notes fall outside a key

**Metronome, tuner, log**
- 20 to 320 bpm, odd metres, accents, a speed trainer, silent bars and tap tempo
- A tuner for any instrument, with A from 415 to 466 Hz
- Pieces with tempo goals, a practice timer, streaks, minutes a day and tempo over time
- Light and dark themes

## Screenshots

<img src="docs/screenshots/library.png" width="420" alt="The library at Grade 5">
<img src="docs/screenshots/drums.png" width="420" alt="Results for a paradiddle, hand by hand">
<img src="docs/screenshots/rudiments.png" width="420" alt="The 40 rudiments with their stickings">
<img src="docs/screenshots/random.png" width="420" alt="Ten random bars, marked in colour">
<img src="docs/screenshots/free.png" width="420" alt="Free practice, with a note outside the key marked">
<img src="docs/screenshots/practice.png" width="420" alt="The metronome running beside the practice list">
<img src="docs/screenshots/progress.png" width="420" alt="Practice minutes and sessions">
<img src="docs/screenshots/grooves.png" width="420" alt="The groove trainer, with the snare left to you">
<img src="docs/screenshots/dark.png" width="420" alt="Ostinato in dark theme">
<img src="docs/screenshots/phone-player.png" width="200" alt="A minuet on a phone">
<img src="docs/screenshots/phone-drums.png" width="200" alt="A rudiment on a phone">
<img src="docs/screenshots/phone-practice.png" width="200" alt="Practice list on a phone">
<img src="docs/screenshots/phone-metronome.png" width="200" alt="Metronome on a phone">

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Start or stop. While a drum exercise runs, it's the kick |
| `Esc` | Stop a run |
| `F` `J` | Right and left hand in Drums |
| `A` to `K`, `W` `E` `T` `Y` `U` | Piano keys, when the keyboard is what Ostinato listens to. `Z` and `X` change octave |
| `T` | Tap the tempo |
| `↑` `↓` | Change the tempo by 1 (hold `Shift` for 10) |

In Grooves, `A` `S` `D` `F` play the muted kick, snare, hi-hat and ride.

**Fill with example practice** on the first screen adds six weeks of made-up sessions, and one press takes them out again.

## Where the music comes from

Every piece in `library/` is in the public domain. The files are ABC, and each one names its source and how it was checked.

- **Classical pieces** were converted from public-domain transcriptions at the [Mutopia Project](https://www.mutopiaproject.org). A test compares every pitch and start time with the original transcription's own MIDI output. Six were also compared with a second, separately typed edition, and one mistake in a Chopin prelude was corrected that way. Most of the transcriptions are public domain (CC0). Five are CC BY-SA 4.0, and so are the ABC files made from them. Each of those names who typed it: Schumann's Sicilienne, and Bach's BWV 777, 783, 935 and 988.
- **Traditional tunes** have their melodies compared with folk song collections. The simple left hands are new.
- **What that doesn't cover.** The comparison is with typed transcriptions of old editions, not with photographs of the printed pages. If you're preparing for an exam, use the edition the syllabus asks for.
- **Exercises** for piano and drum kit were written for Ostinato.
- **Grades.** Pieces marked "on Trinity's list" are on the piano list updated in August 2026. Other grades are an estimate. Most set pieces are in copyright, so only their titles and composers appear. Ostinato isn't connected with Trinity College London.

## How it's built

HTML, CSS and JavaScript modules on top of Web Audio and Web MIDI, with no build step. The one library is [abcjs](https://github.com/paulrosen/abcjs) (MIT), kept in `vendor/`, which draws the notation.

```
js/ear.js         sound to notes and hits, MIDI messages, delay (tested)
js/follow.js      matching what you play to the music, scoring, history (tested)
js/drill.js       the same for sticking patterns (tested)
js/score.js       reads the notes, bars and repeats out of the music (tested)
js/musicxml.js    MusicXML to ABC (tested)
js/library.js     what's in the library, with library/*.abc
js/rudiments.js   the 40 rudiments      js/kit.js  drum kit exercises
js/runs.js        random bars and levels js/staff.js draws them
js/play.js        the player            js/drumroom.js  the drum room
js/shelf.js       the library screen    js/free.js  free practice
js/listen.js      microphone and MIDI, calibration
js/rhythm.js, grooves.js, pitch.js, practice.js   metronome, grooves, tuner, log
sw.js             offline cache, with all the music in it
```

- **Hearing notes.** The start of a note is found from the sudden rise in energy across the spectrum. Its pitch comes from McLeod's method (normalised autocorrelation, a relative of YIN). The tests feed it synthesised scales, repeated notes, slurs and drum hits.
- **Timing.** Clicks, notes and key presses are all placed on the audio clock, so a busy page doesn't count against you.

## Limits

- The microphone hears one note at a time. When a chord is written, it listens for the top note. Use MIDI for two hands.
- Very high notes and ringing pedal can be misheard. **Accept the right note in any octave** is on to start with, for that reason.
- One pad can't tell your hands apart through a microphone, so there the hand comes from the sticking.
- MIDI works in Chrome, Edge and Firefox, but not in Safari.
- Bluetooth headphones add a delay. Measure again after you change speakers or headphones, or use a cable.
- Phones may stop the sound when the screen locks.
- Your log and your own music live in this browser. Use **Settings → Back up** to keep a copy or move to another device.

## Run it locally

```bash
git clone https://github.com/AvishJain1/music-practice.git
cd music-practice
npm start   # serves http://localhost:8080 (needs Python 3)
npm test    # runs the logic tests (Node 20+)
```

There is nothing to install or build. If you change a file, bump `VERSION` in `sw.js` so installed copies update.

Fonts are bundled under the SIL Open Font License; the licence texts are in `fonts/`.
