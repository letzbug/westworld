/* Klang: Klaviersamples, Verstimmung, Saalhall, Mechanik und Geräusche des Saloons. */
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let framed = true; try { framed = self !== top; } catch { /* fremder Rahmen */ }

export class Klang {
  constructor() { this.ready = false; this.live = new Set(); this.tune = .55; this.mech = .5; this.room = .5; this.vol = .85; this.late = 0; this.night = 0; }

  /* muss aus einem Klick heraus laufen */
  open() {
    if (this.ctx) { this.wake(); return; }
    const C = window.AudioContext || window.webkitAudioContext, c = this.ctx = new C({ latencyHint: 'interactive' });
    /* Ein iPhone im Stummmodus schaltet Webseiten-Ton ab, Musikspieler nicht. Also meldet sich die Seite als Spieler an. */
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* hier nicht erlaubt */ }
    this.out = c.createGain(); this.out.gain.value = this.vol;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -5; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .16; lim.knee.value = 4;
    this.meter = c.createAnalyser(); this.meter.fftSize = 512;
    this.out.connect(lim); lim.connect(this.meter);
    if (isIOS && (framed || !navigator.audioSession)) {   // Seite in einer Seite: Ton über einen echten Audio-Player
      const d = c.createMediaStreamDestination(), a = this.box = new Audio(); lim.connect(d); a.srcObject = d.stream; a.playsInline = true; a.play().catch(() => { lim.connect(c.destination); }); this.late = .06;
    } else lim.connect(c.destination);

