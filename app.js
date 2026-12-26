/* Bedienung: Rollenregal, Abspielen, Stanzmaschine, Kamera, Regler. */
import { Klang, readMidi, punch } from './klang.js';
import { Saloon, SPEED, LEAD, SHOTS } from './saloon.js';
const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wait = ms => new Promise(r => setTimeout(r, ms));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };
const set = Object.assign({ tempo: .5, tune: .55, mech: .5, room: .5, vol: .85, night: false }, store.get('saloon.regler', {}));
const klang = new Klang(), saloon = new Saloon($('c'), k => holes(k * .8));
let rolls = [], cur = 0, st = 'aus', started = false, frozen = false, rewindT = null, panel = null, lastMove = performance.now();
const rate = () => Math.pow(2, (set.tempo - .5) * 2);
const NOTE = { played: null, by: new Map() };

/* ---- Abspielen: alles hängt an der Audio-Uhr ---- */
const P = { ms: -LEAD * 1000, t0: 0, r: 1, i: 0, vi: 0, pi: 0, on: new Float32Array(88).fill(-1e9), off: new Float32Array(88).fill(-1e9), vel: new Float32Array(88) };
const song = () => rolls[cur];
const msAt = t => st === 'an' ? P.ms + (t - P.t0) * 1000 * P.r : P.ms;
const first = (n, ms) => { let a = 0, b = n.length / 4; while (a < b) { const m = a + b >> 1; if (n[m * 4] < ms) a = m + 1; else b = m; } return a; };
function anchor(ms) { P.ms = ms; P.t0 = klang.now + .04; P.r = rate(); }
function jump(ms) { const s = song(); klang.hush(); P.i = P.vi = first(s.n, ms); P.on.fill(-1e9); P.off.fill(-1e9); anchor(ms); }
function schedule() {
  if (st !== 'an' || !klang.ready || frozen) return; const s = song(), n = s.n, ahead = document.hidden ? 1.7 : .17, lim = msAt(klang.now + ahead);
  while (P.i * 4 < n.length && n[P.i * 4] <= lim) { const o = P.i * 4, t = P.t0 + (n[o] - P.ms) / 1000 / P.r; let e = n[o] + n[o + 1]; const pd = s.ped; if (pd.length) { let a = 0, b = pd.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (pd[m][0] <= e) a = m; else b = m - 1; } if (pd[a][0] <= e && pd[a][1] > e) e = pd[a][1]; } if (t > klang.now - .05) klang.note(n[o + 2], n[o + 3], Math.max(t, klang.now + .002), P.t0 + (e - P.ms) / 1000 / P.r); P.i++; }
  if (msAt(klang.now) > s.len + 1600) finish();
}
setInterval(schedule, 45);
async function finish() { st = 'ende'; P.ms = song().len + 1600; klang.run(false); ui(); await wait(700); if (st !== 'ende') return; await rewind(); play((cur + 1) % rolls.length); }
function rewind() { return new Promise(ok => { const from = st === 'an' ? msAt(klang.now) : P.ms, d = clamp((from + LEAD * 1000) / 60000, .5, 2.6); st = 'zurueck'; klang.run(false); klang.hush(); klang.rewind(d); const w = rewindT = { from, d, t: performance.now(), ok }; setTimeout(() => { if (rewindT === w) { rewindT = null; P.ms = -LEAD * 1000; st = 'aus'; ok(); } }, d * 1000 + 400); ui(); }); }
async function play(i) {   // Rolle i einlegen und spielen
  if (frozen) freeze(false); const token = play.n = (play.n || 0) + 1; close(); if (started && (st === 'an' || P.ms > -LEAD * 1000 + 50) && st !== 'zurueck') await rewind(); if (token !== play.n) return; insert(i); if (!started) return; klang.wake(); jump(-LEAD * 1000); st = 'an'; klang.run(true); ui();
}
function insert(i) { cur = i; const s = song(); saloon.setRoll(s, s.title, s.sub, s.no); st = 'aus'; P.ms = -LEAD * 1000; P.i = P.vi = 0; P.on.fill(-1e9); P.off.fill(-1e9); drawStrip(true); ui(); store.set('saloon.letzte', s.id); }
function toggle() { if (!started) return; if (frozen) return freeze(false); if (st === 'an') { P.ms = msAt(klang.now); st = 'pause'; klang.hush(); klang.run(false); } else if (st === 'pause' || st === 'aus') { klang.wake(); jump(P.ms); st = 'an'; klang.run(true); } ui(); }
function freeze(on) { if (!started || on === frozen) return; frozen = on; klang.freeze(on); $('b-eis').setAttribute('aria-pressed', on); if (on) say('Alles steht still. Nur du nicht.'); ui(); }

