// What the guided tour says. tour.js does the pointing.
export const TOUR = { key: 'ostinato.v1', name: 'Ostinato', when: '#app > *', steps: [
  { on: ['.rig', '#mini'], at: '#/', title: 'The metronome', text: 'It stays with you on every page. Set the speed, or tap it in, then press Start.' },
  { on: ['[data-start=""]'], at: '#/', title: 'Free practice', text: 'Play whatever you like. Ostinato listens and tells you about your notes and timing.' },
  { on: ['[data-new]', '.piece'], at: '#/', title: 'Your pieces', text: 'List what you\'re working on, with a tempo to aim for. Practise starts a timer and keeps the log for you.' },
  { on: ['#shelf', 'main'], at: '#/library', title: 'Library', text: 'Music by grade. Open a piece, press Play, and each note turns green or red as you go.' },
  { on: ['[data-l=add]'], at: '#/library', title: 'Add your own music', text: 'Bring in a MusicXML or ABC file. It stays on this device.' },
  { on: ['.ruds', 'main'], at: '#/drums', title: 'Rudiments', text: 'The 40 patterns every drummer learns. On a keyboard, F is your left hand, J your right and Space the kick.' },
  { on: ['.staffs'], at: '#/drums/random', title: 'Random bars', text: 'Ten fresh bars at the level you choose. Play them and every hit is marked.' },
  { on: ['.delay'], at: '#/drums/random', title: 'If everything sounds late', text: 'Headphones and microphones add a delay, Bluetooth most of all. Press Find it for me and tap along to take it out.' },
  { on: ['.drop'], at: '#/drums/songs', title: 'Your own songs', text: 'Drop in an MP3 or WAV. Ostinato finds the drums in it and turns them into a chart you play along with.' },
  { on: ['[data-ekit]'], at: '#/drums/songs', title: 'Electronic drum kit', text: 'Plug one in by USB and connect it here. Then every pad you hit is marked, in songs and in exercises.' },
  { on: ['main'], at: '#/tuner', title: 'Tuner', text: 'Play one note and it shows how sharp or flat you are.' },
  { on: ['#settings'], at: '#/', title: 'Settings', text: 'Your daily goal, how Ostinato hears you, backups, and this tour.' },
] };