    const g = v => { const n = c.createGain(); n.gain.value = v; return n; }, f = (type, freq, gain, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.gain.value = gain; if (q) n.Q.value = q; return n; };
    this.piano = g(1); this.eq = [f('lowshelf', 130, 0), f('peaking', 950, 0, .8), f('peaking', 2900, 0, .9), f('highshelf', 7500, 0)];
    this.eq.reduce((a, b) => (a.connect(b), b), this.piano);
    this.glue = c.createDynamicsCompressor(); this.glue.threshold.value = -20; this.glue.ratio.value = 2.2; this.glue.attack.value = .012; this.glue.release.value = .22; this.eq[3].connect(this.glue);
    this.dry = g(.9); this.wet = g(.25); this.pan = c.createStereoPanner ? c.createStereoPanner() : g(1);
    this.glue.connect(this.dry); this.dry.connect(this.pan); this.pan.connect(this.out);
    this.hall = c.createConvolver(); this.hall.buffer = this.makeRoom(); const pre = f('highpass', 180, 0); this.glue.connect(pre); pre.connect(this.hall); this.hall.connect(this.wet); this.wet.connect(this.out);
    this.fx = g(1); this.fx.connect(this.out); const s = g(.35); this.fx.connect(s); s.connect(this.hall);
    this.noise = this.makeNoise(4); this.setTune(this.tune); this.motor(); this.air(); this.wake();
  }
  wake() { if (this.ctx && this.ctx.state !== 'running' && !this.frozen) this.ctx.resume(); if (this.box && this.box.paused) this.box.play().catch(() => {}); }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }
  get heard() { return this.ctx ? this.ctx.currentTime - (this.ctx.outputLatency || .01) - this.late : 0; }

  makeNoise(sec) { const c = this.ctx, b = c.createBuffer(1, sec * c.sampleRate, c.sampleRate), d = b.getChannelData(0); let p = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; p = .97 * p + .03 * w; d[i] = w * .5 + p * 3; } const n = 2000; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); } return b; }
  /* Holzraum, etwa 9 x 7 x 3,5 m: frühe Reflexionen und kurzer, warmer Nachhall */
  makeRoom() {
    const c = this.ctx, sr = c.sampleRate, L = Math.floor(sr * 1.5), b = c.createBuffer(2, L, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < L; i++) { const t = i / sr, k = Math.min(.92, .25 + t * .9), w = (Math.random() * 2 - 1) * Math.exp(-t * 6.9 / .95) * Math.min(1, t / .012); lp = lp * k + w * (1 - k); d[i] = lp * .55; }
      for (const [ms, a] of [[4.1, .5], [7.9, .42], [11.3, .36], [14.2, .33], [19.7, .27], [23.9, .22], [29.3, .2], [36.1, .15], [44.7, .12]]) { const i = Math.floor((ms + (ch ? .9 : -.6) * Math.random()) * sr / 1000), s = Math.random() < .3 ? -1 : 1; for (let j = 0; j < 14; j++) d[i + j] += a * s * Math.exp(-j / 4) * .42; }
    }
    return b;
  }
  async load(files, map) {
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new C(1, 44100, 44100); this.map = {};
    for (const k of ['leise', 'laut']) {
      const b = await new Promise((ok, no) => { const p = c.decodeAudioData(files[k], ok, no); if (p && p.catch) p.catch(no); });
      const d = b.getChannelData(0); let at = 0, m = 0; for (let i = 0; i < b.sampleRate * .19; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); at = i; }   // Markierung am Anfang gleicht den MP3-Versatz aus
      this.map[k] = { b, off: at / b.sampleRate - .1, idx: map[k].idx, g: 1 / map[k].gain };
    }
    this.ready = true;
  }
  setTune(v) {
    this.tune = v; if (!this.ctx) return; const t = this.now, s = (n, x) => n.gain.setTargetAtTime(x, t, .08);
    s(this.eq[0], -7 * v + 1); s(this.eq[1], 5.5 * v); s(this.eq[2], 6 * v); s(this.eq[3], -5 * v + 1);
  }
  setVol(v) { this.vol = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.now, .05); }
  setMech(v) { this.mech = v; if (this.ctx) this.pump && this.mechG.gain.setTargetAtTime(this.running ? v : 0, this.now, .2); }
  setRoom(v) { this.room = v; }
  /* Hörposition folgt der Kamera */
  listen(dist, side) { if (!this.ctx) return; const t = this.now, far = clamp((dist - .5) / 4.5, 0, 1); this.wet.gain.setTargetAtTime((.10 + .62 * far) * this.room * 1.7, t, .15); this.dry.gain.setTargetAtTime(1.02 - .42 * far, t, .15); if (this.pan.pan) this.pan.pan.setTargetAtTime(clamp(side, -.7, .7), t, .15); this.fx.gain.setTargetAtTime(1.15 - .6 * far, t, .2); }

  /* ein Ton: Beginn t, Ende off (Sekunden der Audio-Uhr) */
  note(p, vel, t, off) {
    if (!this.ready) return null; const c = this.ctx, k = vel < 62 ? 'leise' : 'laut', m = this.map[k]; let best = m.idx[0]; for (const e of m.idx) if (Math.abs(e[0] - p) < Math.abs(best[0] - p)) best = e;
    const u = ((p * 7919) % 17) / 17 - .5, w = ((p * 104729) % 23) / 23 - .5, v = this.tune, ref = k === 'laut' ? 82 : 46, amp = m.g * Math.pow(vel / ref, 1.35) * 1.5, damp = p > 90 ? 1.2 : p < 40 ? .16 : .085, src = [];
    const env = c.createGain(); env.gain.setValueAtTime(amp, t); if (off) { env.gain.setValueAtTime(amp, Math.max(t + .02, off)); env.gain.setTargetAtTime(0, Math.max(t + .02, off), damp); } env.connect(this.piano);
    const voices = v < .04 ? [[0, 0, 1]] : [[-3.2 * v + u * 9 * v, -.28, .62], [5.8 * v + w * 13 * v, .3, .56]];
    for (const [ct, pn, a] of voices) {
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = m.b; s.playbackRate.value = Math.pow(2, (p - best[0] + ct / 100) / 12); g.gain.value = a; s.connect(g);
      if (c.createStereoPanner) { const q = c.createStereoPanner(); q.pan.value = clamp(pn * v + (p - 64) / 90, -1, 1); g.connect(q); q.connect(env); } else g.connect(env);
      s.start(t, Math.max(0, best[1] + m.off), best[2]); if (off) s.stop(off + damp * 9); src.push(s);
    }
    if (this.mech > .02) { const s = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; h.type = 'bandpass'; h.frequency.value = 2100 + p * 18; h.Q.value = 1.4; const a = .035 * this.mech * (.4 + vel / 110); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.0001, t + .028); s.connect(h); h.connect(g); g.connect(this.fx); s.start(t, Math.random() * 3, .04); }
    const o = { env, src, t, off, amp, damp }; this.live.add(o); src[0].onended = () => { this.live.delete(o); try { env.disconnect(); } catch { /* schon weg */ } }; return o;
  }
  release(o, t = this.now) { if (!o) return; try { o.env.gain.cancelScheduledValues(t); o.env.gain.setTargetAtTime(0, t, o.damp); for (const s of o.src) s.stop(t + o.damp * 9); } catch { /* schon beendet */ } }
  hush() { const t = this.now; for (const o of this.live) { if (o.t > t) { for (const s of o.src) try { s.stop(0); } catch { /* egal */ } o.env.gain.cancelScheduledValues(0); o.env.gain.value = 0; } else this.release(o, t); } }

  /* Balg, Luftmotor, Papier */
  motor() {
    const c = this.ctx, g = this.mechG = c.createGain(); g.gain.value = 0; g.connect(this.fx); this.pump = true;
    const loop = (type, f, q, a) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), v = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.value = a; s.connect(b); b.connect(v); v.connect(g); s.start(0, Math.random() * 3); return v; };
    const lfo = (hz, depth, to, type = 'sine') => { const o = c.createOscillator(), d = c.createGain(); o.type = type; o.frequency.value = hz; d.gain.value = depth; o.connect(d); d.connect(to.gain); o.start(); };
    const a = loop('bandpass', 320, .7, .016); lfo(1.5, .012, a); const b = loop('bandpass', 1500, 1.8, .003); lfo(9, .003, b, 'triangle'); loop('highpass', 5200, .5, .0016);
  }
  run(on) { this.running = on; if (this.ctx) this.mechG.gain.setTargetAtTime(on ? this.mech : 0, this.now, on ? .25 : .5); }
  /* Wind am Tag, Grillen in der Nacht */
  air() {
    const c = this.ctx, mk = () => { const g = c.createGain(); g.gain.value = 0; g.connect(this.out); return g; };
    const w = this.windG = mk(), s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = 420; b.Q.value = 1.6; s.connect(b); b.connect(w); s.start(); this.windF = b;
    const cr = this.crickG = mk();
    for (const [f, r, p] of [[4350, 17, -.7], [4720, 14.5, .65], [4040, 19, .1]]) { const o = c.createOscillator(), am = c.createGain(), l = c.createOscillator(), d = c.createGain(), slow = c.createOscillator(), sd = c.createGain(), chirp = c.createGain(); o.frequency.value = f; am.gain.value = .5; l.type = 'square'; l.frequency.value = r; d.gain.value = .5; l.connect(d); d.connect(am.gain); chirp.gain.value = .5; slow.type = 'sine'; slow.frequency.value = rnd(.5, .9); sd.gain.value = .5; slow.connect(sd); sd.connect(chirp.gain); o.connect(am); am.connect(chirp); let n = chirp; if (c.createStereoPanner) { n = c.createStereoPanner(); n.pan.value = p; chirp.connect(n); } n.connect(cr); o.start(); l.start(); slow.start(); }
    this.ambient();
  }
  ambient() { if (!this.ctx) return; const t = this.now, n = this.night; this.windG.gain.setTargetAtTime(rnd(.006, .03) * (1 - .6 * n) * this.mechAir(), t, 2.4); this.windF.frequency.setTargetAtTime(rnd(260, 620), t, 2.8); this.crickG.gain.setTargetAtTime(.0035 * n * this.mechAir(), t, 1.5); }
  mechAir() { return .4 + this.room * 1.2; }

  hit(f0, dec, amp, parts, noise = .3, dest = this.fx) {   // kleine Klänge: Münze, Glas, Spucknapf
    if (!this.ctx) return; const c = this.ctx, t = this.now + .005; for (const [r, a] of parts) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f0 * r; g.gain.setValueAtTime(amp * a, t); g.gain.exponentialRampToValueAtTime(.00005, t + dec / Math.sqrt(r)); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dec); }
    if (noise) { const s = c.createBufferSource(), g = c.createGain(), h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 1800; s.buffer = this.noise; g.gain.setValueAtTime(amp * noise, t); g.gain.exponentialRampToValueAtTime(.0001, t + .03); s.connect(h); h.connect(g); g.connect(dest); s.start(t, Math.random() * 3, .05); }
  }
  coin() { this.hit(3950, .5, .10, [[1, 1], [1.47, .6], [2.09, .35], [2.56, .2]], .6); setTimeout(() => this.hit(2100, .12, .10, [[1, .6], [1.9, .3]], 1.5), 170); setTimeout(() => this.hit(3300, .3, .06, [[1, 1], [1.51, .5]], 1), 320); setTimeout(() => this.clunk(), 430); }
  clunk() { this.hit(130, .16, .30, [[1, 1], [2.3, .4]], .7); }
  glass() { this.hit(2350, .9, .07, [[1, 1], [2.32, .5], [4.25, .22]], .4); }
  spit() { this.hit(610, 1.6, .12, [[1, 1], [2.41, .6], [3.9, .4], [5.6, .25]], .5); }
  thud() { this.hit(92, .22, .3, [[1, 1], [1.7, .5]], .5); }
  creak() { if (!this.ctx) return; const c = this.ctx, t = this.now, o = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(), d = rnd(.35, .8); o.type = 'sawtooth'; o.frequency.setValueAtTime(rnd(42, 60), t); o.frequency.linearRampToValueAtTime(rnd(70, 105), t + d * .6); o.frequency.linearRampToValueAtTime(rnd(45, 65), t + d); b.type = 'bandpass'; b.frequency.value = rnd(700, 1300); b.Q.value = 7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.022 * this.mechAir(), t + d * .3); g.gain.linearRampToValueAtTime(0, t + d); o.connect(b); b.connect(g); g.connect(this.fx); o.start(t); o.stop(t + d); }
  buzz(on, pan = 0) {
    if (!this.ctx) return; const c = this.ctx, t = this.now; if (!this.fly) { const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), b = c.createBiquadFilter(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); o.type = 'sawtooth'; o2.type = 'sawtooth'; o.frequency.value = 176; o2.frequency.value = 183; b.type = 'bandpass'; b.frequency.value = 520; b.Q.value = .8; g.gain.value = 0; o.connect(b); o2.connect(b); b.connect(g); g.connect(p); p.connect(this.out); o.start(); o2.start(); this.fly = { o, o2, g, p }; }
    const f = this.fly; f.g.gain.setTargetAtTime(on ? .012 : 0, t, .06); f.o.frequency.setTargetAtTime(rnd(165, 200), t, .1); f.o2.frequency.setTargetAtTime(rnd(168, 206), t, .1); if (f.p.pan) f.p.pan.setTargetAtTime(clamp(pan, -.9, .9), t, .05);
  }
  rewind(sec) { if (!this.ctx) return; const c = this.ctx, t = this.now, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = 1.5; b.frequency.setValueAtTime(500, t); b.frequency.linearRampToValueAtTime(2300, t + sec * .7); b.frequency.linearRampToValueAtTime(700, t + sec); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05 * (.3 + this.mech), t + .25); g.gain.setValueAtTime(.05 * (.3 + this.mech), t + sec - .2); g.gain.linearRampToValueAtTime(0, t + sec); s.connect(b); b.connect(g); g.connect(this.fx); s.start(t); s.stop(t + sec + .05); }
  freeze(on) { this.frozen = on; if (!this.ctx) return; if (on) this.ctx.suspend(); else this.wake(); }
}

