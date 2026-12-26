// Offline support: cache the whole app on install and serve it from the cache.
// Change VERSION whenever a file changes, so installed copies pick up the update.
const VERSION = 'ostinato-fd8a0d46';
const PREFIX = 'ostinato-';
const EXTRAS = `${PREFIX}extras-1a0c6fed`;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css',
  'fonts/bodoni-moda-latin-opsz-italic.woff2',
  'fonts/jost-latin-wght-normal.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/icon.svg',
  'js/app.js',
  'js/audio.js',
  'js/charteditor.js',
  'js/charts.js',
  'js/clock.js',
  'js/dates.js',
  'js/drill.js',
  'js/drumears.js',
  'js/drumnet.js',
  'js/drumroom.js',
  'js/drumsplit.js',
  'js/drumstaff.js',
  'js/ear-worklet.js',
  'js/ear.js',
  'js/edit.js',
  'js/ekit.js',
  'js/follow.js',
  'js/free.js',
  'js/grid.js',
  'js/grooves.js',
  'js/hearsong.js',
  'js/hearworker.js',
  'js/icons.js',
  'js/idb.js',
  'js/inputs.js',
  'js/judge.js',
  'js/judgenet.js',
  'js/kit.js',
  'js/kitsheet.js',
  'js/library.js',
  'js/listen.js',
  'js/listener.js',
  'js/musicxml.js',
  'js/pitch.js',
  'js/play.js',
  'js/practice.js',
  'js/pulse.js',
  'js/pulsenet.js',
  'js/rhythm.js',
  'js/rudiments.js',
  'js/runs.js',
  'js/scales.js',
  'js/score.js',
  'js/secondlook.js',
  'js/shelf.js',
  'js/songs.js',
  'js/splitter.js',
  'js/splitworker.js',
  'js/staff.js',
  'js/steps.js',
  'js/store.js',
  'js/ticker.js',
  'js/tour.js',
  'js/trinity.js',
  'js/ui.js',
  'library/amazing-grace-new-britain.abc',
  'library/arabesque-op-100-no-2.abc',
  'library/aria-from-the-goldberg-variations-bwv-988.abc',
  'library/augustin.abc',
  'library/ex-broken-windows.abc',
  'library/ex-creeping.abc',
  'library/ex-engine-room.abc',
  'library/ex-five-steps.abc',
  'library/ex-four-on-three.abc',
  'library/ex-leaning.abc',
  'library/ex-leaps.abc',
  'library/ex-low-tune.abc',
  'library/ex-octaves.abc',
  'library/ex-offbeat.abc',
  'library/ex-rocking-left.abc',
  'library/ex-scale-in-d.abc',
  'library/ex-sixths.abc',
  'library/ex-skipping-stones.abc',
  'library/ex-slow-waltz.abc',
  'library/ex-three-on-two.abc',
  'library/ex-wide-chords.abc',
  'library/ex-your-turn.abc',
  'library/fuchs.abc',
  'library/fur-elise-woo-59.abc',
  'library/gavotte-from-french-suite-no-5-bwv-816.abc',
  'library/gymnopedie-no-1.abc',
  'library/haenschen-klein.abc',
  'library/impertinence-handel.abc',
  'library/innocence-op-100-no-5.abc',
  'library/invention-no-12-in-a-bwv-783.abc',
  'library/invention-no-4-in-d-minor-bwv-775.abc',
  'library/invention-no-6-in-e-bwv-777.abc',
  'library/invention-no-8-in-f-bwv-779.abc',
  'library/january-op-37a-no-1.abc',
  'library/la-candeur-op-100-no-1.abc',
  'library/little-prelude-in-d-minor-bwv-926.abc',
  'library/little-prelude-in-d-minor-bwv-935.abc',
  'library/maple-leaf-rag-joplin.abc',
  'library/march-of-the-wooden-soldiers-op-39-no-5.abc',
  'library/menuet-in-d.abc',
  'library/menuet-k-2-mozart.abc',
  'library/menuetto-from-the-sonata-in-e-flat-hob-xvi-28.abc',
  'library/menuetto-from-the-sonata-in-g-op-49-no-2.abc',
  'library/minuet-in-g-minor.abc',
  'library/minuet-in-g-petzold.abc',
  'library/musette-in-d-bwv-anh-126.abc',
  'library/of-foreign-lands-and-peoples-op-15-no-1.abc',
  'library/old-french-song-op-39-no-16.abc',
  'library/passepied.abc',
  'library/pastorale-op-100-no-3.abc',
  'library/prelude-in-c-bwv-846.abc',
  'library/prelude-in-c-minor-op-28-no-20.abc',
  'library/prelude-in-e-minor-op-28-no-4.abc',
  'library/schlaf-kindlein.abc',
  'library/sicilienne-op-68-no-11.abc',
  'library/sonata-in-c-minor-k-11.abc',
  'library/sonata-in-g-hob-xvi-27.abc',
  'library/sonatina-in-c-op-20-no-1.abc',
  'library/sonatina-in-c-op-36-no-1.abc',
  'library/tambourin-rameau.abc',
  'library/the-entertainer-joplin.abc',
  'library/theme-from-the-sonata-in-a-k-331.abc',
  'library/waltz-in-b-minor-op-69-no-2.abc',
  'library/waltz-in-d-flat-op-64-no-1.abc',
  'library/winter-ade.abc',
  'library/yankee-doodle.abc',
  'models/conv.wasm',
  'models/listen.bin',
  'models/listen2.bin',
  'vendor/abcjs.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Other apps can share this origin, so only clear this app's own old caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION && k !== EXTRAS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = request.mode === 'navigate' ? await cache.match('index.html') : await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (!request.url.includes('/models/split/')) return fetch(request);
    // Big files that only some people need are kept the first time they're used.
    const extra = await caches.open(EXTRAS); const kept = await extra.match(request);
    if (kept) return kept;
    const res = await fetch(request); if (res.ok) await extra.put(request, res.clone());
    return res;
  })());
});
