// A 90-second score. Pitch landmarks are in Hz; each call is one breath.
const calls = [
  [1.8,  6.7, .123, [104, 121, 142, 147, 146, 140, 118, 105, 92]],
  [10.3, 4.1, .090, [248, 270, 298, 295, 285, 226, 189]],
  [19.4, 6.5, .151, [112, 119, 146, 165, 171, 160, 146, 134, 102]],
  [32.2, 5.3, .146, [180, 201, 219, 222, 238, 217, 182, 141]],
  [40.7, 3.7, .077, [335, 301, 290, 296, 305, 269, 221]],
  [49.8, 7.3, .145, [95, 110, 120, 141, 150, 146, 134, 110, 86]],
  [61.6, 7.2, .168, [100, 107, 109, 111, 123, 146, 149, 147, 141, 124]],
  [71.5, 3.5, .085, [288, 303, 296, 281, 212, 193, 161]],
  [77.3, 7.1, .122, [164, 151, 148, 142, 111, 104, 92, 82, 73]]
];
const TAU = Math.PI * 2;
const unit = x => Math.min(1, Math.max(0, x));
const ease = x => x * x * (3 - 2 * x);
const target = (p, v, t, lag = .055) => p.setTargetAtTime(v, t, lag);

function gain(ctx, to, value = 0) {
  const node = ctx.createGain();
  node.gain.value = value;
  node.connect(to);
  return node;
}

function filter(ctx, to, type, frequency, q = .65) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  node.connect(to);
  return node;
}

// A short reusable stereo noise field, with tiny, irregular water impacts.
// Filtering into the low sea swell and high shower bands happens in Web Audio.
function water(ctx) {
  const rate = 24000;
  const buf = ctx.createBuffer(2, 7 * rate, rate);
  let seed = 9173;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let channel = 0; channel < 2; ++channel) {
    const data = buf.getChannelData(channel);
    for (let i = 0; i < data.length; ++i) data[i] = random() - .5;
    for (let n = 0; n < 670; ++n) {
      const start = Math.floor(random() * (data.length - 720));
      const pitch = TAU * (530 + 3700 * random()) / rate;
      let level = .5 * random() ** 3;
      for (let i = 0; i < 720; ++i) {
        data[start + i] += Math.sin(pitch * i * (1 + .0003 * i)) * level;
        level *= .991;
      }
    }
  }
  return buf;
}

function loop(ctx, buffer, to, rate) {
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.loop = true;
  node.playbackRate.value = rate;
  node.connect(to);
  node.start();
}

function setVector(node, key, vec, now) {
  target(node[key + 'X'], vec[0], now, .023);
  target(node[key + 'Y'], vec[1], now, .023);
  target(node[key + 'Z'], vec[2], now, .023);
}

