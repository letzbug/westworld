/* Der Saloon: 3D-Szene mit vorberechnetem Licht (Tag und Lampen), bewegtem Klavier, laufender Lochrolle, Lichtstrahlen und Kamera. */
import * as THREE from 'three';
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k), rnd = (a, b) => a + Math.random() * (b - a);
export const SPEED = 36;            // Papier in mm je Sekunde bei normalem Tempo
export const LEAD = 5.2;            // Vorlauf in Sekunden
const PITCH = 2.822, ROW = .5, ROWS = 2048;
const LM = 9;                       // größter Wert der Lichtkarten

const LIT = /* glsl */`
const vec3 SUN = vec3(.87698,-.26921,-.39770);
float pane(vec2 q, float zc, float y0, float y1, float hw, float s){ return smoothstep(-s,s,q.x-y0)*smoothstep(-s,s,y1-q.x)*smoothstep(-s,s,hw-abs(q.y-zc)); }
float bar(float x, float c, float w, float s){ return 1.-smoothstep(w-s,w+s,abs(x-c))*1.; }
float sunAt(vec3 p){
  float t=(p.x+4.6)/SUN.x; if(t<0.) return 0.; vec2 q=p.yz-SUN.yz*t; float s=.008+.006*t;
  float a=pane(q,1.22,.98,2.56,.30,s); if(a>0.) a*=(1.-bar(q.x,1.775,.028,s))*(1.-bar(abs(q.y-1.22),.143,.012,s)*.9);
  float b=pane(q,2.78,.84,2.56,.36,s); if(b>0.) b*=(1.-bar(q.x,1.70,.028,s))*(1.-bar(abs(q.y-2.78),.163,.012,s)*.9);
  float d=pane(q,4.65,.02,2.5,.68,s); if(d>0.) d*=1.-.93*smoothstep(-s,s,q.x-.52)*smoothstep(-s,s,1.63-q.x);
  return a+b+d; }`;
const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

const U = { uMix: { value: 0 }, uFl: { value: 1 }, uT: { value: 0 }, lmND: { value: null }, envN: { value: null }, uIce: { value: 0 } };

/* Material: Textur, Rauheit, Metall */
const MAT = {
  klavierholz: ['mahagoni', 'mahagoni_r', .66, 0], eiche: ['eiche', 'eiche_r', 1, 0], dielen: ['dielen', 'dielen_r', .92, 0], tapete: ['tapete', 'tapete_r', 1, 0], messing: ['messing', 'messing_r', 1, 1],
  eisen: ['eisen', null, .55, .9], filz: ['filz', null, 1, 0], leder: ['leder', 'leder_r', 1, 0], stoff: ['stoff', null, .95, 0], elfenbein: ['elfenbein', null, .3, 0], ebenholz: [null, null, .2, 0], schilder: ['schilder', null, .82, 0],
  gold: ['gold', null, .38, .75], saiten: ['saiten', null, .42, .55], spiegel: [null, null, .06, 1], glas: [null, null, .06, 0], wachs: [null, null, .5, 0], lack: [null, null, .42, 0] };