/* ---- Bild ---- */
const S = { down: new Float32Array(88), ham: new Float32Array(88), lever: [.5, .5, .5], creak: () => started && !frozen && klang.creak(), buzz: (a, p) => { if (started) klang.buzz(a, p); }, listen: (d, s) => klang.listen(d, s) };
let last = 0, slow = 0, fast = 0, fps = [];
function loop(now) {
  requestAnimationFrame(loop); if (!last) { last = now; return; } const dt = (now - last) / 1000; last = now; let ms = msAt(st === 'an' ? klang.heard : 0);
  if (rewindT) { const k = Math.min(1, (now - rewindT.t) / 1000 / rewindT.d), e = k * k * (3 - 2 * k); ms = rewindT.from + (-LEAD * 1000 - rewindT.from) * e; P.ms = ms; if (k >= 1) { const ok = rewindT.ok; rewindT = null; st = 'aus'; ok(); } }
  const s = song(), n = s.n, live = st === 'an';
  if (live && !frozen) { while (P.vi * 4 < n.length && n[P.vi * 4] <= ms + 55 * P.r) { const o = P.vi * 4, k = n[o + 2] - 21; if (P.on[k] <= ms) { /* neuer Anschlag */ } P.on[k] = n[o]; P.off[k] = n[o] + n[o + 1]; P.vel[k] = n[o + 3]; P.vi++; } }
  if (!frozen) for (let k = 0; k < 88; k++) { let d = 0, h = 0; if (live) { const a = P.on[k], b = P.off[k]; if (ms >= a - 8 && ms < b) d = 1; if (ms < a && ms > a - 55) h = clamp(1 - (a - ms) / 45, 0, 1); else if (ms >= a && ms < b) h = ms - a < 34 ? 1 : .34; else if (ms >= b && ms - a < 40) h = 1; } const m = NOTE.by.get(k); if (m) { d = 1; h = now - m.t < 40 ? 1 : .34; } S.down[k] = d; S.ham[k] = h; }
  S.pos = ms / 1000 * SPEED; S.running = live; S.started = started; S.frozen = frozen; S.lever[0] = set.tempo; S.lever[1] = set.tune; S.lever[2] = set.vol; S.ped = live && s.ped.some(p => ms >= p[0] && ms <= p[1]);
  saloon.frame(dt, S); hover(now); if (live || rewindT) drawStrip(false, ms); const quiet = started && saloon.film && !panel && !frozen && now - lastMove > 4200 && (st === 'an'); document.body.classList.toggle('quiet', quiet);
  /* Auflösung an die Grafikkarte anpassen */
  if (dt < .2) { fps.push(dt); if (fps.length >= 50) { const a = fps.sort((x, y) => x - y)[25]; fps = []; if (a > 1 / 38) { if (++slow > 1 && saloon.scale > .5) { saloon.scale = Math.max(.5, saloon.scale * .82); saloon.resize(); slow = 0; fast = 0; loop.down = now; } } else { slow = 0; if (a < 1 / 55 && saloon.scale < 1 && now - (loop.down || 0) > 25000) { saloon.scale = Math.min(1, saloon.scale * 1.12); saloon.resize(); loop.down = now; } } } }
}

