// Hands the microphone's samples to the page in blocks, each stamped with the audio clock.
registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(512); this.n = 0; }
  process([input]) {
    const c = input[0]; if (!c) return true; if (!this.n) this.t = currentTime;
    this.b.set(c, this.n); this.n += c.length; if (this.n >= 512) { this.port.postMessage({ b: this.b, t: this.t }); this.b = new Float32Array(512); this.n = 0; }
    return true;
  }
});