function patch(m, o = {}) {
  m.customProgramCacheKey = () => JSON.stringify([o.lm ? 1 : 0, !!o.keys, !!o.glass, !!o.flat, o.occ || 0, o.deep || 0, !!o.mirror]);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uMix: U.uMix, uFl: U.uFl, envN: U.envN }, o.lm ? { lmD: { value: o.lm[0] }, lmN: { value: o.lm[1] } } : { cD: { value: o.flat?.[0] || new V3(.4, .3, .2) }, cN: { value: o.flat?.[1] || new V3(.5, .25, .1) } }, o.mirror ? { eqD: { value: o.mirror.tag }, eqN: { value: o.mirror.nacht } } : {}, o.keys ? { uAng: { value: o.keys.ang }, uPiv: { value: o.keys.piv } } : {});
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 tint; attribute vec2 uvl; varying vec3 vTint; varying vec2 vL; varying vec3 vWp;
${o.keys ? 'uniform float uAng[88]; uniform vec2 uPiv; vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}' : ''}
void main() { vTint=tint.rgb*tint.rgb*1.5; vL=uvl; ${o.keys ? 'float kA=uAng[int(tint.a*255.+.5)];' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.keys ? 'objectNormal.yz=rot(objectNormal.yz,kA);' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.keys ? 'transformed.yz=uPiv+rot(transformed.yz-uPiv,kA);' : ''}\n vWp=(modelMatrix*vec4(transformed,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vTint; varying vec2 vL; varying vec3 vWp; uniform float uMix,uFl; uniform sampler2D envN; ${o.mirror ? 'uniform sampler2D eqD,eqN; vec2 eqv(vec3 d){return vec2(atan(d.z,d.x)*.1591549+.5,asin(clamp(d.y,-1.,1.))*.3183099+.5);}' : ''} ${LIT}
${o.lm ? 'uniform sampler2D lmD,lmN; vec3 dec(vec3 c){return pow(c,vec3(2.4))*' + LM.toFixed(1) + ';} vec3 lampen(vec3 c){return c/(1.+.16*max(c.r,max(c.g,c.b)));}' : 'uniform vec3 cD,cN;'}
vec3 boxDir(vec3 r, vec3 w){ w=clamp(w,vec3(-4.55,.02,.0),vec3(4.45,3.45,6.5)); vec3 a=(vec3(4.5,3.5,6.6)-w)/r,b=(vec3(-4.6,0.,-.05)-w)/r,m=max(a,b); float t=min(min(m.x,m.y),m.z); return normalize(w+r*t-vec3(0.,1.3,1.7)); }
void main() {`)
      .replace('#include <color_fragment>', `diffuseColor.rgb*=vTint; ${o.deep ? 'diffuseColor.rgb=pow(max(diffuseColor.rgb,0.),vec3(1.29,1.25,1.27))*' + o.deep.toFixed(2) + ';' : ''}`)
      .replace('#include <lights_fragment_maps>', `
 vec3 lm=${o.lm ? 'mix(dec(texture2D(lmD,vL).rgb),lampen(dec(texture2D(lmN,vL).rgb))*uFl,uMix)' : 'mix(cD,cN*uFl,uMix)'};
 irradiance+=lm*PI;
 { vec3 r=reflect(-geometryViewDir,geometryNormal); r=normalize(mix(r,geometryNormal,material.roughness*material.roughness)); r=boxDir(inverseTransformDirection(r,viewMatrix),vWp);
   vec3 e=${o.mirror ? 'mix(min(texture2D(eqD,eqv(r)).rgb,vec3(6.)),texture2D(eqN,eqv(r)).rgb*uFl,uMix)*.8' : 'mix(textureCubeUV(envMap,r,material.roughness).rgb,textureCubeUV(envN,r,material.roughness).rgb*uFl,uMix)'};
   float oc=${o.mirror ? '1.' : 'clamp(sqrt(dot(lm,vec3(.3,.5,.2))*' + (o.occ || 5).toFixed(1) + '),.04,1.25)'}; radiance+=e*oc${o.mirror ? '' : '+lm*metalnessFactor*(.07+.75*pow(max(0.,dot(geometryNormal,normalize(geometryViewDir+vec3(.25,.9,.1)))),9.))'}; }${o.lm ? `
 if(uMix<.99){ float g=smoothstep(.9,2.6,dot(lm,vec3(.3,.5,.2))); if(g>0.){ vec3 sl=normalize((viewMatrix*vec4(-SUN,0.)).xyz); float nl=max(0.,dot(geometryNormal,sl)); reflectedLight.directSpecular+=min(vec3(24.,19.,13.)*nl*g*min(1.,sunAt(vWp))*(1.-uMix)*BRDF_GGX(sl,geometryViewDir,geometryNormal,material),vec3(5.)); } }` : ''}`);
    if (o.glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
 float clr=smoothstep(.75,.9,min(vTint.r,min(vTint.g,vTint.b))); float rim=1.-abs(dot(normalize(vViewPosition),normal)); vec3 sp=totalSpecular*1.5; float F=clamp(dot(sp,vec3(.35)),0.,1.);
 vec3 body=mix(vTint*mix(vec3(.55,.42,.3),vec3(.75,.36,.13)*uFl,uMix)*(.16+1.0*rim*rim)*.95,vec3(.010),clr); float al=mix(.84,.05+.30*pow(rim,3.),clr); gl_FragColor=vec4(body*al+sp,min(1.,al+F*.6));`);
  };
  return m;
}
function fullscreen(frag, uniforms, defines = {}) { return new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 vUv;\n' + frag }); }

export const SHOTS = {
  saloon: { a: [1.75, 1.55, 5.15], b: [1.05, 1.5, 4.35], ta: [-.75, 1.2, .3], tb: [-.55, 1.15, .3], f: 25, p: [[.55, 1.45, 4.6], [.1, 1.2, .3]] },
  klavier: { a: [-1.62, 1.42, 2.15], b: [-1.2, 1.3, 1.85], ta: [.06, 1.0, .4], tb: [.06, 1.0, .4], f: 33, p: [[-1.0, 1.4, 3.05], [.02, 1.02, .4]] },
  tasten: { a: [-.80, 1.06, 1.12], b: [.18, 1.04, 1.18], ta: [-.16, .77, .54], tb: [.22, .77, .54], f: 38, p: [[-.45, 1.12, 1.3], [-.05, .8, .5]] },
  rolle: { a: [.20, 1.21, 1.06], b: [-.06, 1.16, .92], ta: [0, 1.135, .27], tb: [0, 1.135, .27], f: 46, p: [[.05, 1.16, 1.02], [0, 1.135, .27]] },
  mechanik: { a: [-.12, 1.27, .80], b: [-.50, 1.21, .74], ta: [-.44, 1.125, .24], tb: [-.45, 1.12, .24], f: 40, p: [[-.36, 1.25, .92], [-.44, 1.12, .24]] },
  pokertisch: { a: [-3.0, 1.12, 4.0], b: [-2.62, 1.06, 3.78], ta: [-.35, .98, .6], tb: [-.3, .98, .6], f: 40, rack: [1.45, 4.4], p: [[-2.9, 1.25, 4.1], [-.9, .95, 1.2]] },
  theke: { a: [3.25, 1.55, 2.95], b: [2.75, 1.5, 2.85], ta: [-.2, 1.08, .4], tb: [-.15, 1.05, .4], f: 32, p: [[2.4, 1.5, 3.0], [0, 1.1, .4]] },
  muenze: { a: [.30, 1.22, 1.02], b: [.36, 1.20, .98], ta: [.60, 1.06, .40], tb: [.60, 1.06, .40], f: 40, p: [[.42, 1.2, 1.1], [.62, 1.06, .4]] },
  pedale: { a: [-.75, .42, 1.75], b: [-.45, .36, 1.6], ta: [.02, .40, .3], tb: [.02, .42, .3], f: 32, p: [[-.55, .45, 1.9], [0, .45, .3]] } };
const FILM = ['saloon', 'klavier', 'rolle', 'tasten', 'pokertisch', 'mechanik', 'theke', 'tasten', 'pedale', 'rolle'];

export class Saloon {
  constructor(canvas, onProgress) { this.canvas = canvas; this.onProgress = onProgress; this.mobile = matchMedia('(pointer:coarse)').matches; this.time = 0; this.clock = 0; this.keys = new Float32Array(88); this.keyT = new Float32Array(88); this.ham = new Float32Array(88); this.night = 0; this.nightT = 0; this.film = true; this.shot = 0; this.pos = -LEAD * SPEED; this.scale = 1; this.gust = 0; this.door = [0, 0]; this.dv = [0, 0]; this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; }

  async load(base = '') {
    const files = { geo: ['saloon.json', 4000], ...Object.fromEntries(['mahagoni', 'mahagoni_r', 'eiche', 'eiche_r', 'dielen', 'dielen_r', 'tapete', 'tapete_r', 'messing', 'messing_r', 'eisen', 'filz', 'leder', 'leder_r', 'stoff', 'elfenbein', 'schilder', 'saiten', 'strasse'].map(n => [n, ['bild/' + n + '.jpg', 90]])), gold: ['bild/gold.webp', 80], ...Object.fromEntries(['tag', 'nacht'].flatMap(m => [['raum_' + m, [`licht/raum_${m}${this.mobile ? '_k' : ''}.webp`, this.mobile ? 500 : 900]], ['klavier_' + m, [`licht/klavier_${m}.webp`, 350]], ['tasten_' + m, [`licht/tasten_${m}.webp`, 160]], ['env_' + m, [`licht/env_${m}.png`, 300]]])) };
    const all = Object.values(files).reduce((a, f) => a + f[1], 0); let got = 0; const step = kb => this.onProgress && this.onProgress((got += kb) / all);
    const img = {}; let geo;
    await Promise.all(Object.entries(files).map(async ([k, [url, kb]]) => {
      if (k === 'geo') { const r = await fetch(base + url); if (!r.ok) throw new Error(url); const rd = r.body.getReader(), ch = []; let n = 0, told = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); n += value.length; const want = Math.min(kb, n / 1024); step(want - told); told = want; } step(kb - told); geo = JSON.parse(await new Blob(ch).text()); return; }
      const i = img[k] = new Image(); i.src = base + url; try { await i.decode(); } catch { await new Promise((ok, no) => { if (i.complete && i.naturalWidth) ok(); else { i.onload = ok; i.onerror = () => no(new Error(url)); } }); } step(kb);
    }));
    await this.build(geo, img);
  }

  async build(geo, img) {
    const R = this.R = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: false }); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.autoClear = false; R.info.autoReset = true;
    const scene = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(45, 1, .03, 40);
    const an = Math.min(8, R.capabilities.getMaxAnisotropy()), tex = (k, srgb, wrap = true) => { const t = new THREE.Texture(img[k]); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; t.needsUpdate = true; return t; };
    const T = {}; for (const k of Object.keys(img)) if (!/_(tag|nacht)$/.test(k)) T[k] = tex(k, !k.endsWith('_r'), !['schilder', 'gold', 'saiten'].includes(k));
    const lm = {}; for (const a of ['raum', 'klavier', 'tasten']) lm[a] = ['tag', 'nacht'].map(m => { const t = tex(a + '_' + m, false, false); t.anisotropy = 2; return t; });
    /* Spiegelungen: Rundumbild aus Blender */
    const pm = new THREE.PMREMGenerator(R), env = m => { const i = img['env_' + m], c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, f = new Uint16Array(c.width * c.height * 4), lut = new Uint16Array(256); for (let v = 0; v < 256; v++) lut[v] = THREE.DataUtils.toHalfFloat(Math.pow(v / 255, 4) * 40); for (let y = 0; y < c.height; y++) for (let q = 0; q < c.width; q++) { const s = ((c.height - 1 - y) * c.width + q) * 4, o = (y * c.width + q) * 4; f[o] = lut[d[s]]; f[o + 1] = lut[d[s + 1]]; f[o + 2] = lut[d[s + 2]]; f[o + 3] = 15360; } const t = new THREE.DataTexture(f, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; this.eq ||= {}; this.eq[m] = t; return pm.fromEquirectangular(t).texture; };
    scene.environment = env('tag'); U.envN.value = env('nacht'); pm.dispose();

    /* Geometrie auspacken */
    const bin = Uint8Array.from(atob(geo.gz), c => c.charCodeAt(0)), raw = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); geo.gz = null;
    this.ang = { tasten: this.keyA = new Float32Array(88), haemmer: this.hamA = new Float32Array(88) }; this.parts = {};
    const piv = { tasten: new THREE.Vector2(.72, .19), haemmer: new THREE.Vector2(1.04, .243) }, mats = {};
    const mat = (m, a, keys) => mats[m + a + (keys || '')] ||= (() => {
      const [map, r, rough, metal] = MAT[m], o = { roughness: rough, metalness: metal, map: map ? T[map] : null, roughnessMap: r ? T[r] : null }; if (r && m !== 'tapete') { o.bumpMap = T[r]; o.bumpScale = m === 'dielen' ? -1.2 : -.35; }
      const q = new THREE.MeshStandardMaterial(o); if (m === 'gold') { q.transparent = true; q.polygonOffset = true; q.polygonOffsetFactor = -2; q.polygonOffsetUnits = -2; }
      if (m === 'glas') { q.transparent = true; q.blending = THREE.CustomBlending; q.blendSrc = THREE.OneFactor; q.blendDst = THREE.OneMinusSrcAlphaFactor; q.depthWrite = true; return patch(q, { glass: true, flat: [new V3(.35, .3, .24), new V3(.4, .22, .1)], occ: 4 }); }
      return patch(q, { lm: lm[a], keys: keys && { ang: this.ang[keys], piv: piv[keys] }, mirror: m === 'spiegel' && this.eq, deep: m === 'klavierholz' ? 1.12 : m === 'ebenholz' ? .3 : m === 'tapete' ? 1.05 : 0, occ: m === 'messing' ? 22 : m === 'spiegel' ? 40 : 5 });
    })();
    for (const g of geo.meshes) {
      const b = new THREE.BufferGeometry(), p16 = new Uint16Array(raw, g.p, g.v * 4), P = new Float32Array(g.v * 3); for (let i = 0; i < g.v; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = p16[i * 4 + k] / 65535 * g.pe[k] + g.p0[k];
      const u16 = new Uint16Array(raw, g.u, g.v * 2), uv = new Float32Array(g.v * 2); for (let i = 0; i < g.v; i++) { uv[i * 2] = u16[i * 2] / 65535 * g.ue[0] + g.u0[0]; uv[i * 2 + 1] = u16[i * 2 + 1] / 65535 * g.ue[1] + g.u0[1]; }
      b.setAttribute('position', new THREE.BufferAttribute(P, 3)); b.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      b.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(raw, g.nn, g.v * 4), 4), 3, 0, true)); b.setAttribute('uvl', new THREE.BufferAttribute(new Uint16Array(raw, g.l, g.v * 2), 2, true)); b.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(raw, g.c, g.v * 4), 4, true));
      b.setIndex(new THREE.BufferAttribute(g.big ? new Uint32Array(raw, g.ix, g.i) : new Uint16Array(raw, g.ix, g.i), 1)); b.computeBoundingSphere();
      const k = g.n === 'tasten' || g.n === 'haemmer' ? g.n : null, me = new THREE.Mesh(b, mat(g.m, g.a, k)); me.matrixAutoUpdate = false; if (g.m === 'glas') me.renderOrder = 5; if (g.m === 'gold') me.renderOrder = 2; if (k) me.frustumCulled = false;
      if (g.n === 'fest' || k) scene.add(me); else (this.parts[g.n] ||= (() => { const o = new THREE.Group(); scene.add(o); return o; })()).add(me);
    }
    const pivot = (n, x, y, z) => { const o = this.parts[n]; if (!o) return; o.position.set(x, y, z); for (const c of o.children) { c.position.set(-x, -y, -z); c.updateMatrix(); } };
    pivot('tuer_l', -4.63, 0, 5.326); pivot('tuer_r', -4.63, 0, 3.974); pivot('tritt_l', 0, .13, .30); pivot('tritt_r', 0, .13, .30); for (let i = 0; i < 3; i++) { pivot('pedal_' + i, 0, .066, .35); pivot('hebel_' + i, [-.045, 0, .045][i], .697, .668); }
    pivot('pendel', 1.46, 1.88, .125); pivot('zeiger_h', 1.46, 1.97, .125); pivot('zeiger_m', 1.46, 1.97, .127);

    /* Straße hinter Fenster und Schwingtür */
    const out = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), new THREE.ShaderMaterial({ uniforms: { t: { value: T.strasse }, uMix: U.uMix }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform float uMix;${NOISE} void main(){vec3 c=texture2D(t,vUv).rgb;c*=c;float sky=smoothstep(.55,.62,vUv.y);vec3 d=c*vec3(5.2,4.7,4.);vec3 n=mix(c*vec3(.02,.03,.055),vec3(.012,.022,.055)+.03*vec3(.5,.7,1.)*exp(-length((vUv-vec2(.45,.9))*vec2(3.,2.))*3.),sky*.8);n+=vec3(.6,.7,1.)*step(.9985,h31(vec3(floor(vUv*vec2(420.,190.)),1.)))*sky*.5;gl_FragColor=vec4(mix(d,n,uMix),1.);}` })); out.position.set(-8.2, 1.7, 3); out.rotation.y = Math.PI / 2; scene.add(out);

    this.flames(geo); this.dust(); this.roll(T); this.coinMesh(); this.flyMesh(); this.post(); this.view = { p: new V3(), t: new V3(), f: 25, focus: 4 }; this.cut('saloon'); this.input(); this.resize(); addEventListener('resize', () => this.resize()); new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement);
  }

  flames(geo) {
    const L = [...geo.lampen.filter(l => l[2] > 0).map(l => [l[0], l[1] + .005, l[2], 1.15 * l[3], .2]), ...geo.kerzen.map(k => [k[0], k[1] + .014, k[2], .62, .11])], g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(L.flat().filter((_, i) => i % 5 < 3)), 3)); g.setAttribute('sz', new THREE.InstancedBufferAttribute(new Float32Array(L.flatMap(l => [l[3], l[4]])), 2)); g.instanceCount = L.length;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uMix: U.uMix, uFl: U.uFl }, vertexShader: `attribute vec3 at;attribute vec2 sz;varying vec2 q;varying float id,ks;void main(){ks=sz.x;id=at.x*7.+at.z*3.;q=position.xy*2.;vec4 c=modelViewMatrix*vec4(at,1.);c.xy+=position.xy*2.*sz.y;c.z+=.055;gl_Position=projectionMatrix*c;}`, fragmentShader: `varying vec2 q;varying float id,ks;uniform float uT,uMix,uFl;${NOISE}
void main(){ vec2 p=q*.2/ks*(ks<.8?.55:1.); float w=n3(vec3(id,uT*2.3,0.))-.5,w2=n3(vec3(id+9.,uT*6.,p.y*9.))-.5; p.x-=(w*.10+w2*.05)*max(0.,p.y+.03)*3.; float h=.062*(1.+w*.35); float y=(p.y+.026)/h; float r=.0135*sqrt(max(0.,y))*pow(max(0.,1.-y*.62),1.4)*2.; float f=smoothstep(1.,.25,abs(p.x)/max(r,1e-4))*step(0.,y)*step(y,1.55); float core=smoothstep(.9,.0,length(vec2(p.x*90.,(y-.42)*2.4)));
 vec3 c=mix(vec3(7.,2.4,.42),vec3(11.,6.4,2.7),core)*f; c*=mix(.25,1.,smoothstep(-.05,.35,y)); float d=length(q); c+=vec3(1.,.44,.13)*(exp(-d*d*7.)*.34+exp(-d*d*50.)*.8)*smoothstep(1.,.6,d); gl_FragColor=vec4(c*uMix*uFl,1.);}` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 7; this.scene.add(o); this.fl = o;
  }
  dust() {
    const n = this.mobile ? 900 : 1600, P = new Float32Array(n * 3), S = new Float32Array(n); for (let i = 0; i < n; i++) { P[i * 3] = Math.random(); P[i * 3 + 1] = Math.random(); P[i * 3 + 2] = Math.random(); S[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('s', new THREE.BufferAttribute(S, 1));
    this.du = { uT: U.uT, uMix: U.uMix, uPx: { value: 1 } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.du, vertexShader: `attribute float s;uniform float uT,uMix,uPx;varying float a;${LIT}
void main(){ vec3 b=vec3(7.2,2.9,5.2); vec3 v=vec3(.035*sin(s*40.)+.02,.012*cos(s*70.)-.004,.03*cos(s*23.)); vec3 p=fract(position+v*uT*.32/b*3.+vec3(sin(uT*.21+s*50.),cos(uT*.17+s*31.),sin(uT*.13+s*77.))*.006)*b+vec3(-4.4,.05,.15); vec4 c=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*c; float z=-c.z; float sz=(.0016+.0034*s*s*s)*uPx/z; float near=smoothstep(1.2,.25,z); gl_PointSize=clamp(sz*(1.+near*4.),1.3,uPx*.03); float li=min(1.,sunAt(p)); a=mix(li*1.9+.012,.045,uMix)*(.35+.65*s)*min(1.,sz/1.3)/(1.+near*9.)*smoothstep(.12,.35,z); }`, fragmentShader: 'varying float a;uniform float uMix;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(vec3(1.,.82,.56),vec3(1.,.55,.25),uMix)*a*smoothstep(1.,.35,d),1.);}' });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 8; this.scene.add(o);
  }

  /* ---- Lochrolle: Papierbahn über den Gleitblock, zwei Spulen ---- */
  roll(T) {
    this.ru = { tN: { value: null }, uB: { value: new THREE.Vector2(1, 1) }, uPos: { value: this.pos }, tTitle: { value: null }, uEnd: { value: 1000 }, uMix: U.uMix, uFl: U.uFl };
    const N = this.rN = 72, g = new THREE.BufferGeometry(); this.rp = new Float32Array(N * 2 * 3); this.rs = new Float32Array(N * 2 * 2); g.setAttribute('position', new THREE.BufferAttribute(this.rp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('st', new THREE.BufferAttribute(this.rs, 2).setUsage(THREE.DynamicDrawUsage)); this.rn = new Float32Array(N * 2 * 3); g.setAttribute('normal', new THREE.BufferAttribute(this.rn, 3).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, uniforms: this.ru, vertexShader: 'attribute vec2 st;varying vec2 q;varying vec3 n,w;void main(){q=st;n=normal;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: /* glsl */`precision highp float; varying vec2 q; varying vec3 n,w; uniform highp sampler2D tN; uniform sampler2D tTitle; uniform vec2 uB; uniform float uPos,uEnd,uMix,uFl; ${NOISE}
float cell(float c,float row){ if(row<0.||row>=uB.y) return 0.; float b=floor(row/${ROWS}.); return texelFetch(tN,ivec2(int(c+b*128.),int(row-b*${ROWS}.)),0).r*255.; }
float hole(float x,float s,float fx){ float c=floor(x/${PITCH}+44.); if(x<-125.) c=100.; if(c<0.||(c>87.&&c!=100.)) return 0.; float cx=c==100.?-133.:(c-43.5)*${PITCH}; float dx=abs(x-cx),r=c==100.?1.25:.98; float row=s/${ROW}-.5,f=fract(row); float a=cell(c,floor(row)),b=cell(c,floor(row)+1.); if(a+b<=0.) return 0.; float d=a>0.&&b>0.?mix(a,b,f):(a>0.?a-f*20.:b-(1.-f)*20.); d=(d-1.)/40.; if(d<=0.) return 0.; float e=d<r?length(vec2(dx,r-d)):dx; float h=1.-smoothstep(r-fx,r+fx,e); float inn=smoothstep(4.4,5.2,d); float br=abs(fract(s/4.6)-.5)*4.6; h*=1.-inn*(1.-smoothstep(.28,.28+fx+.06,br)); return h; }
void main(){ float x=q.x,s=uPos+q.y; float fs=clamp(fwidth(q.y),.02,4.),fx=clamp(fwidth(q.x)*.7,.05,1.6); float h=0.; for(int i=0;i<4;i++) h+=hole(x,s+(float(i)-1.5)*.25*fs,fx); h*=.25;
 float fib=n3(vec3(x*.9,s*.16,1.))*.5+n3(vec3(x*.12,s*.09,4.))*.5; vec3 c=vec3(.80,.665,.445)*(.90+.17*fib); c*=1.-.22*smoothstep(118.,143.,abs(x)+4.*n3(vec3(s*.05,2.,x*.01)));
 c=mix(c,vec3(.36,.10,.09),.65*(1.-smoothstep(.25,.25+fx,abs(x+128.4-3.2*sin(s*.021)-2.2*sin(s*.0077+1.)-1.4*sin(s*.053)))))*step(0.,s)*step(s,uEnd)+c*(1.-step(0.,s)*step(s,uEnd));
 if(s<-14.&&s>-154.){ vec2 u=vec2(x/280.+.5,(s+154.)/140.); vec4 t=texture2D(tTitle,u); c=mix(c,c*t.rgb,t.a); }
 float rim=0.; { float hh=hole(x,s+.32,fx); rim=clamp(hh-h,0.,1.); } c*=1.-.45*rim;
 float up=smoothstep(.95,1.32,w.y); float lam=.35+.65*clamp(n.z*.75+n.y*.45,0.,1.); vec3 ld=mix(vec3(.50,.36,.22),vec3(1.55,1.02,.58),up*up),ln=mix(vec3(.42,.24,.115),vec3(1.9,1.12,.52),up*up)*uFl; vec3 L=mix(ld,ln,uMix)*lam; L*=.72+.28*smoothstep(143.,95.,abs(x));
 gl_FragColor=vec4(c*L,1.-h); if(gl_FragColor.a<.02) discard; }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; this.scene.add(o); this.paper = o;
    const flat = [new V3(.55, .40, .25), new V3(.75, .43, .2)], brass = patch(new THREE.MeshStandardMaterial({ map: T.messing, roughnessMap: T.messing_r, metalness: 1, roughness: .9 }), { flat, occ: 9 }), pap = patch(new THREE.MeshStandardMaterial({ color: 0xb89a68, roughness: .9 }), { flat: [new V3(.5, .37, .23), new V3(.62, .36, .17)] }), wood = patch(new THREE.MeshStandardMaterial({ map: T.eiche, roughness: .6 }), { flat });
    const at = g => { const n = g.attributes.position.count; g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 4).fill(.8165), 4)); g.setAttribute('uvl', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; };
    const sh = new THREE.Shape(); sh.absarc(0, 0, .0335, 0, 7, false); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5, h = new THREE.Path(); for (let j = 0; j <= 14; j++) { const k = j / 14 * Math.PI * 2, r = .0215 + .0062 * Math.cos(k), b = a + .33 * Math.sin(k); h[j ? 'lineTo' : 'moveTo'](Math.cos(b) * r, Math.sin(b) * r); } sh.holes.push(h); }
    const disc = at(new THREE.ExtrudeGeometry(sh, { depth: .0022, bevelEnabled: true, bevelSize: .0006, bevelThickness: .0006, bevelSegments: 2, curveSegments: 40 })); { const u = disc.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 6, u.getY(i) * 6); }
    this.spools = [1.262, 1.005].map((y, i) => { const s = new THREE.Group(); s.position.set(0, y, .262); for (const x of [-1, 1]) { const d = new THREE.Mesh(disc, brass); d.rotation.y = Math.PI / 2; d.position.x = x * .1465 - .0011; s.add(d); const h = new THREE.Mesh(at(new THREE.CylinderGeometry(.0065, .0065, .022, 14)), brass); h.rotation.z = Math.PI / 2; h.position.x = x * .156; s.add(h); } const c = new THREE.Mesh(at(new THREE.CylinderGeometry(.0105, .0105, .29, 20)), wood); c.rotation.z = Math.PI / 2; s.add(c); const p = new THREE.Mesh(at(new THREE.CylinderGeometry(1, 1, .2855, 48, 1)), pap); p.rotation.z = Math.PI / 2; s.add(p); this.scene.add(s); return { s, p, r: .012 }; });
    /* 88 Löcher im Gleitblock */
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(.292, .024), new THREE.ShaderMaterial({ transparent: true, uniforms: { uOn: { value: this.barOn = new Float32Array(88) } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;void main(){float x=(u.x-.5)*292.,y=(u.y-.5)*24.;float c=floor(x/${PITCH}+44.);if(c<0.||c>87.)discard;vec2 d=abs(vec2(x-(c-43.5)*${PITCH},y))-vec2(.62,1.5);float e=length(max(d,0.))+min(max(d.x,d.y),0.);float w=fwidth(x)*.8+.05;float a=1.-smoothstep(.25-w,.25+w,e);if(a<.02)discard;gl_FragColor=vec4(vec3(.004,.003,.002),a);}` })); bar.position.set(0, 1.136, .27235); bar.renderOrder = 2; this.scene.add(bar);
    /* blanke Reflektorschalen hinter den Wandlampen */
    const dish = new THREE.LatheGeometry([[0, 0], [.03, .001], [.06, .005], [.09, .013], [.106, .022], [.114, .031], [.117, .031], [.118, .028]].map(p => new THREE.Vector2(...p)), 48); at(dish); { const t = dish.attributes.tint, p = dish.attributes.position; for (let i = 0; i < t.count; i++) { const k = Math.hypot(p.getX(i), p.getZ(i)) / .118, v = .8 - .38 * k; t.setXYZW(i, v, v, v, 1); } const u = dish.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 4, p.getZ(i) * 4); }
    const dm = patch(new THREE.MeshStandardMaterial({ map: T.messing, roughnessMap: T.messing_r, metalness: 1, roughness: .8, side: THREE.DoubleSide }), { flat: [new V3(.42, .31, .2), new V3(4.6, 2.7, 1.25)], occ: 12 }); for (const x of [-1.12, 1.12]) { const d = new THREE.Mesh(dish, dm); d.rotation.x = Math.PI / 2; d.position.set(x, 1.90, -.036); this.scene.add(d); }
    this.setRoll({ n: [], ped: [] }, '', '', 0);
  }
  setRoll(song, title, sub, no) {
    const rows = Math.min(ROWS * 32, Math.ceil((song.len || 0) / 1000 * SPEED / ROW) + 40), bl = Math.max(1, Math.ceil(rows / ROWS)), w = bl * 128, d = new Uint8Array(w * ROWS);
    const cut = (c, a, b) => { a = a / 1000 * SPEED / ROW; b = Math.max(a + 5, b / 1000 * SPEED / ROW); for (let r = Math.floor(a); r <= b && r < rows; r++) { const e = Math.min(r + .5 - a, b - r - .5) * ROW; if (e <= 0) continue; const k = Math.floor(r / ROWS), i = (r - k * ROWS) * w + k * 128 + c; d[i] = Math.max(d[i], Math.min(255, 1 + Math.round(e * 40))); } };
    const n = song.n; for (let i = 0; i < n.length; i += 4) cut(n[i + 2] - 21, n[i], n[i] + n[i + 1]); for (const [a, b] of song.ped) cut(100, a, b);
    const t = new THREE.DataTexture(d, w, ROWS, THREE.RedFormat, THREE.UnsignedByteType); t.needsUpdate = true; this.ru.tN.value?.dispose(); this.ru.tN.value = t; this.ru.uB.value.set(bl, rows); this.ru.uEnd.value = this.end = (song.len || 0) / 1000 * SPEED;
    const c = this.tc ||= Object.assign(document.createElement('canvas'), { width: 1024, height: 512 }), x = c.getContext('2d'); x.clearRect(0, 0, 1024, 512); x.fillStyle = x.strokeStyle = '#3a1712'; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (title) { const fit = (s, f, mx, wmax) => { let z = mx; do { x.font = `${z}px ${f}`; z -= 4; } while (x.measureText(s).width > wmax && z > 18); }; x.lineWidth = 5; x.strokeRect(60, 40, 904, 432); x.lineWidth = 1.5; x.strokeRect(72, 52, 880, 408); x.font = '30px Besley, Georgia, serif'; x.fillText(no ? `Rolle Nr. ${no}  ·  Tempo 70  ·  88 Noten` : 'Selbst gestanzt  ·  88 Noten', 512, 104); fit(title, 'Rye, Georgia, serif', 112, 820); x.fillText(title, 512, 236); fit(sub, 'Besley, Georgia, serif', 42, 780); x.fillText(sub, 512, 340); x.beginPath(); for (const s of [-1, 1]) { x.moveTo(512 + s * 40, 398); x.lineTo(512 + s * 300, 398); } x.stroke(); x.font = '30px Besley, Georgia, serif'; x.fillText('▼', 512, 400); }
    this.ru.tTitle.value?.dispose(); const tt = new THREE.CanvasTexture(c); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 8; this.ru.tTitle.value = tt;
  }
  updateRoll() {
    const L = Math.max(4000, (this.end || 0) + 700), th = Math.min(.20, 2350 / L), used = clamp(this.pos + LEAD * SPEED + 60, 0, L), core = .0112, rt = Math.sqrt(core * core + (L - used) * th / Math.PI * 1e-6), rb = Math.sqrt(core * core + (used + 40) * th / Math.PI * 1e-6), [a, b] = this.spools; this.ru.uPos.value = this.pos;
    a.p.scale.set(rt - .0003, 1, rt - .0003); b.p.scale.set(rb - .0003, 1, rb - .0003);
    /* Weg: über die obere Spule, am Gleitblock vorbei, unten wieder auf */
    const By = 1.136, Bz = .2737, pts = [], tan = (cy, r, up) => { const dy = By - cy, dz = Bz - .262, D = Math.hypot(dy, dz), be = Math.acos(clamp(r / D, -1, 1)), al = Math.atan2(dy, dz); return al + (up ? 1 : -1) * be; };
    const p1 = tan(1.262, rt, true), p2 = tan(1.005, rb, false), n1 = 26, n2 = 26, mid = 10; for (let i = 0; i < n1; i++) { const f = p1 + (Math.PI * 1.15) * (1 - i / (n1 - 1)); pts.push([1.262 + Math.sin(f) * rt, .262 + Math.cos(f) * rt, Math.sin(f), Math.cos(f)]); }
    const A = pts[pts.length - 1], E = [1.005 + Math.sin(p2) * rb, .262 + Math.cos(p2) * rb, Math.sin(p2), Math.cos(p2)]; for (let i = 1; i <= mid; i++) { const k = i / mid; pts.push([mix(A[0], By, k), mix(A[1], Bz, k), 0, 1]); } const bi = pts.length - 1; for (let i = 1; i < mid; i++) { const k = i / mid; pts.push([mix(By, E[0], k), mix(Bz, E[1], k), 0, 1]); } for (let i = 0; i < n2; i++) { const f = p2 - Math.PI * 1.15 * i / (n2 - 1); pts.push([1.005 + Math.sin(f) * rb, .262 + Math.cos(f) * rb, Math.sin(f), Math.cos(f)]); }
    const S = [0]; for (let i = 1; i < pts.length; i++) S[i] = S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * 1000; const s0 = S[bi];
    for (let i = 0; i < this.rN; i++) { const p = pts[Math.min(i, pts.length - 1)], s = s0 - S[Math.min(i, pts.length - 1)]; for (let j = 0; j < 2; j++) { const o = i * 2 + j, x = j ? .1428 : -.1428; this.rp[o * 3] = x; this.rp[o * 3 + 1] = p[0]; this.rp[o * 3 + 2] = p[1] + .0003; this.rn[o * 3 + 1] = p[2]; this.rn[o * 3 + 2] = p[3]; this.rs[o * 2] = x * 1000; this.rs[o * 2 + 1] = s; } }
    const at = this.paper.geometry.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.st.needsUpdate = true; const dp = this.pos - (this.lastPos ?? this.pos); this.lastPos = this.pos; a.s.rotation.x += dp / 1000 / rt; b.s.rotation.x += dp / 1000 / rb;
  }

  coinMesh() { const m = patch(new THREE.MeshStandardMaterial({ color: 0xd8d2c4, metalness: 1, roughness: .28 }), { flat: [new V3(1, .85, .65), new V3(1, .7, .4)], occ: 9 }), g = new THREE.CylinderGeometry(.0125, .0125, .0022, 40); const n = g.attributes.position.count; g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 4).fill(.8165), 4)); g.setAttribute('uvl', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); this.coin = new THREE.Mesh(g, m); this.coin.visible = false; this.scene.add(this.coin); }
  throwCoin() { return new Promise(ok => { this.coinT = 0; this.coinOk = ok; this.coin.visible = true; this.coinFrom = this.view.p.clone().add(new V3(0, -.18, 0)).lerp(new V3(.68, 1.0, .5), .45); }); }
  flyMesh() {
    const g = this.fly = new THREE.Group(), k = new THREE.MeshBasicMaterial({ color: 0x0b0907 }), e = new THREE.SphereGeometry(1, 12, 8), add = (x, y, z, a, b, c, m = k) => { const q = new THREE.Mesh(e, m); q.position.set(x, y, z); q.scale.set(a, b, c); g.add(q); return q; };
    add(0, .0016, 0, .0014, .0013, .0019); add(0, .0015, .0031, .0014, .0012, .0021); add(0, .0017, -.0024, .0012, .0011, .0009, new THREE.MeshBasicMaterial({ color: 0x2a0c07 })); const w = new THREE.MeshBasicMaterial({ color: 0x8c7a5c, transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false }); this.wings = [-1, 1].map(s => { const p = new THREE.Group(), q = new THREE.Mesh(new THREE.CircleGeometry(1, 14), w); q.rotation.x = -Math.PI / 2; q.scale.set(.0013, .0033, 1); q.position.set(s * .0008, 0, .0032); p.add(q); p.position.set(s * .0006, .0027, 0); p.rotation.y = s * .35; g.add(p); return p; }); for (const s of [-1, 1]) for (const z of [-.001, .0003, .0015]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.0022, .00016, .00016), k); l.position.set(s * .0017, .0007, z); l.rotation.z = s * -.45; g.add(l); } g.scale.setScalar(1.15); this.scene.add(g);
    this.spots = [[-.32, .7355, .632, 0, 0], [.21, .8685, .43, 0, 0], [-.52, 1.4445, .36, 0, 0], [.05, .8162, .4772, 1.23, 0], [.36, .7355, .625, 0, 0], [-1.55, 1.75, -.0285, 1.5708, 0], [.55, 1.3873, .385, 1.5708, 0]]; this.flyS = { at: 0, next: 9, k: 1, yaw: 0 }; const s = this.spots[0]; g.position.set(s[0], s[1], s[2]);
  }
  updateFly(dt, t) {
    const F = this.flyS, g = this.fly; if (F.k < 1) { F.k = Math.min(1, F.k + dt / F.dur); const k = ease(F.k), a = F.a, b = F.b, w = Math.sin(F.k * Math.PI); g.position.set(mix(a.x, b.x, k) + Math.sin(t * 5.1) * .10 * w + Math.sin(t * 9.7) * .04 * w, mix(a.y, b.y, k) + .28 * w + Math.sin(t * 7.3) * .06 * w, mix(a.z, b.z, k) + .30 * w + Math.cos(t * 6.1) * .09 * w); g.rotation.set(-.3 * w + F.tilt * smooth(F.k, .85, 1), t * 3 % 6.28, 0); for (const [i, p] of this.wings.entries()) p.rotation.z = (i ? 1 : -1) * Math.sin(t * 160) * 1.0; if (F.k >= 1) { F.next = t + rnd(7, 18); g.rotation.set(F.tilt, 0, 0); g.rotateY(rnd(0, 6)); } }
    else { for (const p of this.wings) p.rotation.z = 0; F.walk = (F.walk || 0) - dt; if (F.walk < 0) { F.walk = rnd(.5, 2.2); F.go = Math.random() < .5 ? rnd(.15, .3) : 0; g.rotateY(rnd(-1, 1)); } if (F.go > 0) { F.go -= dt; g.translateZ(-dt * .02); } if (t > F.next) this.shoo(); }
  }
  shoo() { const F = this.flyS; if (F.k < 1) return; let n; do n = Math.floor(Math.random() * this.spots.length); while (n === F.at); F.at = n; const s = this.spots[n]; F.a = this.fly.position.clone(); F.b = new V3(s[0] + rnd(-.03, .03), s[1], s[2]); F.tilt = s[3]; F.k = 0; F.dur = rnd(1.8, 3.4); }

  /* ---- Nachbearbeitung: Lichtstrahlen, Schärfentiefe, Glühen, Filmlook ---- */
  post() {
    const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), Q = this.Q = { main: rt({ depthBuffer: true, samples: 4 }), vol: rt(), vol2: rt(), half: rt(), dof: rt(), b: [0, 1, 2, 3, 4].map(() => rt()), u: [0, 1, 2, 3].map(() => rt()) }; Q.main.depthTexture = new THREE.DepthTexture(4, 4); Q.main.depthTexture.type = THREE.UnsignedIntType;
    const u = v => ({ value: v }), depth = 'uniform highp sampler2D tD; uniform vec2 uNF; float dist(vec2 u){ float z=texture2D(tD,u).r*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x)); }', NF = u(new THREE.Vector2(.03, 40)); this.pu = { focus: u(4), ap: u(1), res: u(new THREE.Vector2()), inv: u(new THREE.Matrix4()), cam: u(new V3()), fwd: u(new V3()) };
    this.mVol = fullscreen(`${depth} uniform mat4 uInv; uniform vec3 uCam,uFwd; uniform float uT,uMix,uSeed; ${LIT} ${NOISE}
void main(){ vec4 h=uInv*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(h.xyz/h.w-uCam); float mx=min(dist(vUv)/max(.2,dot(rd,uFwd)),9.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float st=mx/float(ST),s=0.; for(int i=0;i<ST;i++){ float t=(float(i)+j)*st; vec3 p=uCam+rd*t; float l=sunAt(p); if(l>0.){ vec3 q=p*1.5+vec3(uT*.05,-uT*.018,uT*.03); s+=min(l,1.)*(.35+1.1*n3(q)*n3(q*2.7+5.)*1.6); } } float ph=.55+.75*pow(max(0.,dot(rd,-SUN)),3.); gl_FragColor=vec4(vec3(1.,.80,.54)*s*st*ph*.046*(1.-uMix),1.); }`, { tD: u(Q.main.depthTexture), uNF: NF, uInv: this.pu.inv, uCam: this.pu.cam, uFwd: this.pu.fwd, uT: U.uT, uMix: U.uMix, uSeed: u(0) }, { ST: this.mobile ? 18 : 30 });
    this.mBlur = fullscreen('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,vUv).rgb*.204; c+=(texture2D(t,vUv+d*1.407).rgb+texture2D(t,vUv-d*1.407).rgb)*.304; c+=(texture2D(t,vUv+d*3.294).rgb+texture2D(t,vUv-d*3.294).rgb)*.094; gl_FragColor=vec4(c,1.); }', { t: u(null), d: u(new THREE.Vector2()) });
    const coc = `uniform float uF,uA; float coc(float z){ return clamp(uA*(z-uF)/z,-1.,1.); }`;
    this.mHalf = fullscreen(`uniform sampler2D t; ${depth} ${coc} uniform vec2 px; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1))-.5; vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(30.)); float k=1./(1.+max(s.r,max(s.g,s.b))); c+=s*k; w+=k; } gl_FragColor=vec4(c/w,coc(dist(vUv))); }`, { t: u(Q.main.texture), tD: u(Q.main.depthTexture), uNF: NF, uF: this.pu.focus, uA: this.pu.ap, px: u(new THREE.Vector2()) });
    this.mDof = fullscreen(`uniform sampler2D t; uniform vec2 px; uniform float R; void main(){ vec4 c=texture2D(t,vUv); vec3 s=c.rgb; float w=1.,near=max(0.,-c.a); float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28; for(int i=1;i<TAP;i++){ float r=sqrt(float(i)/float(TAP)),a=float(i)*2.39996+j; vec4 q=texture2D(t,vUv+vec2(cos(a),sin(a))*r*R*px); float k=abs(q.a); float in_=smoothstep(r-.12,r+.12,q.a<0.?k:min(k,max(abs(c.a),q.a<c.a?k:0.))); s+=q.rgb*in_; w+=in_; near=max(near,q.a<0.?in_*k:0.); } gl_FragColor=vec4(s/w,max(near,abs(c.a))); }`, { t: u(Q.half.texture), px: u(new THREE.Vector2()), R: u(14) }, { TAP: this.mobile ? 26 : 44 });
    this.mDown = fullscreen('uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb; c*=.125; float m=max(c.r,max(c.g,c.b)); c*=mix(1.,smoothstep(.55,2.2,m),th); gl_FragColor=vec4(c,1.); }', { t: u(null), px: u(new THREE.Vector2()), th: u(0) });
    this.mUp = fullscreen('uniform sampler2D a,b; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int i=0;i<8;i++){ float k=float(i)*.785398; c+=texture2D(b,vUv+vec2(cos(k),sin(k))*px*1.6).rgb; } gl_FragColor=vec4(texture2D(a,vUv).rgb+c*.125*.9,1.); }', { a: u(null), b: u(null), px: u(new THREE.Vector2()) });
    this.mEnd = fullscreen(`uniform sampler2D t,tDof,tB,tV; ${depth} ${coc} uniform vec2 res; uniform float uT,uMix,uIce,uEx,uBar; ${NOISE}