export class WhaleSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.paused = false;
    this.notes = new Map();
  }

  // Call in the original click or tap, before waiting for an XR session.
  async start() {
    if (this.ctx) return this.resume();
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) throw new Error('Web Audio unavailable');
    const ctx = this.ctx = new Audio({ latencyHint: 'interactive' });
    const ready = ctx.resume();
    this.last = undefined;
    this.origin = null;
    this.eyeOpen = false;
    this.lastUpdate = -1;
    this.paused = false;
    this.master = gain(ctx, ctx.destination);
    const guard = ctx.createDynamicsCompressor();
    guard.threshold.value = -11;
    guard.knee.value = 6;
    guard.ratio.value = 5;
    guard.attack.value = .004;
    guard.release.value = .24;
    guard.connect(this.master);
    const mix = filter(ctx, guard, 'highpass', 35);

    this.voice = ctx.createPanner();
    this.voice.panningModel = 'HRTF';
    this.voice.rolloffFactor = 0; // Distance and head rotation are independent.
    this.voice.connect(mix);
    this.timbre = ctx.createPeriodicWave(
      new Float32Array(8),
      Float32Array.of(0, 1, .38, .21, .12, .055, .044, .021)
    );

    // Different reflection times in the two ears give the calls a long tail.
    const echoes = ctx.createChannelMerger(2);
    echoes.connect(mix);
    for (const [side, seconds] of [.38, .59].entries()) {
      const tap = ctx.createDelay(1);
      tap.delayTime.value = seconds;
      tap.channelCount = 1;
      tap.channelCountMode = 'explicit';
      const low = filter(ctx, tap, 'lowpass', 1250);
      this.voice.connect(gain(ctx, low, .31));
      tap.connect(gain(ctx, low, .44));
      tap.connect(echoes, 0, side);
    }

    this.sea = gain(ctx, mix);
    this.wind = ctx.createStereoPanner();
    this.wind.connect(mix);
    this.rain = gain(ctx, this.wind);
    const texture = this.texture = water(ctx);
    loop(ctx, texture, filter(ctx, this.sea, 'lowpass', 172), .54);
    this.shower = filter(ctx, this.rain, 'lowpass', 3800);
    loop(ctx, texture, filter(ctx, this.shower, 'highpass', 720), 1);

    // A quiet open fifth with a slow acoustic beat under the water.
    this.horizon = gain(ctx, mix);
    for (const [hz, level] of [[73.42, .50], [110, .58], [146.84, .32], [147.03, .18]]) {
      const tone = ctx.createOscillator();
      tone.frequency.value = hz;
      tone.connect(gain(ctx, this.horizon, level));
      tone.start();
    }
    this._level(.35);
    await ready;
  }

  _level(lag) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    target(this.master.gain, this.paused || this.muted ? 0 : .55, ctx.currentTime, lag);
  }

  _note(when, length, volume, pitches, offset = 0) {
    const ctx = this.ctx;
    const tone = ctx.createOscillator();
    const whale = pitches.length > 1;
    if (whale) tone.setPeriodicWave(this.timbre);
    const count = Math.ceil(length * 80) + 1;
    const pitch = new Float32Array(count);
    const levels = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const f = i / (count - 1);
      const x = offset + f * length;
      const p = x / (offset + length);
      if (whale) {
        const k = p * (pitches.length - 1);
        const j = Math.min(pitches.length - 2, Math.floor(k));
        const hz = pitches[j] + (pitches[j + 1] - pitches[j]) * ease(k - j);
        const quiver = Math.sin(x * 26 + 2 * Math.sin(3 * x));
        pitch[i] = hz * (1 + .008 * quiver + .014 * Math.sin(x * 5.2));
        levels[i] = volume * Math.sin(Math.PI * p) ** 1.25 *
          (.92 + .065 * Math.sin(x * 7.1) + .015 * quiver) * unit(f * 24);
      } else {
        pitch[i] = pitches[0];
        levels[i] = volume * (1 - Math.exp(-x * 3.5)) * (1 - p) ** 2;
      }
    }
    levels[0] = levels[count - 1] = 0;
    const gate = gain(ctx, this.voice, 1);
    const amp = gain(ctx, gate);
    tone.connect(amp);
    // Keep the rasp of each breath in the same pitch contour as the voice.
    // The noise source must stop on a seek as well as at the end of the call.
    let breath;
    if (whale) {
      breath = ctx.createBufferSource();
      breath.buffer = this.texture;
      breath.loop = true;
      const throat = filter(ctx, gain(ctx, amp, 1.25), 'bandpass', 600, 2.1);
      throat.frequency.setValueCurveAtTime(pitch.map(hz => 3.6 * hz), when, length);
      breath.connect(throat);
      breath.start(when, offset % this.texture.duration);
      breath.stop(when + length);
    }
    tone.frequency.setValueCurveAtTime(pitch, when, length);
    amp.gain.setValueCurveAtTime(levels, when, length);
    this.notes.set(tone, {gate, breath});
    tone.onended = () => {
      this.notes.delete(tone);
      amp.disconnect();
      gate.disconnect();
      tone.disconnect();
    };
    tone.start(when);
    tone.stop(when + length + .03);
  }

  update({time, rain = 0, wind = 0, eye = 0, listener = [0, 0, 0],
          forward = [0, 0, -1], up = [0, 1, 0]}) {
    const ctx = this.ctx;
    if (!ctx || this.paused || !Number.isFinite(time)) return;
    const now = ctx.currentTime;
    const t = ((time % 90) + 90) % 90;
    const seek = this.last === undefined || t < this.last - .03 || t > this.last + .65;
    if (!seek && now - this.lastUpdate < .022) return;
    this.lastUpdate = now;
    if (seek) {
      for (const [note, {gate, breath}] of this.notes) {
        target(gate.gain, 0, now, .007);
        note.stop(now + .055);
        if (breath) breath.stop(now + .055);
      }
      this.notes.clear();
      this.eyeOpen = false;
    }
    for (const [start, duration, volume, pitches] of calls) {
      const offset = t - start;
      if ((seek || this.last < start) && offset >= 0 && offset < duration - .06) {
        this._note(now, duration - offset, volume, pitches, offset);
      }
    }
    if (eye > .14 && !this.eyeOpen) {
      this.eyeOpen = true;
      for (const [i, hz] of [293.66, 440, 659.25, 880].entries()) {
        this._note(now + i * .42, 6.6 - i * .55, .043 / (i + 1), [hz]);
      }
    }
    if (eye < .03) this.eyeOpen = false;
    this.last = t;

    const end = ease(unit((t - 80) / 10));
    const tide = .32 + .68 * (1 - end) * ease(unit(t / 4));
    const wet = unit(rain) * (1 - end);
    target(this.sea.gain, (.51 + .08 * Math.sin(t * .74)) * tide, now, .22);
    target(this.horizon.gain, (.032 + .012 * Math.sin(t * .32) + .021 * eye) * tide, now, .35);
    target(this.rain.gain, .163 * Math.sqrt(wet) * (1 - .38 * eye), now, .12);
    target(this.shower.frequency, 2850 + 2650 * wet + 1050 * Math.abs(wind), now, .2);
    target(this.wind.pan, .51 * wind, now, .11);

    const ears = ctx.listener;
    if (ears.positionX) {
      setVector(ears, 'position', listener, now);
      setVector(ears, 'forward', forward, now);
      setVector(ears, 'up', up, now);
    } else {
      ears.setPosition(...listener);
      ears.setOrientation(...forward, ...up);
    }
    if (!this.origin) this.origin = [...listener];
    const [ox, oy, oz] = this.origin;
    const angle = -2.36 * (1 - ease(unit(t / 34))) + .31 * Math.sin(t * .16) +
      1.95 * ease(unit((t - 72) / 15));
    const r = 10 - 7.8 * eye;
    const xyz = [ox + r * Math.sin(angle), oy + 2.4 * (1 - eye), oz - r * Math.cos(angle)];
    if (this.voice.positionX) setVector(this.voice, 'position', xyz, now);
    else this.voice.setPosition(...xyz);
  }

  setMuted(value) {
    this.muted = Boolean(value);
    this._level(.027);
  }

  pause() {
    if (!this.ctx || this.paused) return;
    this.paused = true;
    this._level(.018);
    this.timer = setTimeout(() => {
      if (this.paused && this.ctx) this.ctx.suspend().catch(() => {});
    }, 115);
  }

  async resume() {
    clearTimeout(this.timer);
    this.paused = false;
    if (!this.ctx) return;
    this._level(.08);
    await this.ctx.resume();
  }

  dispose() {
    const ctx = this.ctx;
    if (!ctx) return;
    clearTimeout(this.timer);
    this.paused = true;
    this._level(.014);
    this.ctx = null;
    this.notes.clear();
    setTimeout(() => ctx.close().catch(() => {}), 95);
  }
}