/* ---- Oberfläche ---- */
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ICON = { an: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>', aus: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 3.500v17l14-8.500z"/></svg>' };
function ui() { const s = song(); $('ti').textContent = s.title; $('su').textContent = s.sub; const on = st === 'an' && !frozen; $('play').innerHTML = ICON[on || st === 'zurueck' || st === 'ende' ? 'an' : 'aus']; $('play').setAttribute('aria-label', on ? 'Pause' : 'Weiterspielen'); for (const b of document.querySelectorAll('.roll')) b.classList.toggle('on', +b.dataset.i === cur); }
let stripBase; const strip = $('strip');
function drawStrip(fresh, ms = P.ms) {
  const d = Math.min(2, devicePixelRatio || 1), w = strip.clientWidth, h = strip.clientHeight; if (!w) return; const s = song(), x = strip.getContext('2d');
  if (fresh || !stripBase || stripBase.width !== Math.round(w * d)) { strip.width = Math.round(w * d); strip.height = Math.round(h * d); stripBase = document.createElement('canvas'); stripBase.width = strip.width; stripBase.height = strip.height; const q = stripBase.getContext('2d'); q.fillStyle = '#33180f'; const n = s.n; let lo = 108, hi = 21; for (let i = 0; i < n.length; i += 4) { lo = Math.min(lo, n[i + 2]); hi = Math.max(hi, n[i + 2]); } for (let i = 0; i < n.length; i += 4) q.fillRect(n[i] / s.len * strip.width, (1 - (n[i + 2] - lo + 1) / (hi - lo + 2)) * strip.height, Math.max(1, n[i + 1] / s.len * strip.width * .8), Math.max(1, d * .9)); }
  x.clearRect(0, 0, strip.width, strip.height); const k = clamp(ms / s.len, 0, 1) * strip.width; x.globalAlpha = .38; x.drawImage(stripBase, 0, 0); x.globalAlpha = 1; if (k > 1) x.drawImage(stripBase, 0, 0, k, strip.height, 0, 0, k, strip.height); x.fillStyle = '#8a2a1d'; x.fillRect(k - d, 0, 2 * d, strip.height); $('tm').textContent = `${mmss(Math.min(Math.max(0, ms), s.len) / rate())} / ${mmss(s.len / rate())}`;
}
strip.addEventListener('pointerdown', e => { if (!started || rewindT) return; const seek = ev => { const r = strip.getBoundingClientRect(), ms = clamp((ev.clientX - r.left) / r.width, 0, .995) * song().len; if (frozen) freeze(false); jump(ms); if (st === 'aus') st = 'pause'; drawStrip(false, ms); }; seek(e); strip.setPointerCapture(e.pointerId); strip.onpointermove = seek; strip.onpointerup = strip.onpointercancel = () => { strip.onpointermove = null; ui(); }; });
new ResizeObserver(() => rolls.length && drawStrip(true, msAt(klang.now))).observe(strip);
function open(id) { const was = panel; close(); if (was === id) return; panel = id; $('p-' + id).hidden = false; $('b-' + id)?.setAttribute('aria-expanded', true); if (id === 'rollen') list(); if (id === 'kamera') shots(); }
function close() { if (!panel) return; $('p-' + panel).hidden = true; $('b-' + panel)?.setAttribute('aria-expanded', false); panel = null; }
for (const b of ['rollen', 'kamera', 'klang']) $('b-' + b).onclick = () => open(b); for (const x of document.querySelectorAll('.x')) x.onclick = close;
function list() {
  const L = $('list'); L.textContent = ''; $('sichern').hidden = !rolls.some(s => s.own); rolls.forEach((s, i) => { const b = document.createElement('button'); b.className = 'roll'; b.dataset.i = i; const no = document.createElement('b'), t = document.createElement('span'), n = document.createElement('strong'), d = document.createElement('i'); no.textContent = s.no || '★'; n.textContent = s.title; t.append(n, s.own ? 'Selbst gestanzt' : s.id === 'staub' ? s.info : `${s.comp}, ${s.year}. ${s.info}`); d.textContent = mmss(s.len); b.append(no, t, d); b.onclick = () => play(i); if (!s.own) L.append(b); else { const w = document.createElement('div'); w.className = 'wrap'; const x = document.createElement('button'); x.className = 'del'; x.textContent = '×'; x.setAttribute('aria-label', `${s.title} aus dem Regal nehmen`); x.onclick = () => { if (i === cur) return say('Diese Rolle liegt gerade im Klavier.'); rolls.splice(i, 1); if (cur > i) cur--; save(); list(); ui(); }; w.append(b, x); L.append(w); } }); ui();
}
const NAMES = { saloon: 'Saloon', klavier: 'Klavier', tasten: 'Tasten', rolle: 'Notenrolle', mechanik: 'Hämmer', pokertisch: 'Pokertisch', theke: 'Von der Theke', pedale: 'Tretwerk' };
function shots() { const B = $('shots'); B.textContent = ''; const mk = (t, on, fn, c) => { const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', on); if (c) b.className = c; b.onclick = fn; B.append(b); }; mk('Filmkamera: fährt und schneidet von allein', saloon.film, () => { saloon.setFilm(!saloon.film); }, 'film'); for (const k in NAMES) mk(NAMES[k], !saloon.film && saloon.cur === k, () => { saloon.go(k); if (innerWidth < 941) close(); }); }
saloon.onView = () => { if (panel === 'kamera') shots(); };
const REG = [['tempo', 'Tempo', 'gemächlich', 'halsbrecherisch', () => { if (st === 'an') { anchor(msAt(klang.now)); P.i = Math.max(P.i, first(song().n, P.ms)); } drawStrip(false, msAt(klang.now)); }], ['tune', 'Stimmung', 'frisch gestimmt', 'zuletzt 1887', v => klang.setTune(v)], ['mech', 'Mechanik', 'lautlos', 'es klappert', v => klang.setMech(v)], ['room', 'Raum', 'trocken', 'leerer Saal', v => klang.setRoom(v)], ['vol', 'Lautstärke', 'leise', 'laut', v => klang.setVol(v)]];
for (const [k, n, a, b, fn] of REG) { const d = document.createElement('div'); d.className = 'reg'; d.innerHTML = `<label for="r-${k}">${n}</label><input type="range" id="r-${k}" min="0" max="1" step="0.01"><div><span>${a}</span><span>${b}</span></div>`; $('regs').append(d); const r = d.querySelector('input'); r.value = set[k]; r.oninput = () => { if (k === 'tempo' && st === 'an') P.ms = msAt(klang.now), P.t0 = klang.now; set[k] = +r.value; if (k === 'tempo') { if (Math.abs(set.tempo - .5) < .035) set.tempo = .5; P.r = rate(); } fn(set[k]); store.set('saloon.regler', set); }; if (k !== 'tempo') klang[k] = set[k]; }
function night(on) { set.night = on; saloon.nightT = on ? 1 : 0; klang.night = on ? 1 : 0; klang.ctx && klang.ambient(); $('b-nacht').setAttribute('aria-pressed', on); store.set('saloon.regler', set); }
$('b-nacht').onclick = () => { night(!set.night); if (started) klang.clunk(); }; $('b-eis').onclick = () => freeze(!frozen); $('play').onclick = toggle;
$('b-voll').hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
$('b-voll').onclick = async () => { try { if (document.fullscreenElement || document.webkitFullscreenElement) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement); } catch { say('Vollbild ist hier nicht möglich.'); } }; document.addEventListener('fullscreenchange', () => $('b-voll').setAttribute('aria-pressed', !!document.fullscreenElement));
let tt; function say(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); }
for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { lastMove = performance.now(); if (started) klang.wake(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && started) klang.wake(); });
addEventListener('keydown', e => { if (/INPUT/.test(e.target.tagName) && e.target.type !== 'range') return; if (!started) return; const k = e.key.toLowerCase(); if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } else if (k === 'escape') close(); else if (k === 'f') freeze(!frozen); else if (k === 'n') night(!set.night); else if (k === 'k') saloon.setFilm(!saloon.film); else if (/^[1-8]$/.test(k)) saloon.go(Object.keys(NAMES)[k - 1]); else if (e.target.type !== 'range' && k === 'arrowright') play((cur + 1) % rolls.length); else if (e.target.type !== 'range' && k === 'arrowleft') play((cur + rolls.length - 1) % rolls.length); });