vec3 cv(vec3 x){ vec3 a=x*x,b=a*a; return 15.5*b*a-40.14*b*x+31.96*b-6.868*a*x+.4298*a+.1191*x-.00232; }
vec3 agx(vec3 v){ v=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*v; v=clamp((log2(max(v,1e-6))+12.47393)/16.5,0.,1.); v=cv(v); float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.28)); l=dot(v,vec3(.2126,.7152,.0722)); v=l+(v-l)*1.04; return mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*v; }
void main(){ vec2 c=vUv-.5; vec3 s=texture2D(t,vUv).rgb; vec4 d=texture2D(tDof,vUv); float k=smoothstep(.06,.32,d.a); s=mix(s,d.rgb,k); s+=texture2D(tV,vUv).rgb; s+=texture2D(tB,vUv).rgb*mix(.055,.075,uMix); s*=uEx; vec2 a=c*vec2(res.x/res.y,1.); float v=1.-.55*smoothstep(.35,1.15,length(a*vec2(.72,1.))); s*=v;
 float l0=dot(s,vec3(.3,.6,.1)); s=mix(s,vec3(l0)*vec3(.62,.86,1.12),uIce*.72); s=agx(s); s=mix(s,s*s*(3.-2.*s),.18); float g=h31(vec3(gl_FragCoord.xy,floor(uT*24.)*1.7))-.5; s+=g*.035*(1.-s*.6); s*=step(uBar,vUv.y)*step(vUv.y,1.-uBar); gl_FragColor=vec4(s,1.); }`, { t: u(Q.main.texture), tDof: u(Q.dof.texture), tB: u(Q.u[0].texture), tV: u(Q.vol.texture), tD: u(Q.main.depthTexture), uNF: NF, uF: this.pu.focus, uA: this.pu.ap, res: this.pu.res, uT: U.uT, uMix: U.uMix, uIce: U.uIce, uEx: u(1), uBar: u(0) });
    this.fs = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mEnd); this.fs.frustumCulled = false; this.fsS = new THREE.Scene(); this.fsS.add(this.fs); this.fsC = new THREE.Camera();
  }
  pass(m, to) { this.fs.material = m; this.R.setRenderTarget(to || null); this.R.render(this.fsS, this.fsC); }
  resize() {
    const e = this.canvas.parentElement, w = Math.max(200, e.clientWidth), h = Math.max(200, e.clientHeight), cap = this.mobile ? 2 : 1.75, dpr = Math.min(cap, devicePixelRatio || 1) * this.scale, W = Math.round(w * dpr), H = Math.round(h * dpr); if (this.W === W && this.H === H) return; this.W = W; this.H = H; this.R.setSize(W, H, false); const Q = this.Q, s = (t, k) => t.setSize(Math.max(2, Math.ceil(W / k)), Math.max(2, Math.ceil(H / k))); s(Q.main, 1); s(Q.half, 2); s(Q.dof, 2); s(Q.vol, 3); s(Q.vol2, 3); Q.b.forEach((t, i) => s(t, 2 ** (i + 2))); Q.u.forEach((t, i) => s(t, 2 ** (i + 2))); this.pu.res.value.set(W, H); this.cam.aspect = w / h; this.du.uPx.value = H; this.mHalf.uniforms.px.value.set(1 / W, 1 / H); this.mDof.uniforms.px.value.set(2 / W, 2 / H); this.mDof.uniforms.R.value = H / 2 * .021;
    if (this.view) this.lens();
  }
  lens() { const a = this.cam.aspect, hf = Math.atan(18 / this.view.f), v = Math.min(Math.atan(Math.tan(hf) / a), a < 1 ? .52 : .47); this.cam.fov = Math.max(v, Math.atan(Math.tan(hf) / 2.2)) * 2 * 180 / Math.PI; this.cam.updateProjectionMatrix(); }

  /* ---- Kamera ---- */
  shotAt(n, k) { const s = SHOTS[n], por = this.cam.aspect < .95 && s.p; if (por) { const q = .94 + .06 * (1 - k); return { p: new V3(...s.p[0]).lerp(new V3(...s.p[1]), 1 - q), t: new V3(...s.p[1]), f: s.f, s }; } return { p: new V3(...s.a).lerp(new V3(...s.b), k), t: new V3(...s.ta).lerp(new V3(...s.tb), k), f: s.f, s }; }
  cut(n, k = 0) { const q = this.shotAt(n, k); this.view.p.copy(q.p); this.view.t.copy(q.t); this.view.f = q.f; this.view.focus = this.rackAt(q, k); this.goal = null; this.lens(); this.cur = n; }
  rackAt(q, k) { return q.s.rack ? mix(q.s.rack[0], q.s.rack[1], ease(clamp((k - .4) / .22, 0, 1))) : q.p.distanceTo(q.t); }
  go(n, dur = 1.5) { this.film = false; const q = this.shotAt(n, .55); this.cur = n; this.goal = { p0: this.view.p.clone(), t0: this.view.t.clone(), f0: this.view.f, p: q.p, t: q.t, f: q.f, k: 0, dur }; this.onView && this.onView(); }
  setFilm(on) { this.film = on; if (on) { this.filmT = 0; this.goal = null; this.shot = (this.shot + 1) % FILM.length; } this.onView && this.onView(); }
  input() {
    const c = this.canvas, P = new Map(); let moved = 0, pd = 0, mid = null; const dir = new V3(), sph = new THREE.Spherical();
    const orbit = (dx, dy) => { dir.copy(this.view.p).sub(this.view.t); sph.setFromVector3(dir); sph.theta -= dx * .0042; sph.phi = clamp(sph.phi - dy * .0034, .35, 1.72); dir.setFromSpherical(sph); this.view.p.copy(this.view.t).add(dir); this.keep(); }, zoom = k => { dir.copy(this.view.p).sub(this.view.t); const l = clamp(dir.length() * k, .34, 6.2); this.view.p.copy(this.view.t).add(dir.setLength(l)); this.keep(); }, pan = (dx, dy) => { const l = this.view.p.distanceTo(this.view.t) * .0014, r = new V3().setFromMatrixColumn(this.cam.matrixWorld, 0), u = new V3().setFromMatrixColumn(this.cam.matrixWorld, 1), v = r.multiplyScalar(-dx * l).add(u.multiplyScalar(dy * l)), t = this.view.t.clone().add(v); t.set(clamp(t.x, -3.6, 3.8), clamp(t.y, .15, 2.4), clamp(t.z, 0, 5)); v.copy(t).sub(this.view.t); this.view.t.copy(t); this.view.p.add(v); this.keep(); }, grab = () => { if (this.film || this.goal) { this.film = false; this.goal = null; this.onView && this.onView(); } };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) moved = 0; pd = 0; mid = null; this.onDown && this.onDown(e); });
    c.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) { if (e.pointerType === 'mouse') this.hover = [e.clientX, e.clientY]; return; } const dx = e.clientX - o[0], dy = e.clientY - o[1]; moved += Math.abs(dx) + Math.abs(dy); P.set(e.pointerId, [e.clientX, e.clientY]); if (moved < 6) return; grab(); if (P.size === 1) (e.shiftKey || e.buttons === 2 ? pan : orbit)(dx, dy); else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pd) zoom(pd / d); if (mid) pan(m[0] - mid[0], m[1] - mid[1]); pd = d; mid = m; } });
    const up = e => { if (!P.has(e.pointerId)) return; P.delete(e.pointerId); pd = 0; mid = null; if (moved < 8 && e.type === 'pointerup' && !P.size) this.tap(e.clientX, e.clientY); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('pointerleave', () => { this.hover = null; });
    c.addEventListener('wheel', e => { e.preventDefault(); grab(); zoom(Math.exp(clamp(e.deltaY, -80, 80) * .0016)); }, { passive: false });
    const B = (x, y, z, a, b, d) => new THREE.Box3(new V3(x - a, y - b, z - d), new V3(x + a, y + b, z + d));
    this.hot = [...[6, 7, 4, 5, 2, 3, 0, 1].map((s, i) => ({ b: B(-.5 + (i % 2) * .335, 1.473 + (i >> 1) * .0595, .225, .165, .0295, .033), k: 'schachtel', v: s })), { b: B(.68, 1.042, .41, .05, .05, .02), k: 'muenze' }, { b: B(0, 1.14, .33, .21, .185, .07), k: 'rolle' }, { b: B(-.44, 1.14, .3, .19, .185, .09), k: 'mechanik' }, { b: B(.44, 1.14, .3, .19, .185, .09), k: 'mechanik' }, { b: B(1.28, .09, .62, .11, .09, .11), k: 'spucknapf' }, { b: B(.045, 1.6, .19, .045, .16, .045), k: 'glas' }, { b: B(-1.42, .93, .5, .16, .12, .16), k: 'glas' }, { b: B(-2.05, .84, 2.75, .45, .1, .45), k: 'pokertisch' }, { b: B(-4.6, 1.1, 4.65, .15, .65, .7), k: 'tuer' }, { b: B(1.46, 1.85, .06, .2, .5, .1), k: 'uhr' }, { b: B(3.2, 1.25, 1.62, 1.3, .2, .35), k: 'theke' }, { b: B(0, 2.13, 0, .66, .22, .06), k: 'schild' }]; this.ray = new THREE.Raycaster();
  }
  pick(x, y) {
    const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.cam); const R = this.ray.ray, p = new V3(); let best = null, bd = 1e9; const kp = R.intersectPlane(new THREE.Plane(new V3(0, 1, 0), -.742), p);
    if (kp && Math.abs(p.x) < .612 && p.z > .462 && p.z < .647 && R.origin.y > .75) { bd = p.distanceTo(R.origin); best = { k: 'taste', v: this.keyAt(p.x, p.z) }; } for (const h of this.hot) if (R.intersectBox(h.b, p)) { const d = p.distanceTo(R.origin); if (d < bd) { bd = d; best = h; } } return best;
  }
  keyAt(x, z) { const W = .0235, off = { 1: -.0022, 3: .0022, 6: -.003, 8: 0, 10: .003 }; if (!this.kx) { this.kx = []; let w = 0; for (let p = 21; p < 109; p++) { const s = p % 12; if (s in off) this.kx.push([p, w * W + off[s] - 26 * W, 1]); else { this.kx.push([p, (w + .5) * W - 26 * W, 0]); w++; } } } if (z < .5975) for (const k of this.kx) if (k[2] && Math.abs(k[1] - x) < .006) return k[0]; let b = this.kx[0]; for (const k of this.kx) if (!k[2] && Math.abs(k[1] - x) < Math.abs(b[1] - x)) b = k; return b[0]; }
  tap(x, y) { const h = this.pick(x, y); if (h && this.onPick) this.onPick(h.k, h.v); }
  keep() { const p = this.view.p; p.set(clamp(p.x, -4.2, 4.15), clamp(p.y, .16, 3.15), clamp(p.z, .1, 6.2)); if (Math.abs(p.x) < .95 && p.y < 1.62 && p.z < .74) p.z = .74; else if (p.z < .3) p.z = .3; if (p.x > 1.85 && p.z < 2.25 && p.z > 1.0 && p.y < 1.25) p.y = 1.25; }
  push(i = 0) { this.dv[0] += rnd(2.2, 3.2) * (Math.random() < .5 ? -1 : 1); this.dv[1] += rnd(2.2, 3.2) * (Math.random() < .5 ? -1 : 1); }

  /* ---- ein Bild ---- */
  frame(dt, S) {
    dt = Math.min(dt, .05); const ice = S.frozen, ds = ice ? 0 : dt; this.time += ds; this.clock += dt; const t = this.time; U.uT.value = t; U.uIce.value += ((ice ? 1 : 0) - U.uIce.value) * (1 - Math.exp(-dt * 7)); this.night += clamp(this.nightT - this.night, -dt / 1.8, dt / 1.8); U.uMix.value = ease(this.night); U.uFl.value = 1 + .055 * Math.sin(t * 9.1) * Math.sin(t * 3.3) + .04 * Math.sin(t * 17.3 + 1.7) * Math.sin(t * 2.1);
    /* Tasten und Hämmer */
    if (!ice) { const kd = 1 - Math.exp(-dt * 62), ku = 1 - Math.exp(-dt * 26); for (let i = 0; i < 88; i++) { const g = S.down[i]; this.keys[i] += (g - this.keys[i]) * (g > this.keys[i] ? kd : ku); this.keyA[i] = this.keys[i] * .0232; const h = S.ham[i]; this.ham[i] += (h - this.ham[i]) * (h > this.ham[i] ? 1 : 1 - Math.exp(-dt * 24)); this.hamA[i] = -this.ham[i] * .345; } }
    this.pos = S.pos; this.updateRoll(); const P = this.parts, run = this.pump = (this.pump || 0) + ((S.running ? 1 : 0) - (this.pump || 0)) * (1 - Math.exp(-ds * 3)), w = this.pw = (this.pw || 0) + ds * 2 * Math.PI * .75; P.tritt_l.rotation.x = run * (.10 + .13 * Math.sin(w)); P.tritt_r.rotation.x = run * (.10 - .13 * Math.sin(w)); if (!ice) this.sus = (this.sus || 0) + ((S.ped ? 1 : 0) - (this.sus || 0)) * (1 - Math.exp(-dt * 16)); P.pedal_2.rotation.x = (this.sus || 0) * .13; S.lever.forEach((v, i) => { P['hebel_' + i].rotation.y = (v - .5) * 1.1; });
    P.pendel.rotation.z = Math.sin(t * Math.PI * 2 / 1.6) * .075; if (!ice) { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60; P.zeiger_m.rotation.z = -m / 60 * 2 * Math.PI; P.zeiger_h.rotation.z = -(d.getHours() % 12 + m / 60) / 12 * 2 * Math.PI; }
    if (t > this.gust) { this.gust = t + rnd(5, 13); this.dv[0] += rnd(-.45, .45); this.dv[1] += rnd(-.45, .45); if (Math.random() < .5) S.creak && S.creak(); } for (let i = 0; i < 2; i++) { this.dv[i] += (-this.door[i] * 15 - this.dv[i] * .9) * ds; this.door[i] = clamp(this.door[i] + this.dv[i] * ds, -1.35, 1.35); } P.tuer_l.rotation.y = this.door[0]; P.tuer_r.rotation.y = this.door[1];
    if (!ice) { this.updateFly(dt, t); } const F = this.flyS, sees = this.fly.position.distanceTo(this.view.p) < 1.9; if (S.buzz && (F.k < 1) !== this.bz) { this.bz = F.k < 1; } S.buzz && S.buzz(this.bz && sees && !ice, clamp((this.fly.position.x - this.view.p.x) * 1.2, -1, 1));
    if (this.coin.visible && !ice) { this.coinT += dt / .85; const k = Math.min(1, this.coinT), a = this.coinFrom, b = new V3(.68, 1.043, .414); this.coin.position.lerpVectors(a, b, ease(k)); this.coin.position.y += Math.sin(k * Math.PI) * .085; const s = 1 - k; this.coin.rotation.set(s * 13, s * 5, Math.PI / 2); if (k >= 1) { this.coin.visible = false; this.coinOk(); } }
    /* Kamera */
    const V = this.view; if (this.goal) { const g = this.goal; g.k = Math.min(1, g.k + dt / g.dur); const k = g.k < .5 ? 4 * g.k ** 3 : 1 - (-2 * g.k + 2) ** 3 / 2; V.p.lerpVectors(g.p0, g.p, k); V.t.lerpVectors(g.t0, g.t, k); V.f = mix(g.f0, g.f, k); if (g.k >= 1) this.goal = null; this.lens(); V.focus = V.p.distanceTo(V.t); }
    else if (this.film && S.started) { const D = this.calm ? 20 : 11.5; this.filmT = (this.filmT || 0) + dt; if (this.filmT > D) { this.filmT = 0; this.shot = (this.shot + 1) % FILM.length; } const n = FILM[this.shot], k = this.calm ? .5 : this.filmT / D, q = this.shotAt(n, k); V.p.copy(q.p); V.t.copy(q.t); if (V.f !== q.f || this.cur !== n) { V.f = q.f; this.lens(); this.cur = n; } V.focus = this.rackAt(q, k); }
    else V.focus += (V.p.distanceTo(V.t) - V.focus) * (1 - Math.exp(-dt * 6));
    const c = this.cam, br = this.calm ? 0 : 1; c.position.copy(V.p); c.position.x += Math.sin(this.clock * .43) * .006 * br; c.position.y += Math.sin(this.clock * .61 + 1) * .005 * br; c.lookAt(V.t); c.updateMatrixWorld(); this.pu.focus.value = V.focus; this.pu.ap.value = clamp(.62 / Math.pow(V.focus, .55), .2, 1.25) * (this.film || V.focus < 1.6 ? 1 : .55); this.pu.cam.value.copy(c.position); c.getWorldDirection(this.pu.fwd.value); this.pu.inv.value.copy(c.matrixWorld).multiply(c.projectionMatrixInverse);
    S.listen && S.listen(c.position.distanceTo(new V3(0, 1, .4)), -c.position.x * .12 * Math.sign(c.position.z));
    this.draw();
  }
  draw() {
    const R = this.R, Q = this.Q, W = this.W, H = this.H, px = (m, t, k) => m.uniforms.px.value.set(1 / t.width, 1 / t.height); R.setRenderTarget(Q.main); R.setClearColor(0x000000, 1); R.clear(); R.render(this.scene, this.cam);
    if (this.night < .995) { this.pass(this.mVol, Q.vol); const b = this.mBlur.uniforms; b.t.value = Q.vol.texture; b.d.value.set(1 / Q.vol.width, 0); this.pass(this.mBlur, Q.vol2); b.t.value = Q.vol2.texture; b.d.value.set(0, 1 / Q.vol.height); this.pass(this.mBlur, Q.vol); this.volOn = true; } else if (this.volOn) { this.pass(this.mVol, Q.vol); this.volOn = false; }
    this.pass(this.mHalf, Q.half); this.pass(this.mDof, Q.dof);
    const d = this.mDown.uniforms; let src = Q.dof; Q.b.forEach((t, i) => { d.t.value = src.texture; d.th.value = i ? 0 : 1; px(this.mDown, src); this.pass(this.mDown, t); src = t; });
    const u = this.mUp.uniforms; for (let i = 3; i >= 0; i--) { u.a.value = Q.b[i].texture; u.b.value = (i === 3 ? Q.b[4] : Q.u[i + 1]).texture; px(this.mUp, i === 3 ? Q.b[4] : Q.u[i + 1]); this.pass(this.mUp, Q.u[i]); }
    this.mEnd.uniforms.uEx.value = mix(1.75, 1.75, U.uMix.value); this.pass(this.mEnd, null);
  }
}
function smooth(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
