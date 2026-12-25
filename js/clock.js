// A steady clock. The browser's audio clock moves in jumps of 10 ms or more, and more over Bluetooth, which is enough to turn a good hit into a late one.
// This compares it with the page's own fine clock over the last couple of seconds and uses the middle of what it finds. Pure logic.
export function createClock({ keep = 2.5, few = 8, jump = 0.06 } = {}) {
  let seen = []; let mid = null; let odd = 0;
  return {
    /** sound: the audio clock now, page: the page's clock now, both in seconds. Returns the audio clock with the jumps taken out. */
    read(sound, page) {
      const gap = sound - page; if (seen.length && page - seen.at(-1)[0] < 0.004) return mid === null ? sound : page + mid;
      // Several readings in a row far from the rest mean the sound really moved: new headphones, or the computer slept.
      odd = mid !== null && Math.abs(gap - mid) > jump ? odd + 1 : 0; if (odd >= 4) { seen = []; mid = null; odd = 0; }
      seen.push([page, gap]); while (page - seen[0][0] > keep) seen.shift(); if (seen.length < few) { mid = null; return sound; }
      const l = seen.map((x) => x[1]).sort((a, b) => a - b); mid = (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2; return page + mid;
    },
    reset() { seen = []; mid = null; odd = 0; },
  };
}