/* MIDI-Datei lesen: Tempowechsel, Pedal, Spuren */
export function readMidi(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf); let o = 0;
  const tag = () => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  if (u8.length > 20 && tag() === 'RIFF') { while (o < u8.length - 4 && tag() !== 'MThd') o++; }
  if (u8.length < 14 || tag() !== 'MThd') throw new Error('Das ist keine MIDI-Datei.');
  const hl = d.getUint32(o + 4), nt = d.getUint16(o + 10), div = d.getUint16(o + 12); o += 8 + hl;
  const tempo = [], tracks = []; let seq = 0;
  for (let i = 0; i < nt && o + 8 <= u8.length; i++) {
    const id = tag(), len = d.getUint32(o + 4); o += 8; const end = Math.min(u8.length, o + len); if (id !== 'MTrk') { o = end; i--; continue; }
    let t = 0, st = 0, name = ''; const ch = {};
    const vl = () => { let v = 0, b; do { b = u8[o++]; v = v << 7 | b & 127; } while (b & 128 && o < end); return v; };
    while (o < end) {
      t += vl(); let b = u8[o]; if (b & 128) { o++; if (b < 0xf0) st = b; } else b = st;
      if (b === 0xff) { const ty = u8[o++], l = vl(); if (ty === 0x51 && l === 3) tempo.push([t, u8[o] << 16 | u8[o + 1] << 8 | u8[o + 2]]); if (ty === 3 && !name) name = new TextDecoder().decode(u8.subarray(o, o + l)).trim(); o += l; }
      else if (b === 0xf0 || b === 0xf7) o += vl();
      else {
        const k = b >> 4, c = b & 15, x = u8[o++], y = k === 12 || k === 13 ? 0 : u8[o++], C = ch[c] ||= { ch: c, on: {}, n: [], ped: [], down: null, prog: null };
        if (k === 9 && y) (C.on[x] ||= []).push([t, y]); else if (k === 8 || k === 9) { const a = C.on[x] && C.on[x].shift(); if (a) C.n.push([a[0], t, x, a[1]]); }
        else if (k === 11 && x === 64) { if (y >= 64 && C.down === null) C.down = t; else if (y < 64 && C.down !== null) { C.ped.push([C.down, t]); C.down = null; } }
        else if (k === 12 && C.prog === null) C.prog = x;
      }
    }
    o = end; for (const c of Object.values(ch)) { if (c.down !== null) c.ped.push([c.down, t]); if (c.n.length) tracks.push({ id: seq++, name, ch: c.ch, prog: c.prog, n: c.n, ped: c.ped, drum: c.ch === 9 }); }
  }
  if (!tracks.length) throw new Error('In dieser Datei stehen keine Noten.');
  tempo.sort((a, b) => a[0] - b[0]); if (!tempo.length || tempo[0][0] > 0) tempo.unshift([0, 500000]);
  let ms; if (div & 0x8000) { const fps = 256 - (div >> 8), k = 1000 / (fps * (div & 255)); ms = t => t * k; }
  else { const acc = [0]; for (let i = 1; i < tempo.length; i++) acc[i] = acc[i - 1] + (tempo[i][0] - tempo[i - 1][0]) * tempo[i - 1][1] / div / 1000; ms = t => { let a = 0, b = tempo.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (tempo[m][0] <= t) a = m; else b = m - 1; } return acc[a] + (t - tempo[a][0]) * tempo[a][1] / div / 1000; }; }
  for (const t of tracks) { t.n = t.n.map(([a, b, p, v]) => [ms(a), Math.max(30, ms(b) - ms(a)), p, v]); t.ped = t.ped.map(([a, b]) => [ms(a), ms(b)]); }
  return tracks;
}
/* gewählte Spuren zu einer Rolle: in 88 Tasten falten, Dopplungen und Überlappungen bereinigen, Vorlauf kürzen */
export function punch(tracks) {
  let n = []; for (const t of tracks) for (const [a, d, p, v] of t.n) { let q = p; while (q < 21) q += 12; while (q > 108) q -= 12; n.push([a, d, q, v]); }
  n.sort((a, b) => a[0] - b[0] || a[2] - b[2]); const last = {}, out = [];
  for (const x of n) { const l = last[x[2]]; if (l) { if (x[0] - l[0] < 28) { l[1] = Math.max(l[1], x[1]); l[3] = Math.max(l[3], x[3]); continue; } if (l[0] + l[1] > x[0] - 42) l[1] = Math.max(26, x[0] - 42 - l[0]); } last[x[2]] = x; out.push(x); }
  if (!out.length) return null; const t0 = out[0][0], vm = Math.max(...out.map(x => x[3])), k = vm < 70 ? 96 / vm : 1, flat = [];
  for (const [a, d, p, v] of out) flat.push(Math.round(a - t0), Math.round(d), p, Math.round(clamp(v * k, 18, 118)));
  const ped = []; for (const [a, b] of tracks.flatMap(t => t.ped).sort((a, b) => a[0] - b[0])) { const l = ped[ped.length - 1]; if (l && a <= l[1] + 5) l[1] = Math.max(l[1], b); else ped.push([a, b]); }
  return { n: flat, ped: ped.map(([a, b]) => [Math.max(0, Math.round(a - t0)), Math.round(b - t0)]).filter(x => x[1] > 0) };
}