/* Dinge im Raum anfassen */
const TIP = { taste: () => 'Spiel ruhig mit', schachtel: i => `Einlegen: ${rolls[i]?.title}`, muenze: () => 'Nickel einwerfen', rolle: () => 'Notenrolle ansehen', mechanik: () => 'Hämmer ansehen', spucknapf: () => 'Lieber nicht', glas: () => 'Cheers', tuer: () => 'Schwingtür', uhr: () => 'Geht genau. Als Einziges hier.', pokertisch: () => 'Asse und Achten', theke: () => 'Zur Theke', schild: () => 'Hausordnung' };
let ht = 0; function hover(now) { if (now - ht < 70) return; ht = now; const h = saloon.hover, tip = $('tip'); const p = started && h && !document.body.classList.contains('quiet') ? saloon.pick(...h) : null; $('c').classList.toggle('hit', !!p); tip.classList.toggle('on', !!p); if (p) { tip.textContent = TIP[p.k](p.v); tip.style.left = clamp(h[0] + 14, 8, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = h[1] + 18 + 'px'; } }
let asleep = false;
saloon.onPick = (k, v) => { if (!started || asleep) return; if (panel) return close(); if (frozen && k !== 'rolle' && k !== 'mechanik') return say('Eingefroren. Hier bewegt sich nichts.'); if (k === 'schachtel') play(v); else if (k === 'muenze') { saloon.throwCoin().then(() => { klang.coin(); play((cur + 1) % rolls.length); }); } else if (k === 'spucknapf') klang.spit(); else if (k === 'glas') klang.glass(); else if (k === 'tuer') { saloon.push(); klang.creak(); klang.thud(); } else if (k in SHOTS) saloon.go(k); };
saloon.onDown = e => { asleep = document.body.classList.contains('quiet'); if (!started || frozen || asleep) return; const p = saloon.pick(e.clientX, e.clientY); if (p?.k !== 'taste') return; const k = p.v - 21, o = klang.note(p.v, 84, klang.now + .004, 0); NOTE.by.set(k, { t: performance.now() }); saloon.shoo(); const up = () => { klang.release(o); NOTE.by.delete(k); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); };

/* ---- Stanzmaschine ---- */
const FAM = ['Klavier', 'Glocken', 'Orgel', 'Gitarre', 'Bass', 'Streicher', 'Ensemble', 'Blechbläser', 'Rohrblatt', 'Flöte', 'Synth-Melodie', 'Synth-Fläche', 'Effekt', 'Ethno', 'Schlagwerk', 'Geräusch']; let tr = [];
async function midi(f) { try { if (f.size > 6e6) throw new Error('Diese Datei ist zu groß für eine Notenrolle.'); const all = readMidi(await f.arrayBuffer()); tr = all.filter(t => !t.drum); if (!tr.length) throw new Error('Hier stehen nur Schlagzeugspuren. Das Klavier weigert sich.'); close(); panel = 'stanze'; $('p-stanze').hidden = false; $('name').value = f.name.replace(/\.(mid|midi|kar)$/i, '').replace(/[_-]+/g, ' ').trim(); const B = $('tracks'); B.textContent = ''; tr.forEach((t, i) => { const l = document.createElement('label'), c = document.createElement('input'), n = document.createElement('small'); c.type = 'checkbox'; c.checked = true; c.id = 'tr-' + i; c.dataset.i = i; n.textContent = `${t.n.length} Noten`; l.append(c, `${t.name.replace(/[:\s]+$/, '') || 'Spur ' + (i + 1)}${t.prog !== null ? ' (' + FAM[t.prog >> 3] + ')' : ''}`, n); B.append(l); }); $('trh').textContent = tr.length > 1 ? 'Welche Spuren soll das Klavier spielen?' : 'Eine Spur, passt genau.'; $('alle').hidden = tr.length < 2; } catch (e) { say(e.message || 'Diese Datei lässt sich nicht lesen.'); } }
$('alle').onclick = () => { for (const c of $('tracks').querySelectorAll('input')) c.checked = true; };
$('punch').onclick = async () => { const pick = [...$('tracks').querySelectorAll('input:checked')].map(c => tr[c.dataset.i]), r = pick.length && punch(pick); if (!r) return say('Wähl mindestens eine Spur aus.'); if ((r.n.at(-4) || 0) > 14 * 60000) return say('Länger als 14 Minuten passt nicht auf eine Rolle.'); const s = prep({ id: 'own' + Date.now(), title: $('name').value.trim() || 'Ohne Titel', own: true, ...r }); for (let i = 0; i < 7; i++) setTimeout(() => started && klang.clunk(), i * 95); rolls.push(s); const ok = save(); say(ok ? 'Gestanzt. Die Rolle steht jetzt im Regal.' : 'Gestanzt. Zum Merken fehlt dem Browser der Platz.'); close(); await wait(720); play(rolls.length - 1); };
function save() { return store.set('saloon.rollen', rolls.filter(r => r.own).map(({ id, title, n, ped }) => ({ id, title, n, ped }))); }
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) midi(f); };
addEventListener('dragover', e => { e.preventDefault(); $('over').hidden = false; }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('over').hidden = true; }); addEventListener('drop', e => { e.preventDefault(); $('over').hidden = true; const f = e.dataTransfer.files[0]; if (f) (/\.json$/i.test(f.name) ? regal : midi)(f); });

/* ---- Regal als Datei sichern und laden: so wandern eigene Rollen auf ein anderes Gerät oder eine andere Adresse ---- */
const saver = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;
$('sichern').onclick = async () => {
  const own = rolls.filter(r => r.own), name = 'Saloon-Regal.json', data = JSON.stringify({ art: 'saloon-regal', v: 1, rollen: own.map(({ title, n, ped }) => ({ title, n, ped })) }), zahl = own.length === 1 ? 'Eine Rolle' : `${own.length} Rollen`;
  try {
    if (saver) { const d = await Promise.race([saver, wait(5000)]); if (!d) return say('Hier lässt sich leider keine Datei speichern.'); await d.save({ filename: name, data: new Blob([data], { type: 'application/json' }) }); }
    else { const u = URL.createObjectURL(new Blob([data], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    say(`${zahl} eingepackt: ${name}`);
  } catch (e) { say(e?.code && e.code !== 'declined' && e.code !== 'rate_limited' ? 'Diese App kann keine Datei speichern. Öffne den Saloon bitte im Browser.' : 'Nicht gespeichert. Dein Regal ist unverändert.'); }
};
function check(r) {   // eine Rolle aus einer fremden Datei: nur saubere Zahlen kommen ins Klavier
  if (!r || !Array.isArray(r.n) || !r.n.length || r.n.length % 4 || r.n.length > 400000) return null; const ok = x => typeof x === 'number' && Number.isFinite(x) && x >= 0, ev = [];
  for (let i = 0; i < r.n.length; i += 4) { const [a, d, p, v] = r.n.slice(i, i + 4); if (![a, d, p, v].every(ok) || a > 9e5 || d > 9e5 || p < 21 || p > 108) return null; ev.push([Math.round(a), Math.max(1, Math.round(d)), Math.round(p), clamp(Math.round(v), 1, 127)]); }
  const ped = (Array.isArray(r.ped) ? r.ped : []).filter(p => Array.isArray(p) && ok(p[0]) && ok(p[1]) && p[1] > p[0]).map(p => [Math.round(p[0]), Math.round(p[1])]).sort((a, b) => a[0] - b[0]);
  return { title: String(r.title || 'Ohne Titel').slice(0, 60), n: ev.sort((a, b) => a[0] - b[0]).flat(), ped };
}
async function regal(f) {
  if (!rolls.length) return say('Einen Moment, das Klavier wird noch gestimmt.');
  try {
    if (f.size > 4e7) throw 0; const j = JSON.parse(await f.text()); if (j?.art !== 'saloon-regal' || !Array.isArray(j.rollen)) throw 0; const all = j.rollen.slice(0, 300).map(check), neu = all.filter(Boolean); if (!neu.length) throw 0;
    let plus = 0; for (const r of neu) { if (rolls.some(s => s.own && s.title === r.title && s.n.length === r.n.length && s.n.every((x, i) => x === r.n[i]))) continue; rolls.push(prep({ id: `own${Date.now()}-${plus}`, own: true, ...r })); plus++; }
    const kept = !plus || save(); if (panel === 'rollen') list(); if (started) klang.clunk(); say(!plus ? 'Diese Rollen stehen schon alle im Regal.' : `${plus === 1 ? 'Eine Rolle' : plus + ' Rollen'} ins Regal gestellt.${kept ? '' : ' Zum Merken fehlt dem Browser der Platz.'}`);
  } catch { say('Das ist kein gesichertes Rollenregal.'); }
}
$('regal').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) regal(f); };

/* ---- Start ---- */
function prep(s) { let l = 0; for (let i = 0; i < s.n.length; i += 4) l = Math.max(l, s.n[i] + s.n[i + 1]); s.len = l; s.sub = s.own ? 'Selbst gestanzt' : `${s.comp}, ${s.year}`; return s; }
$('holes').innerHTML = '<b></b>'.repeat(64); const order = [...Array(64).keys()].sort((a, b) => (a * 37 % 64) - (b * 37 % 64)); function holes(k) { const n = Math.round(clamp(k, 0, 1) * 64); [...$('holes').children].forEach((b, i) => b.classList.toggle('x', order[i] < n)); }
async function boot() {
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r; };
  const [songs, map, a, b] = await Promise.all([get('rollen.json').then(r => r.json()), get('klavier.json').then(r => r.json()), get('klavier-leise.mp3').then(r => r.arrayBuffer()), get('klavier-laut.mp3').then(r => r.arrayBuffer()), saloon.load(), document.fonts.load('40px Rye').catch(() => {})]);
  rolls = songs.map((s, i) => prep({ ...s, no: i + 1 })); for (const s of store.get('saloon.rollen', [])) if (Array.isArray(s.n) && Array.isArray(s.ped)) rolls.push(prep({ ...s, own: true })); holes(.86);
  if (set.night) { night(true); saloon.night = 1; } insert(0); await klang.load({ leise: a, laut: b }, map); holes(1);
  $('c').classList.add('on'); $('load').hidden = true; $('coin').hidden = false; requestAnimationFrame(loop);
}
$('coin').onclick = async () => {
  if (started) return; klang.open(); klang.setMech(set.mech); started = true; S.started = false; $('entry').classList.add('gone'); setTimeout(() => { $('entry').hidden = true; }, 600); saloon.go('muenze', 1.25); await wait(1000); saloon.throwCoin().then(async () => { klang.coin(); await wait(520); jump(-LEAD * 1000); st = 'an'; klang.run(true); document.body.classList.add('started'); ui(); drawStrip(true); await wait(450); if (saloon.cur === 'muenze') { saloon.shot = 2; saloon.film = true; saloon.filmT = 4.6; saloon.onView(); } });
};
window.saloon = saloon; window.klang = klang;   // zum Ausprobieren in der Konsole
boot().catch(e => { console.error(e); $('loadtxt').textContent = 'Der Saloon lässt sich gerade nicht öffnen. Lade die Seite bitte neu.'; });
