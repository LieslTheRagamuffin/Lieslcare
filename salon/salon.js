/* ============================================================
   SALON DER KAISERIN · three.js drawing room for Lieslcare
   The chapters, quotations and plates are read at run time from
   ../index.html, so the Baedeker stays the single source of text.
   ============================================================ */
import * as THREE from 'three';
import { createLiesl } from './liesl.js';
import { createOkami } from './okami.js';
import { createAudience } from './audience.js';
import { buildFurniture } from './furniture.js';

const ROOT = '../';                 // the Baedeker lives one floor down
const IMG = 'img/';                 // stripped, resized copies of the portraits for textures
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)').matches;

/* ── Room dimensions (metres) ─────────────────────── */
const HW = 7, HD = 5, H = 5.6;      // half width (x), half depth (z), height
const EYE = 1.62;                   // the guest's eye height
const WAINSCOT = 1.1;

/* ── Court records: lift the content from the Baedeker ── */
const squash = s => (s || '').replace(/\s+/g, ' ').trim();
const text = el => el ? squash(el.textContent) : '';

async function readBaedeker(){
  const res = await fetch(ROOT + 'index.html', { cache:'no-cache' });
  if (!res.ok) throw new Error('index.html ' + res.status);
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const style = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n');
  const script = [...doc.querySelectorAll('script:not([src])')].map(s => s.textContent).join('\n');

  const chapters = {};
  doc.querySelectorAll('section.page').forEach(sec => {
    const q = s => sec.querySelector(s);
    const ep = q('blockquote.epigraph');
    const orig = ep && ep.querySelector('[lang]');
    const img = q('figure img');
    chapters[sec.id] = {
      id: sec.id, section: sec,
      eyebrow: text(q('.eyebrow')), numeral: text(q('.medallion')),
      title: text(q('h2')), subtitle: text(q('.subtitle')),
      quote: ep ? { original: text(orig), gloss: text(ep.querySelector('.gloss')), attrib: text(ep.querySelector('.attrib')) } : null,
      photo: img ? img.getAttribute('src') : null,
      photoAlt: img ? img.getAttribute('alt') : ''
    };
  });

  const ribbon = [...doc.querySelectorAll('.ribbon-links a[href^="#"]')].map(a => ({
    id: a.getAttribute('href').slice(1), label: a.getAttribute('aria-label') || text(a),
    html: a.innerHTML, decree: a.classList.contains('decree-link')
  }));

  const prec = doc.querySelector('.precedent');
  let precedent = null;
  if (prec) {
    const attrib = text(prec.querySelector('.attrib'));
    const clone = prec.cloneNode(true); clone.querySelectorAll('.attrib').forEach(n => n.remove());
    precedent = { text: text(clone), attrib };
  }

  /* the slideshow and plate registers are arrays in the Baedeker's script; read their src/alt pairs */
  const pairs = name => {
    const m = script.match(new RegExp('const ' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\];'));
    if (!m) return [];
    return [...m[1].matchAll(/src:'([^']+)',\s*alt:'((?:[^'\\]|\\.)*)'/g)].map(x => ({ src: x[1], alt: x[2].replace(/\\'/g, "'") }));
  };
  return { style, chapters, ribbon, precedent, slides: pairs('coverSlides'), precepts: pairs('precepts') };
}

/* ── DOM handles ──────────────────────────────────── */
const $ = id => document.getElementById(id);
const stage = $('stage'), enterBtn = $('enter'), ante = $('antechamber'), anteError = $('ante-error');
const hint = $('hint'), placard = $('placard'), placardWhat = $('placard-what'), placardRead = $('placard-read');
const reader = $('reader'), readerHost = $('reader-host'), readerClose = $('reader-close');
const lb = $('lightbox'), lbImg = $('lightbox-img'), lbTitle = $('lightbox-title'), lbCaption = $('lightbox-caption');
const lbCounter = $('lightbox-counter'), lbPrev = $('lightbox-prev'), lbNext = $('lightbox-next'), lbClose = $('lightbox-close');
const waltz = $('royal-waltz'), waltzToggle = $('waltz-toggle'), waltzIcon = $('waltz-icon');

function fail(msg){
  anteError.textContent = msg;
  anteError.style.display = 'block';
  enterBtn.style.display = 'none';
}

/* ── Court orchestra (same manners as the Baedeker) ── */
let waltzSilenced = false;
function startWaltz(){ if (waltzSilenced) return; waltz.volume = 0.4; waltz.play().catch(() => {}); }
function syncWaltz(){
  const playing = !waltz.paused;
  waltzIcon.className = playing ? 'ri-pause-mini-line' : 'ri-music-2-line';
  waltzToggle.setAttribute('aria-label', playing ? 'Pause the royal waltz' : 'Play the royal waltz');
}
waltzToggle.addEventListener('click', () => {
  if (waltz.paused) { waltzSilenced = false; startWaltz(); } else { waltzSilenced = true; waltz.pause(); }
});
waltz.addEventListener('play', syncWaltz);
waltz.addEventListener('pause', syncWaltz);

/* UI TEST ONLY */
class FakeR { constructor(){ const i = document.createElement('img'); i.src = innerWidth < 700 ? 'bg_phone.png' : 'bg_desktop.png'; i.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block'; i.draggable = false; this.domElement = i; this.capabilities = { getMaxAnisotropy: () => 8 }; this.shadowMap = {}; } setPixelRatio(){} setSize(){} compile(){} setAnimationLoop(f){ const go = () => { f(); requestAnimationFrame(go); }; requestAnimationFrame(go); } render(){} }
/* ── Renderer ─────────────────────────────────────── */
let renderer;
try {
  renderer = new FakeR({ antialias:true, powerPreference:'high-performance' });
} catch (e) {
  const c = document.createElement('canvas');
  const why = c.getContext('webgl2') ? 'webgl2 ok' : c.getContext('webgl') ? 'webgl1 only' : 'no webgl';
  fail('This browser cannot draw the salon. The Baedeker itself awaits you below.' + (location.search.includes('debug') ? ' [' + why + ': ' + e.message + ']' : ''));
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
stage.appendChild(renderer.domElement);
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120a06);
scene.fog = new THREE.Fog(0x1a0e08, 14, 30);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 60);

/* ── Little helpers ───────────────────────────────── */
function rng(seed){ return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  return t;
}
/* a plane whose UVs count metres / tile, so one repeating texture serves any size */
function tiledPlane(w, h, tileW, tileH){
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tileW, uv.getY(i) * h / tileH);
  return g;
}
const WALLS = {                     // rotation so local +z faces into the room
  far:   { rot: 0,            centre: new THREE.Vector3(0, 0, -HD) },
  near:  { rot: Math.PI,      centre: new THREE.Vector3(0, 0,  HD) },
  left:  { rot: Math.PI / 2,  centre: new THREE.Vector3(-HW, 0, 0) },
  right: { rot: -Math.PI / 2, centre: new THREE.Vector3( HW, 0, 0) }
};
function onWall(obj, wall, u, y, off = 0){
  const w = WALLS[wall], r = w.rot;
  const right = new THREE.Vector3(Math.cos(r), 0, -Math.sin(r));
  const normal = new THREE.Vector3(Math.sin(r), 0, Math.cos(r));
  obj.position.copy(w.centre).addScaledVector(right, u).addScaledVector(normal, off);
  obj.position.y = y;
  obj.rotation.y = r;
  return { right, normal };
}

/* ── Materials ────────────────────────────────────── */
const gold = new THREE.MeshStandardMaterial({ color:0xd8ad55, metalness:1, roughness:0.26 });
const goldSoft = new THREE.MeshStandardMaterial({ color:0xc99f4e, metalness:1, roughness:0.42 });
const creamPaint = new THREE.MeshStandardMaterial({ color:0xf1e7d2, roughness:0.6 });
const velvet = new THREE.MeshStandardMaterial({ color:0x6a0f13, roughness:0.82, side:THREE.DoubleSide });
const darkWood = new THREE.MeshStandardMaterial({ color:0x2a170c, roughness:0.5 });

/* ── Textures painted on canvas ───────────────────── */
function parquetTex(){
  return canvasTex(1024, 1024, (g, W, Hh) => {
    const r = rng(7), cols = 8, cw = W / cols, ph = 32, rows = Hh / ph;
    const tones = ['#7a4a26', '#875531', '#6e4122', '#93613a', '#7f4f2b', '#6a3d1f'];
    for (let c = 0; c < cols; c++) {
      const x0 = c * cw, s = (c % 2 ? -1 : 1) * cw * 0.5;
      const table = Array.from({ length: rows }, () => tones[Math.floor(r() * tones.length)]);
      for (let k = -3; k < rows + 3; k++) {
        const y = k * ph;
        g.save();
        g.beginPath();
        g.moveTo(x0, y); g.lineTo(x0 + cw, y + s); g.lineTo(x0 + cw, y + s + ph); g.lineTo(x0, y + ph); g.closePath();
        g.fillStyle = table[((k % rows) + rows) % rows]; g.fill();
        g.clip();
        for (let i = 0; i < 7; i++) {             // grain
          const t = (i + 0.5) / 7 * ph + (r() - 0.5) * 3;
          g.strokeStyle = `rgba(40,20,8,${0.08 + r() * 0.1})`; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x0, y + t); g.lineTo(x0 + cw, y + s + t); g.stroke();
        }
        g.restore();
        g.strokeStyle = 'rgba(30,14,5,.75)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + cw, y + s); g.stroke();
      }
      g.fillStyle = 'rgba(30,14,5,.8)'; g.fillRect(x0 - 1, 0, 2, Hh);
    }
  }, { repeat:true });
}

function damaskMotif(g, cx, cy, s, fill, line){
  g.save(); g.translate(cx, cy); g.scale(s, s);
  g.lineWidth = 0.025; g.strokeStyle = line; g.fillStyle = fill;
  for (const m of [1, -1]) {                         // ogee frame
    g.beginPath(); g.moveTo(0, -1);
    g.bezierCurveTo(m * 0.2, -0.78, m * 0.66, -0.62, m * 0.6, -0.16);
    g.bezierCurveTo(m * 0.55, 0.3, m * 0.12, 0.62, 0, 1);
    g.stroke();
  }
  g.beginPath(); g.ellipse(0, -0.2, 0.11, 0.36, 0, 0, Math.PI * 2); g.fill();     // central petal
  for (const m of [1, -1]) {
    g.beginPath(); g.moveTo(0, 0.12);                                              // side petals
    g.bezierCurveTo(m * 0.12, -0.05, m * 0.46, -0.12, m * 0.38, -0.46);
    g.bezierCurveTo(m * 0.3, -0.2, m * 0.14, -0.02, 0, 0.12); g.fill();
    g.beginPath(); g.moveTo(0, 0.3);                                               // base leaves
    g.bezierCurveTo(m * 0.18, 0.22, m * 0.42, 0.36, m * 0.3, 0.62);
    g.bezierCurveTo(m * 0.24, 0.44, m * 0.1, 0.38, 0, 0.42); g.fill();
    for (let i = 0; i < 5; i++) {                                                  // pearls along the frame
      const t = 0.2 + i * 0.13;
      g.beginPath(); g.arc(m * (0.52 - Math.abs(t - 0.45) * 0.5), -0.75 + t * 1.6, 0.03, 0, Math.PI * 2); g.fill();
    }
  }
  g.fillRect(-0.015, 0.1, 0.03, 0.7);
  g.restore();
}
function damaskTex(){
  return canvasTex(512, 512, (g, W) => {
    const grad = g.createLinearGradient(0, 0, 0, W);
    grad.addColorStop(0, '#8a1d1d'); grad.addColorStop(1, '#7c1818');
    g.fillStyle = grad; g.fillRect(0, 0, W, W);
    const r = rng(3);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.06})`; g.fillRect(r() * W, r() * W, 2, 2); }
    const fill = 'rgba(214,172,96,.22)', line = 'rgba(226,190,120,.42)';
    for (const [x, y] of [[0, 0], [W, 0], [0, W], [W, W], [W / 2, W / 2]]) damaskMotif(g, x, y, 118, fill, line);
    const sprig = 'rgba(214,172,96,.16)';
    for (const [x, y] of [[W / 2, 0], [W / 2, W], [0, W / 2], [W, W / 2]]) damaskMotif(g, x, y, 46, sprig, sprig);
  }, { repeat:true });
}

function boiserieTex(){
  return canvasTex(512, 384, (g, W, Hh) => {
    const grad = g.createLinearGradient(0, 0, 0, Hh);
    grad.addColorStop(0, '#f3ead7'); grad.addColorStop(1, '#e4d6bb');
    g.fillStyle = grad; g.fillRect(0, 0, W, Hh);
    const rect = (i, lw, col) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(i, i, W - 2 * i, Hh - 2 * i); };
    rect(30, 9, '#b48d43'); rect(27, 2, '#f7e6b6'); rect(64, 4, '#b48d43'); rect(70, 1.5, 'rgba(120,90,40,.5)');
    g.fillStyle = '#b48d43';
    for (const [x, y] of [[64, 64], [W - 64, 64], [64, Hh - 64], [W - 64, Hh - 64]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.ellipse(W / 2, Hh / 2, 34, 22, 0, 0, Math.PI * 2); g.lineWidth = 3; g.stroke();
  }, { repeat:true });
}

function ceilingTex(){
  return canvasTex(1024, 1024, (g, W) => {
    g.fillStyle = '#efe5d0'; g.fillRect(0, 0, W, W);
    const n = 2, c = W / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = i * c, y = j * c;
      g.strokeStyle = '#b8924a'; g.lineWidth = 16; g.strokeRect(x + 8, y + 8, c - 16, c - 16);
      g.strokeStyle = '#d9c08a'; g.lineWidth = 4; g.strokeRect(x + 40, y + 40, c - 80, c - 80);
      const cx = x + c / 2, cy = y + c / 2;
      g.fillStyle = 'rgba(184,146,74,.9)';
      for (let p = 0; p < 12; p++) {
        const a = p / 12 * Math.PI * 2;
        g.beginPath(); g.ellipse(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34, 26, 9, a, 0, Math.PI * 2); g.fill();
      }
      g.beginPath(); g.arc(cx, cy, 16, 0, Math.PI * 2); g.fill();
    }
  }, { repeat:true });
}

function rugTex(){
  return canvasTex(1024, 640, (g, W, Hh) => {
    g.fillStyle = '#5a1216'; g.fillRect(0, 0, W, Hh);
    const band = (i, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(i, i, W - 2 * i, Hh - 2 * i); };
    band(26, 52, '#1d2443'); band(6, 6, '#c9a35a'); band(54, 4, '#c9a35a'); band(80, 22, '#a8372f'); band(96, 4, '#e6cf9a');
    g.fillStyle = '#e6cf9a';                                        // diamonds in the navy border
    for (let x = 50; x < W - 30; x += 38) for (const y of [26, Hh - 26]) { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.fill(); }
    for (let y = 60; y < Hh - 40; y += 38) for (const x of [26, W - 26]) { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.fill(); }
    const r = rng(11);
    for (let y = 140; y < Hh - 120; y += 34) for (let x = 140 + (y / 34 % 2) * 17; x < W - 120; x += 34) {   // field of small boteh
      g.save(); g.translate(x, y); g.rotate(((x + y) / 34 % 2) ? 0.6 : -0.6);
      g.fillStyle = (x + y) % 3 ? 'rgba(201,163,90,.38)' : 'rgba(29,36,67,.5)';
      g.beginPath(); g.ellipse(0, 0, 4, 7, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(2, -7, 2, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const cx = W / 2, cy = Hh / 2;                                  // central medallion
    const lobes = (rx, ry, col, k) => { g.fillStyle = col; g.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.02) { const m = 1 + 0.12 * Math.cos(a * k); const x = cx + Math.cos(a) * rx * m, y = cy + Math.sin(a) * ry * m; a ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.fill(); };
    lobes(176, 116, '#1d2443', 12); lobes(160, 104, '#b8944f', 12); lobes(146, 94, '#6e1a1c', 16); lobes(100, 64, '#1d2443', 8);
    lobes(86, 54, '#b8944f', 8); lobes(70, 44, '#8f2a26', 8); lobes(34, 22, '#e0c88f', 6);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.fillStyle = i % 2 ? '#e0c88f' : '#b8944f';
      g.beginPath(); g.ellipse(cx + Math.cos(a) * 120, cy + Math.sin(a) * 76, 7, 4, a, 0, Math.PI * 2); g.fill(); }
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {   // corner spandrels
      g.fillStyle = '#1d2443'; g.beginPath(); g.ellipse(cx + sx * (W / 2 - 110), cy + sy * (Hh / 2 - 110), 80, 55, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b8944f'; g.beginPath(); g.ellipse(cx + sx * (W / 2 - 110), cy + sy * (Hh / 2 - 110), 40, 26, 0, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,240,220' : '0,0,0'},${r() * 0.07})`; g.fillRect(r() * W, r() * Hh, 2, 2); }   // wool
  });
}

function nightTex(){
  return canvasTex(1024, 512, (g, W, Hh) => {
    const grad = g.createLinearGradient(0, 0, 0, Hh);
    grad.addColorStop(0, '#060c1f'); grad.addColorStop(0.62, '#1c2b52'); grad.addColorStop(0.7, '#3a4a72'); grad.addColorStop(1, '#c9d3e6');
    g.fillStyle = grad; g.fillRect(0, 0, W, Hh);
    const r = rng(5);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.fillRect(r() * W, r() * Hh * 0.6, 1.5, 1.5); }
    const mg = g.createRadialGradient(W * 0.68, Hh * 0.2, 4, W * 0.68, Hh * 0.2, 80);
    mg.addColorStop(0, 'rgba(255,248,225,1)'); mg.addColorStop(0.25, 'rgba(255,245,215,.9)'); mg.addColorStop(0.3, 'rgba(200,210,255,.25)'); mg.addColorStop(1, 'rgba(200,210,255,0)');
    g.fillStyle = mg; g.fillRect(0, 0, W, Hh);
    g.fillStyle = '#0d1428';                                        // clipped garden yews against the snow
    for (let x = 20; x < W; x += 96) { g.beginPath(); g.moveTo(x, Hh * 0.8); g.lineTo(x + 22, Hh * 0.6 - r() * 20); g.lineTo(x + 44, Hh * 0.8); g.fill(); }
    g.fillStyle = '#dfe6f2'; g.fillRect(0, Hh * 0.8, W, Hh * 0.2);
  });
}

function glowTex(){
  return canvasTex(128, 128, (g, W) => {
    const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.2, 'rgba(255,214,140,.75)');
    gr.addColorStop(0.5, 'rgba(255,170,80,.18)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
  });
}
function flameTex(){
  return canvasTex(64, 128, (g, W, Hh) => {
    const gr = g.createRadialGradient(W / 2, Hh * 0.68, 2, W / 2, Hh * 0.6, Hh * 0.45);
    gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.35, 'rgba(255,214,120,.95)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(W / 2, 4);
    g.bezierCurveTo(W * 0.95, Hh * 0.55, W * 0.85, Hh * 0.95, W / 2, Hh * 0.95);
    g.bezierCurveTo(W * 0.15, Hh * 0.95, W * 0.05, Hh * 0.55, W / 2, 4); g.fill();
  });
}
function shadowTex(){
  return canvasTex(128, 128, (g, W) => {
    const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, W);
  }, { srgb:false });
}

/* text wrapping for plaques */
function wrapLines(g, str, maxW){
  const words = str.split(' '), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
const F = { cinzel: '"Cinzel", serif', garamond: '"EB Garamond", Georgia, serif' };

/* a parchment plaque carrying a chapter's title and its epigraph */
function plaqueTex(blocks, W = 1024){
  const pad = 64, maxW = W - pad * 2;
  const m = document.createElement('canvas').getContext('2d');
  let h = pad + 6;
  const laid = blocks.filter(b => b.text).map(b => {
    m.font = b.font; const lines = wrapLines(m, b.text, maxW);
    const top = h + (b.gap || 0); h = top + lines.length * b.lh;
    return { ...b, lines, top };
  });
  h += pad - 10;
  const tex = canvasTex(W, Math.ceil(h), (g, Ww, Hh) => {
    const grad = g.createLinearGradient(0, 0, Ww, Hh);
    grad.addColorStop(0, '#fffdf6'); grad.addColorStop(1, '#efe5cf');
    g.fillStyle = grad; g.fillRect(0, 0, Ww, Hh);
    g.strokeStyle = '#a8863d'; g.lineWidth = 4; g.strokeRect(14, 14, Ww - 28, Hh - 28);
    g.lineWidth = 1.5; g.strokeRect(26, 26, Ww - 52, Hh - 52);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const b of laid) {
      g.font = b.font; g.fillStyle = b.color;
      if (g.letterSpacing !== undefined) g.letterSpacing = b.spacing || '0px';
      b.lines.forEach((ln, i) => g.fillText(ln, Ww / 2, b.top + (i + 0.78) * b.lh));
      if (b.rule) { g.strokeStyle = '#a8863d'; g.lineWidth = 2; g.beginPath(); g.moveTo(Ww / 2 - 60, b.top + b.lines.length * b.lh + 14); g.lineTo(Ww / 2 + 60, b.top + b.lines.length * b.lh + 14); g.stroke(); }
    }
  });
  return { tex, aspect: h / W };
}
function chapterBlocks(ch){
  const q = ch.quote || {};
  return [
    { text: ch.eyebrow.toUpperCase(), font: `600 30px ${F.cinzel}`, lh: 42, color: '#7a5e22', spacing: '5px' },
    { text: ch.title, font: `italic 600 60px ${F.garamond}`, lh: 66, color: '#2b2118', gap: 6 },
    { text: ch.subtitle.toUpperCase(), font: `400 24px ${F.cinzel}`, lh: 34, color: '#6b5c48', gap: 4, spacing: '3px' },
    { text: q.original, font: `italic 400 38px ${F.garamond}`, lh: 48, color: '#5c4c3b', gap: 24 },
    { text: q.gloss, font: `400 30px ${F.garamond}`, lh: 40, color: '#5c4c3b', gap: 8 },
    { text: (q.attrib || '').toUpperCase(), font: `400 22px ${F.cinzel}`, lh: 34, color: '#7a5e22', gap: 12, spacing: '3px' }
  ];
}

/* a painted card for the chapters that carry no portrait */
function drawCrown(g, cx, cy, s, col){
  g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = col;
  g.beginPath(); g.moveTo(-1, 0.5); g.lineTo(-1, -0.3); g.lineTo(-0.5, 0.15); g.lineTo(0, -0.6); g.lineTo(0.5, 0.15); g.lineTo(1, -0.3); g.lineTo(1, 0.5); g.closePath(); g.fill();
  g.fillRect(-1, 0.58, 2, 0.22);
  for (const x of [-1, 0, 1]) { g.beginPath(); g.arc(x, x ? -0.42 : -0.74, 0.14, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function cardTex(ch, theme){
  return canvasTex(768, 1024, (g, W, Hh) => {
    if (theme === 'velvet') {
      g.fillStyle = '#241a16'; g.fillRect(0, 0, W, Hh);
      g.fillStyle = 'rgba(255,255,255,.05)';
      for (let x = 11; x < W; x += 22) for (let y = 11; y < Hh; y += 22) g.fillRect(x, y, 2, 2);
    } else {
      const gr = g.createRadialGradient(W / 2, Hh * 0.3, 40, W / 2, Hh / 2, Hh * 0.75);
      gr.addColorStop(0, '#9c2626'); gr.addColorStop(1, '#5e1414'); g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
    }
    const goldC = theme === 'velvet' ? '#c9a75c' : '#e4d3a8';
    g.strokeStyle = goldC; g.lineWidth = 6; g.strokeRect(34, 34, W - 68, Hh - 68); g.lineWidth = 2; g.strokeRect(52, 52, W - 104, Hh - 104);
    g.textAlign = 'center';
    if (theme === 'velvet') {
      g.beginPath(); g.arc(W / 2, 330, 92, 0, Math.PI * 2); g.lineWidth = 5; g.stroke();
      g.fillStyle = goldC; g.font = `700 96px ${F.cinzel}`; g.fillText(ch.numeral, W / 2, 364);
      drawCrown(g, W / 2, 170, 52, goldC);
    } else {
      g.fillStyle = '#7e2a23'; g.beginPath(); g.arc(W / 2, 300, 110, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#4a0f0c'; g.lineWidth = 8; g.stroke();
      drawCrown(g, W / 2, 304, 52, goldC);
    }
    g.fillStyle = goldC;
    if (g.letterSpacing !== undefined) g.letterSpacing = '6px';
    g.font = `600 28px ${F.cinzel}`; g.fillText(ch.eyebrow.toUpperCase(), W / 2, 520);
    if (g.letterSpacing !== undefined) g.letterSpacing = '0px';
    g.fillStyle = '#f7f1e4'; g.font = `italic 600 78px ${F.garamond}`;
    wrapLines(g, ch.title, W - 160).forEach((ln, i) => g.fillText(ln, W / 2, 620 + i * 86));
    if (ch.subtitle) {
      g.fillStyle = goldC; if (g.letterSpacing !== undefined) g.letterSpacing = '4px';
      g.font = `400 24px ${F.cinzel}`; wrapLines(g, ch.subtitle.toUpperCase(), W - 160).forEach((ln, i) => g.fillText(ln, W / 2, 760 + i * 36));
    }
  });
}

/* gilt inscription for the chimneypiece frieze */
function inscriptionTex(q){
  return canvasTex(2048, 300, (g, W) => {
    g.textAlign = 'center'; g.fillStyle = '#b8903f';
    g.shadowColor = 'rgba(60,40,10,.6)'; g.shadowOffsetY = 2; g.shadowBlur = 2;
    g.font = `italic 500 70px ${F.garamond}`;
    const lines = wrapLines(g, q.original, W - 160);
    lines.forEach((ln, i) => g.fillText(ln, W / 2, 110 + i * 78 - (lines.length - 1) * 30));
    if (g.letterSpacing !== undefined) g.letterSpacing = '6px';
    g.font = `400 30px ${F.cinzel}`; g.fillText(q.attrib.toUpperCase(), W / 2, 250);
  });
}

/* ── Pickable registry ────────────────────────────── */
const pickables = [];
function pickable(mesh, data){ mesh.userData.pick = data; pickables.push(mesh); return mesh; }

/* ── The room ─────────────────────────────────────── */
const tex = {};
function buildRoom(){
  tex.parquet = parquetTex(); tex.damask = damaskTex(); tex.boiserie = boiserieTex(); tex.ceiling = ceilingTex();
  tex.glow = glowTex(); tex.flame = flameTex(); tex.shadow = shadowTex();

  // floor (parquet tile = 3.2 m)
  const floor = new THREE.Mesh(tiledPlane(HW * 2, HD * 2, 3.2, 3.2), new THREE.MeshStandardMaterial({ map:tex.parquet, roughness:0.36, metalness:0 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor); pickable(floor, { kind:'floor' });

  const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 4.1), new THREE.MeshStandardMaterial({ map:rugTex(), roughness:0.95 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.006; scene.add(rug); pickable(rug, { kind:'floor' });

  // ceiling
  const ceil = new THREE.Mesh(tiledPlane(HW * 2, HD * 2, 3.5, 3.5), new THREE.MeshStandardMaterial({ map:tex.ceiling, roughness:0.8 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; scene.add(ceil); pickable(ceil, { kind:'none' });

  const wallMat = new THREE.MeshStandardMaterial({ map:tex.damask, roughness:0.86 });
  const boisMat = new THREE.MeshStandardMaterial({ map:tex.boiserie, roughness:0.55 });
  const TILE = 0.95;
  for (const [name, len] of [['far', HW * 2], ['left', HD * 2], ['right', HD * 2]]) {
    const w = new THREE.Mesh(tiledPlane(len, H, TILE, TILE), wallMat);
    onWall(w, name, 0, H / 2); scene.add(w); pickable(w, { kind:'none' });
  }
  // near wall with two arched windows cut through it
  const shape = new THREE.Shape();
  shape.moveTo(-HW, 0); shape.lineTo(HW, 0); shape.lineTo(HW, H); shape.lineTo(-HW, H); shape.closePath();
  const WIN = { w:1.6, sill:WAINSCOT + 0.05, spring:3.9, xs:[-4, 4] };
  for (const x of WIN.xs) {
    const hole = new THREE.Path(), r = WIN.w / 2;
    hole.moveTo(x - r, WIN.sill); hole.lineTo(x + r, WIN.sill); hole.lineTo(x + r, WIN.spring);
    hole.absarc(x, WIN.spring, r, 0, Math.PI, false); hole.lineTo(x - r, WIN.sill);
    shape.holes.push(hole);
  }
  const nearGeo = new THREE.ShapeGeometry(shape, 24);
  const uv = nearGeo.attributes.uv, pos = nearGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / TILE, pos.getY(i) / TILE);
  const near = new THREE.Mesh(nearGeo, wallMat);
  near.position.z = HD; near.rotation.y = Math.PI; scene.add(near); pickable(near, { kind:'none' });

  // wainscot, chair rail, skirting and cornice on all four walls
  for (const [name, len] of [['far', HW * 2], ['near', HW * 2], ['left', HD * 2], ['right', HD * 2]]) {
    const b = new THREE.Mesh(tiledPlane(len, WAINSCOT, 1.45, WAINSCOT), boisMat);
    onWall(b, name, 0, WAINSCOT / 2, 0.012); scene.add(b);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.07), gold); onWall(rail, name, 0, WAINSCOT, 0.03); scene.add(rail);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.05), darkWood); onWall(skirt, name, 0, 0.08, 0.025); scene.add(skirt);
    const corn = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 0.22), creamPaint); onWall(corn, name, 0, H - 0.15, 0.11); scene.add(corn);
    const cornG = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.27), gold); onWall(cornG, name, 0, H - 0.32, 0.13); scene.add(cornG);
    const cornG2 = new THREE.Mesh(new THREE.BoxGeometry(len, 0.035, 0.24), gold); onWall(cornG2, name, 0, H - 0.04, 0.12); scene.add(cornG2);
  }

  // pilasters
  const pil = (wall, u) => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.42, H - WAINSCOT - 0.32, 0.1), creamPaint); shaft.position.y = (H - WAINSCOT - 0.32) / 2 + WAINSCOT; g.add(shaft);
    for (const dx of [-0.13, 0, 0.13]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.025, H - WAINSCOT - 0.9, 0.03), goldSoft); f.position.set(dx, shaft.position.y, 0.055); g.add(f); }
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.16), gold); cap.position.y = H - 0.42; g.add(cap);
    const volute = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 8, 16), gold);
    for (const s of [-1, 1]) { const v = volute.clone(); v.position.set(s * 0.2, H - 0.5, 0.08); g.add(v); }
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.15), gold); base.position.y = WAINSCOT + 0.07; g.add(base);
    onWall(g, wall, u, 0, 0.05); g.position.y = 0; scene.add(g);
  };
  for (const u of [-5.8, -2.4, 2.4, 5.8]) pil('far', u);
  for (const u of [-6.1, -2.0, 2.0, 6.1]) pil('near', u);
  for (const u of [-4.1, 4.1]) { pil('left', u); pil('right', u); }

  buildWindows(WIN);
  buildFireplace();
  for (const x of [-3.5, 3.5]) buildChandelier(x, 0);
  buildTable();
  obstacles = buildFurniture(THREE, scene, { gold, goldSoft, creamPaint, darkWood }, { HW, HD }).obstacles;
  buildDust();

  // lights: candlelight from the chandeliers, embers in the hearth, a little cool moon at the windows
  scene.add(new THREE.HemisphereLight(0xffe0b0, 0x3a1a10, 0.5));
  const moon = new THREE.DirectionalLight(0x9fb4e6, 0.35); moon.position.set(0, 4, 12); scene.add(moon);
}

/* windows, snow and drapes */
let snow;
function buildWindows(WIN){
  const night = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshBasicMaterial({ map:nightTex(), fog:false }));
  night.position.set(0, 4.2, HD + 4.5); night.rotation.y = Math.PI; scene.add(night);

  const glass = new THREE.MeshStandardMaterial({ color:0xbfd2ff, roughness:0.05, metalness:0, transparent:true, opacity:0.1, depthWrite:false });
  const mullion = new THREE.MeshStandardMaterial({ color:0xf3ecdc, roughness:0.5 });
  for (const x of WIN.xs) {
    const r = WIN.w / 2, hgt = WIN.spring - WIN.sill;
    const pane = new THREE.Shape(); pane.moveTo(-r, 0); pane.lineTo(r, 0); pane.lineTo(r, hgt); pane.absarc(0, hgt, r, 0, Math.PI, false); pane.closePath();
    const gl = new THREE.Mesh(new THREE.ShapeGeometry(pane, 24), glass);
    gl.position.set(x, WIN.sill, HD + 0.15); gl.rotation.y = Math.PI; scene.add(gl);
    // glazing bars
    const bar = (w, h, px, py) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), mullion); m.position.set(x + px, WIN.sill + py, HD + 0.14); scene.add(m); };
    bar(0.05, hgt + r, 0, (hgt + r) / 2);
    for (const y of [0.9, 1.8, 2.7]) bar(WIN.w, 0.04, 0, y);
    // reveals (the thickness of the wall)
    const rev = (w, h, px, py, pz, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), creamPaint); m.position.set(x + px, py, pz); m.rotation.y = ry; scene.add(m); };
    rev(0.3, hgt, -r, WIN.sill + hgt / 2, HD + 0.15, Math.PI / 2);
    rev(0.3, hgt, r, WIN.sill + hgt / 2, HD + 0.15, -Math.PI / 2);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(WIN.w + 0.2, 0.06, 0.36), creamPaint); sill.position.set(x, WIN.sill, HD - 0.02); scene.add(sill);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 0.05, 0.05, 8, 32, Math.PI), gold); arch.position.set(x, WIN.spring, HD - 0.03); scene.add(arch);
    // drapes and a gilt pelmet
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.85, 5.0, 28, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.85 + 0.5; p.setZ(i, Math.sin(u * Math.PI * 7) * 0.05 + u * 0.04); }
      g.computeVertexNormals();
      const d = new THREE.Mesh(g, velvet); d.position.set(x + s * (r + 0.32), 2.5, HD - 0.12); d.rotation.y = Math.PI; scene.add(d);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16), gold); tie.position.set(x + s * (r + 0.32), 1.3, HD - 0.22); scene.add(tie);
    }
    const pel = new THREE.Mesh(new THREE.BoxGeometry(WIN.w + 1.6, 0.34, 0.22), velvet); pel.position.set(x, 5.0, HD - 0.14); scene.add(pel);
    const pelG = new THREE.Mesh(new THREE.BoxGeometry(WIN.w + 1.7, 0.05, 0.26), gold); pelG.position.set(x, 4.82, HD - 0.14); scene.add(pelG);
  }

  // snow falling in the palace garden
  const N = coarse ? 380 : 700, pts = new Float32Array(N * 3), r = rng(9);
  for (let i = 0; i < N; i++) { pts[i * 3] = (r() - 0.5) * 14; pts[i * 3 + 1] = r() * 7; pts[i * 3 + 2] = HD + 0.6 + r() * 3.5; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  snow = new THREE.Points(geo, new THREE.PointsMaterial({ map:tex.glow, size:0.07, color:0xeef3ff, transparent:true, depthWrite:false, fog:false }));
  scene.add(snow);
}

/* flames shared by chandeliers, candlesticks and the hearth */
const flames = [];
function addFlame(parent, x, y, z, scale = 1, colour = 0xffd38a){
  const f = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex.flame, color:colour, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true }));
  f.position.set(x, y, z); f.scale.set(0.035 * scale, 0.07 * scale, 1);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex.glow, color:0xffb866, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, opacity:0.55 }));
  halo.position.set(x, y, z); halo.scale.setScalar(0.22 * scale);
  parent.add(f, halo);
  flames.push({ f, halo, base:scale, seed:Math.random() * 100 });
}

const flickerLights = [];
const crystalSets = [];
function buildChandelier(x, z){
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 8), gold); rod.position.y = H - 0.35; g.add(rod);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold); canopy.position.y = H - 0.01; canopy.rotation.x = Math.PI; g.add(canopy);
  const rose = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 40), gold); rose.rotation.x = Math.PI / 2; rose.position.y = H - 0.02; g.add(rose);
  const prof = [[0, 0], [0.07, 0.02], [0.1, 0.08], [0.06, 0.16], [0.13, 0.28], [0.13, 0.33], [0.05, 0.42], [0.035, 0.58], [0.08, 0.66], [0.03, 0.78], [0, 0.8]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  const bal = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), gold); bal.position.y = 4.15; g.add(bal);

  const tiers = [{ r:0.78, y:4.3, n:8 }, { r:0.45, y:4.66, n:6 }];
  const crystal = new THREE.OctahedronGeometry(0.028, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.02, metalness:0.1, emissive:0xfff0cc, emissiveIntensity:0.42 });
  crystalMat.userData.noInk = true;          // crystals catch the light; ink would turn them to soot
  const drops = [];
  const candleMat = new THREE.MeshStandardMaterial({ color:0xfbf5e8, roughness:0.6, emissive:0xffe6b0, emissiveIntensity:0.15 });
  for (const t of tiers) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.62, 0.016, 8, 48), gold); ring.rotation.x = Math.PI / 2; ring.position.y = t.y + 0.12; g.add(ring);
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, t.y + 0.16, 0), new THREE.Vector3(t.r * 0.5, t.y - 0.12, 0), new THREE.Vector3(t.r * 0.95, t.y - 0.1, 0), new THREE.Vector3(t.r, t.y + 0.04, 0));
    const armGeo = new THREE.TubeGeometry(curve, 16, 0.014, 6, false);
    const cups = [];
    for (let i = 0; i < t.n; i++) {
      const a = i / t.n * Math.PI * 2 + (t.n === 6 ? Math.PI / 6 : 0);
      const arm = new THREE.Mesh(armGeo, gold); arm.rotation.y = a; g.add(arm);
      const cx = Math.cos(a) * t.r, cz = -Math.sin(a) * t.r;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.022, 0.05, 12), gold); cup.position.set(cx, t.y + 0.06, cz); g.add(cup);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.15, 10), candleMat); candle.position.set(cx, t.y + 0.16, cz); g.add(candle);
      addFlame(g, cx, t.y + 0.27, cz, 1);
      cups.push(new THREE.Vector3(cx, t.y + 0.03, cz));
      for (let k = 1; k <= 3; k++) drops.push(new THREE.Vector3(cx, t.y + 0.03 - k * 0.06, cz));
    }
    for (let i = 0; i < cups.length; i++) {          // swags of crystal between the cups
      const a = cups[i], b = cups[(i + 1) % cups.length];
      for (let k = 1; k < 7; k++) { const s = k / 7; const p = a.clone().lerp(b, s); p.y -= 0.16 * 4 * s * (1 - s); drops.push(p); }
    }
  }
  for (let ring = 0; ring < 4; ring++) {             // a cascade beneath the baluster
    const n = 10 - ring * 2, rr = 0.24 - ring * 0.05;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; drops.push(new THREE.Vector3(Math.cos(a) * rr, 4.12 - ring * 0.07, Math.sin(a) * rr)); }
  }
  const inst = new THREE.InstancedMesh(crystal, crystalMat, drops.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1.7, 1);
  drops.forEach((p, i) => { q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI, 0)); m4.compose(p, q, sc); inst.setMatrixAt(i, m4); });
  g.add(inst); crystalSets.push(inst);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), crystalMat); ball.position.y = 3.86; g.add(ball);

  const light = new THREE.PointLight(0xffc27a, 34, 0, 2); light.position.set(0, 4.25, 0); g.add(light);
  flickerLights.push({ light, base:34, seed:x });
}

function buildFireplace(){
  const g = new THREE.Group(); g.position.set(0, 0, -HD); scene.add(g);
  const marble = new THREE.MeshStandardMaterial({ map:canvasTex(512, 512, (c, W) => {
    c.fillStyle = '#efe8dc'; c.fillRect(0, 0, W, W); const r = rng(21);
    for (let i = 0; i < 18; i++) { c.strokeStyle = `rgba(120,110,100,${0.15 + r() * 0.25})`; c.lineWidth = 1 + r() * 2; c.beginPath(); c.moveTo(r() * W, 0); c.bezierCurveTo(r() * W, W * 0.3, r() * W, W * 0.7, r() * W, W); c.stroke(); }
  }), roughness:0.18 });
  const box = (w, h, d, x, y, z, mat = marble) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
  box(0.36, 1.0, 0.42, -1.05, 0.5, 0.21); box(0.36, 1.0, 0.42, 1.05, 0.5, 0.21);
  const lintel = box(2.46, 0.42, 0.42, 0, 1.18, 0.21);
  box(2.8, 0.08, 0.56, 0, 1.43, 0.25, marble);
  box(2.9, 0.025, 0.6, 0, 1.475, 0.25, gold);
  box(1.74, 1.0, 0.04, 0, 0.5, 0.02, new THREE.MeshStandardMaterial({ color:0x120806, roughness:1 }));
  box(1.74, 0.02, 0.4, 0, 0.01, 0.2, new THREE.MeshStandardMaterial({ color:0x1a0d08, roughness:1 }));
  box(3.0, 0.04, 0.95, 0, 0.02, 0.48, marble);
  for (const s of [-1, 1]) { box(0.06, 0.9, 0.06, s * 0.88, 0.5, 0.43, gold); }
  for (let i = 0; i < 3; i++) {                                      // logs and embers
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 10), new THREE.MeshStandardMaterial({ color:0x2a1408, roughness:0.9, emissive:0x5a1a04, emissiveIntensity:0.6 }));
    log.rotation.z = Math.PI / 2; log.rotation.y = (i - 1) * 0.25; log.position.set(0, 0.1 + (i === 1 ? 0.12 : 0), 0.22 + (i - 1) * 0.06); g.add(log);
  }
  const embers = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex.glow, color:0xff6a20, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, opacity:0.9 }));
  embers.position.set(0, 0.22, 0.25); embers.scale.set(1.5, 0.7, 1); g.add(embers);
  for (let i = 0; i < 6; i++) addFlame(g, -0.42 + i * 0.17, 0.32 + (i % 2) * 0.05, 0.24, 3.4 + (i % 3), 0xff9a3c);
  const fire = new THREE.PointLight(0xff7a2a, 7, 0, 2); fire.position.set(0, 0.55, 0.7); g.add(fire);
  flickerLights.push({ light:fire, base:7, seed:3, strong:true });

  for (const s of [-1, 1]) {                                         // candelabra on the mantel
    const prof = [[0, 0], [0.08, 0], [0.08, 0.02], [0.03, 0.06], [0.025, 0.3], [0.05, 0.34], [0.02, 0.36], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a, b));
    const stick = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), gold); stick.position.set(s * 1.05, 1.49, 0.3); g.add(stick);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), gold); bar.rotation.z = Math.PI / 2; bar.position.set(s * 1.05, 1.84, 0.3); g.add(bar);
    for (const dx of [-0.17, 0, 0.17]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8), new THREE.MeshStandardMaterial({ color:0xfbf5e8, roughness:0.6 }));
      c.position.set(s * 1.05 + dx, 1.92 + (dx ? 0 : 0.05), 0.3); g.add(c);
      addFlame(g, s * 1.05 + dx, 2.03 + (dx ? 0 : 0.05), 0.3, 0.9);
    }
  }
  return lintel;
}

let crown;
function buildTable(){
  const g = new THREE.Group(); scene.add(g);
  const prof = [[0, 0], [0.42, 0], [0.42, 0.04], [0.2, 0.08], [0.09, 0.14], [0.06, 0.4], [0.1, 0.5], [0.05, 0.62], [0.08, 0.74], [0.14, 0.78], [0, 0.78]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 24), gold));
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.05, 40), new THREE.MeshStandardMaterial({ color:0x7a2420, roughness:0.15 }));
  top.position.y = 0.8; g.add(top);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.022, 8, 48), gold); rim.rotation.x = Math.PI / 2; rim.position.y = 0.8; g.add(rim);
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), new THREE.MeshStandardMaterial({ color:0x8e1f1f, roughness:0.7 }));
  cushion.scale.set(0.3, 0.07, 0.3); cushion.position.y = 0.88; g.add(cushion);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 8), gold); t.position.set(x * 0.21, 0.84, z * 0.21); g.add(t); }

  crown = new THREE.Group(); crown.position.y = 0.95; g.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.105, 0.06, 32, 1, true), gold); band.material = gold; crown.add(band);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color:0x9c1c22, roughness:0.75 }));
  cap.position.y = 0.02; crown.add(cap);
  for (const a of [0, Math.PI / 2]) { const arch = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.012, 8, 24, Math.PI), gold); arch.rotation.y = a; arch.position.y = 0.025; crown.add(arch); }
  const pearl = new THREE.MeshStandardMaterial({ color:0xfff8ee, roughness:0.25 });
  const ruby = new THREE.MeshStandardMaterial({ color:0xb0102a, roughness:0.1, emissive:0x40030a });
  const emerald = new THREE.MeshStandardMaterial({ color:0x1f7a4a, roughness:0.1, emissive:0x062214 });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), pearl); p.position.set(Math.cos(a) * 0.11, 0.06, Math.sin(a) * 0.11); crown.add(p);
    const j = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), i % 2 ? ruby : emerald); j.position.set(Math.cos(a) * 0.112, 0, Math.sin(a) * 0.112); crown.add(j);
  }
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), gold); orb.position.y = 0.14; crown.add(orb);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.008), gold); cross.position.y = 0.18; crown.add(cross);
  const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.008), gold); crossB.position.y = 0.185; crown.add(crossB);

  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map:tex.shadow, transparent:true, depthWrite:false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; g.add(sh);
  pickable(top, { kind:'table' }); pickable(cushion, { kind:'table' });
  return g;
}

let dust;
function buildDust(){
  const N = coarse ? 160 : 320, p = new Float32Array(N * 3), r = rng(13);
  for (let i = 0; i < N; i++) { p[i * 3] = (r() - 0.5) * HW * 2; p[i * 3 + 1] = 0.5 + r() * 4.5; p[i * 3 + 2] = (r() - 0.5) * HD * 2; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  dust = new THREE.Points(geo, new THREE.PointsMaterial({ map:tex.glow, size:0.025, color:0xffd99a, transparent:true, opacity:0.55, blending:THREE.AdditiveBlending, depthWrite:false }));
  scene.add(dust);
}

/* ── Frames and paintings ─────────────────────────── */
function frameGeo(w, h, b, d){
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - b, -h / 2 - b); s.lineTo(w / 2 + b, -h / 2 - b); s.lineTo(w / 2 + b, h / 2 + b); s.lineTo(-w / 2 - b, h / 2 + b); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2); hole.lineTo(-w / 2, h / 2); hole.lineTo(w / 2, h / 2); hole.lineTo(w / 2, -h / 2); hole.closePath();
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth:d, bevelEnabled:true, bevelThickness:d * 0.7, bevelSize:b * 0.32, bevelSegments:3, curveSegments:1 });
}
function makeFrame(w, h, b, ornate){
  const g = new THREE.Group();
  const outer = new THREE.Mesh(frameGeo(w, h, b, b * 0.35), gold); g.add(outer);
  const inner = new THREE.Mesh(frameGeo(w, h, b * 0.22, b * 0.25), goldSoft); inner.position.z = 0.01; g.add(inner);
  if (ornate) {
    const ros = new THREE.Mesh(new THREE.SphereGeometry(b * 0.42, 12, 8), gold);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const r = ros.clone(); r.position.set(x * (w / 2 + b / 2), y * (h / 2 + b / 2), b * 0.45); r.scale.z = 0.5; g.add(r); }
    const crest = new THREE.Group(); crest.position.set(0, h / 2 + b * 1.05, b * 0.3);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(b * 0.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold); shell.scale.set(1.4, 0.9, 0.35); crest.add(shell);
    for (const s of [-1, 1]) { const sc = new THREE.Mesh(new THREE.TorusGeometry(b * 0.5, b * 0.12, 6, 14, Math.PI * 1.4), gold); sc.position.set(s * b * 1.6, -b * 0.2, 0); sc.rotation.z = s > 0 ? -0.6 : Math.PI + 0.6; crest.add(sc); }
    g.add(crest);
  }
  return g;
}
function paintingMaterial(map){
  return new THREE.MeshStandardMaterial({ map, roughness:0.55, emissive:0xffffff, emissiveMap:map, emissiveIntensity:0.22, color:0xffffff });
}
const loader = new THREE.TextureLoader();
function loadPhoto(name, fallback){
  return new Promise(resolve => {
    loader.load(IMG + name, t => resolve(t), undefined, () => {
      if (!fallback) return resolve(null);
      loader.load(ROOT + fallback, t => resolve(t), undefined, () => resolve(null));
    });
  }).then(t => { if (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; } return t; });
}

/* where each chapter hangs */
const HANG = {
  hommage:    { wall:'far',   u:0,    y:3.45, w:1.5,  h:2.0, b:0.19, plaqueW:1.36, plaqueTop:2.18 },
  banquet:    { wall:'left',  u:-2.1, y:3.05, w:1.35, h:1.8, b:0.16, plaqueW:1.2,  plaqueTop:1.88 },
  diversions: { wall:'left',  u:2.1,  y:3.05, w:1.35, h:1.8, b:0.16, plaqueW:1.2,  plaqueTop:1.88 },
  rituals:    { wall:'right', u:-2.1, y:3.05, w:1.35, h:1.8, b:0.16, plaqueW:1.2,  plaqueTop:1.88 },
  alchemy:    { wall:'right', u:2.1,  y:3.05, w:1.35, h:1.8, b:0.16, plaqueW:1.2,  plaqueTop:1.88 },
  decree:     { wall:'near',  u:0,    y:3.05, w:1.35, h:1.8, b:0.16, plaqueW:1.2,  plaqueTop:1.88 }
};
const SALON_SLOTS = [
  ['far', -4.1, 2.35], ['far', -4.1, 3.7], ['far', 4.1, 3.7], ['far', 4.1, 2.35],
  ['left', -2.1, 4.7], ['left', 0, 2.0], ['left', 0, 3.15], ['left', 0, 4.3], ['left', 2.1, 4.7],
  ['right', -2.1, 4.7], ['right', 0, 2.0], ['right', 0, 3.15], ['right', 0, 4.3], ['right', 2.1, 4.7]
];
const spots = {};                    // viewing places, by chapter id

function hangChapters(court){
  for (const [id, hg] of Object.entries(HANG)) {
    const ch = court.chapters[id];
    if (!ch) continue;
    const grp = new THREE.Group();
    const { normal } = onWall(grp, hg.wall, hg.u, hg.y, 0.02);
    scene.add(grp);
    grp.add(makeFrame(hg.w, hg.h, hg.b, true));
    const canvasMat = new THREE.MeshStandardMaterial({ color:0x2a1d14, roughness:0.8 });
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(hg.w, hg.h), canvasMat);
    pic.position.z = 0.02; grp.add(pic);
    pickable(pic, { kind:'chapter', id });
    grp.traverse(o => { if (o.isMesh && o !== pic) pickable(o, { kind:'chapter', id }); });

    if (ch.photo) {
      const name = ch.photo.split('/').pop();
      loadPhoto(name, ch.photo).then(t => { if (t) { pic.material = paintingMaterial(t); } });
    } else {
      pic.material = paintingMaterial(cardTex(ch, ch.section.querySelector('.velvetine') ? 'velvet' : 'red'));
    }

    // the plaque beneath: eyebrow, title and epigraph (the hommage's epigraph is carved on the chimneypiece)
    const blocks = id === 'hommage' ? chapterBlocks({ ...ch, quote:null }) : chapterBlocks(ch);
    const { tex: ptex, aspect } = plaqueTex(blocks);
    let pw = hg.plaqueW, ph = pw * aspect;
    const room = hg.plaqueTop - (WAINSCOT + 0.12);
    if (ph > room) { ph = room; pw = ph / aspect; }
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map:ptex, roughness:0.7, emissive:0xffffff, emissiveMap:ptex, emissiveIntensity:0.32 }));
    const pg = new THREE.Group(); onWall(pg, hg.wall, hg.u, hg.plaqueTop - ph / 2, 0.035); scene.add(pg);
    pg.add(plaque);
    const pf = makeFrame(pw, ph, 0.035, false); pf.position.z = -0.01; pg.add(pf);
    pickable(plaque, { kind:'chapter', id });

    const dist = id === 'hommage' ? 3.4 : 2.9;
    const at = grp.position.clone().addScaledVector(normal, dist);
    spots[id] = {
      x: at.x, z: at.z, yaw: Math.atan2(normal.x, normal.z),
      pitch: Math.atan2(hg.y - 0.45 - EYE, dist), centre: grp.position.clone(), normal, title: ch.title
    };
  }
  if (court.chapters.hommage && court.chapters.hommage.quote) {       // the Hoffmann epigraph, gilt on the frieze
    const ins = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.35), new THREE.MeshStandardMaterial({ map:inscriptionTex(court.chapters.hommage.quote), transparent:true, metalness:0.6, roughness:0.35, emissive:0xffffff, emissiveIntensity:0.12 }));
    ins.material.emissiveMap = ins.material.map;
    ins.position.set(0, 1.18, -HD + 0.425); scene.add(ins);
  }
}

function hangSalon(court){
  const used = new Set(Object.values(court.chapters).map(c => (c.photo || '').split('/').pop()));
  const slides = court.slides.filter(s => !used.has(s.src.split('/').pop()));
  slides.slice(0, SALON_SLOTS.length).forEach((s, i) => {
    const [wall, u, y] = SALON_SLOTS[i];
    loadPhoto(s.src.split('/').pop(), s.src).then(t => {
      if (!t) return;
      const a = t.image.width / t.image.height, box = 0.78;
      const w = a >= 1 ? box : box * a, h = a >= 1 ? box / a : box;
      const grp = new THREE.Group(); onWall(grp, wall, u, y, 0.02); scene.add(grp);
      grp.add(makeFrame(w, h, 0.075, false));
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paintingMaterial(t)); pic.position.z = 0.015; grp.add(pic);
      const data = { kind:'portrait', slide:s, index:i, centre:grp.position.clone(), normal:new THREE.Vector3(Math.sin(grp.rotation.y), 0, Math.cos(grp.rotation.y)) };
      grp.traverse(o => { if (o.isMesh) pickable(o, data); });
    });
  });
}

/* the precedent card on the crown table */
function setPrecedent(court){
  if (!court.precedent) return;
  const { tex: t, aspect } = plaqueTex([
    { text: court.precedent.text, font: `italic 400 40px ${F.garamond}`, lh: 50, color: '#2b2118' },
    { text: court.precedent.attrib.toUpperCase(), font: `400 24px ${F.cinzel}`, lh: 34, color: '#7a5e22', gap: 14, spacing: '3px' }
  ]);
  const w = 0.5, h = w * aspect;
  const g = new THREE.Group(); g.position.set(0, 0.86 + Math.sin(0.35) * h / 2, 0.36); g.rotation.x = -Math.PI / 2 + 0.35; scene.add(g);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map:t, roughness:0.7, emissive:0xffffff, emissiveMap:t, emissiveIntensity:0.32 }));
  g.add(card); g.add(makeFrame(w, h, 0.018, false));
  pickable(card, { kind:'table' });
}

/* ── The guest: position, gaze, gliding walk ──────── */
const guest = { x:0, z:3.9, yaw:0, pitch:0.12 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let obstacles = [];                 // floor circles round the furniture
function confine(x, z){
  x = clamp(x, -HW + 0.7, HW - 0.7); z = clamp(z, -HD + 1.25, HD - 0.6);
  const d = Math.hypot(x, z);                       // keep clear of the crown table
  if (d < 0.95) { const k = 0.95 / (d || 1); x = d ? x * k : 0.95; z *= k; }
  for (const o of obstacles) {                      // and step round the chairs rather than through them
    const dx = x - o.x, dz = z - o.z, dd = Math.hypot(dx, dz), r = o.r + 0.3;
    if (dd < r) { const k = r / (dd || 1); x = o.x + (dd ? dx : 1) * k; z = o.z + dz * k; }
  }
  return [clamp(x, -HW + 0.7, HW - 0.7), clamp(z, -HD + 1.25, HD - 0.6)];
}
let walk = null;
function angleTo(from, to){ let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d; }
function walkTo(x, z, yaw, pitch, onArrive){
  [x, z] = confine(x, z);
  hidePlacard();
  const to = { x, z, yaw: yaw === undefined ? guest.yaw : angleTo(guest.yaw, yaw), pitch: pitch === undefined ? guest.pitch : pitch };
  if (reduceMotion.matches) { Object.assign(guest, to); walk = null; onArrive && onArrive(); return; }
  const dist = Math.hypot(x - guest.x, z - guest.z), turn = Math.abs(to.yaw - guest.yaw);
  walk = { from:{ ...guest }, to, t:0, dur:clamp(dist / 1.6 + turn * 0.35, 0.45, 3.2), onArrive };
}
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function goToChapter(id, thenRead){
  const s = spots[id]; if (!s) return;
  walkTo(s.x, s.z, s.yaw, s.pitch, thenRead ? () => setTimeout(() => openReader(id), reduceMotion.matches ? 0 : 200) : null);
}
function atSpot(id){ const s = spots[id]; return s && Math.hypot(guest.x - s.x, guest.z - s.z) < 0.6; }

/* ── Pointer: drag to look, tap to stroll or choose ── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy){
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  return hit ? { hit, data: hit.object.userData.pick } : null;
}
let ptr = null, liesl = null;
stage.addEventListener('pointerdown', e => {
  ptr = { id:e.pointerId, x:e.clientX, y:e.clientY, sx:e.clientX, sy:e.clientY, moved:false };
  stage.setPointerCapture(e.pointerId);
  dismissHint();
});
stage.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id) { if (e.pointerType === 'mouse') hover(e); return; }
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  if (!ptr.moved && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 7) { ptr.moved = true; stage.classList.add('dragging'); walk = null; }
  if (ptr.moved) {
    const k = e.pointerType === 'touch' ? 0.0062 : 0.0042;
    guest.yaw += dx * k; guest.pitch = clamp(guest.pitch + dy * k * 0.85, -0.7, 0.95);
  }
  ptr.x = e.clientX; ptr.y = e.clientY;
});
function endPointer(e){
  if (!ptr || e.pointerId !== ptr.id) return;
  const tapped = !ptr.moved;
  stage.classList.remove('dragging'); ptr = null;
  if (tapped && e.type === 'pointerup') tap(e.clientX, e.clientY);
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
stage.addEventListener('wheel', e => {
  e.preventDefault(); walk = null;
  const step = -Math.sign(e.deltaY) * 0.45;
  [guest.x, guest.z] = confine(guest.x - Math.sin(guest.yaw) * step, guest.z - Math.cos(guest.yaw) * step);
}, { passive:false });

let hoverTick = 0;
function hover(e){
  if (++hoverTick % 3) return;
  const p = pick(e.clientX, e.clientY);
  const k = p && p.data.kind;
  stage.style.cursor = k === 'chapter' || k === 'portrait' || k === 'table' || k === 'liesl' ? 'pointer' : '';
}

function tap(cx, cy){
  const p = pick(cx, cy); if (!p) return;
  const d = p.data;
  if (d.kind === 'floor') walkTo(p.hit.point.x, p.hit.point.z);
  else if (d.kind === 'chapter') atSpot(d.id) ? openReader(d.id) : goToChapter(d.id, true);
  else if (d.kind === 'portrait') {
    const at = d.centre.clone().addScaledVector(d.normal, 1.9);
    walkTo(at.x, at.z, Math.atan2(d.normal.x, d.normal.z), Math.atan2(d.centre.y - EYE, 1.9) * 0.9,
      () => setTimeout(() => openPortrait(d.index), reduceMotion.matches ? 0 : 150));
  } else if (d.kind === 'table') walkTo(0, 1.75, 0, -0.38);
  else if (d.kind === 'liesl' && liesl) askLiesl();
}

/* keyboard: arrows and WASD to stroll */
const keys = new Set();
addEventListener('keydown', e => {
  if (lb.classList.contains('open')) {
    if (e.key === 'Escape') closeLightbox();
    if (lbMode === 'precepts') { if (e.key === 'ArrowLeft') lbPrev.click(); if (e.key === 'ArrowRight') lbNext.click(); }
    return;
  }
  if (reader.classList.contains('open')) { if (e.key === 'Escape') closeReader(); return; }
  if (audience && audience.isOpen()) return;
  if (e.target.closest && e.target.closest('input, textarea')) return;
  if (!ante.classList.contains('gone')) return;
  if (e.target.closest && e.target.closest('button, a') && (e.key === 'Enter' || e.key === ' ')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) { keys.add(e.key.toLowerCase()); walk = null; dismissHint(); e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

/* ── Hint and placard ─────────────────────────────── */
let hintTimer = null;
function dismissHint(){ if (!hint.classList.contains('gone')) { clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.add('gone'), 2500); } }
let placardFor = null;
function showPlacard(label, id){
  placardFor = id; placardWhat.textContent = label;
  placardWhat.lang = label === 'Kaiserin Liesl' ? 'de' : (id && court && court.chapters[id] && court.chapters[id].section.querySelector('h2[lang]') ? 'de' : 'en');
  placard.classList.add('show'); hint.classList.add('gone');
}
function hidePlacard(){ placardFor = null; placard.classList.remove('show'); }
placardRead.addEventListener('click', () => placardFor && openReader(placardFor));
function updatePlacard(){
  if (reader.classList.contains('open') || walk) return;
  let best = null, bestD = 9;
  const fwd = new THREE.Vector3(-Math.sin(guest.yaw), 0, -Math.cos(guest.yaw));
  for (const [id, s] of Object.entries(spots)) {
    const to = new THREE.Vector3(s.centre.x - guest.x, 0, s.centre.z - guest.z);
    const d = to.length(); to.normalize();
    if (d < 4.4 && fwd.dot(to) > 0.9 && d < bestD) { best = id; bestD = d; }
  }
  if (best && placardFor !== best) showPlacard(spots[best].title, best);
  else if (!best && placardFor && placardWhat.textContent !== 'Kaiserin Liesl') hidePlacard();
}

/* ── Reader: the Baedeker's own leaf, in a shadow root ── */
let court = null, shadow = null, lastFocus = null;
let audience = null, audienceHold = null;
function openReader(id, rubric){
  const ch = court.chapters[id]; if (!ch) return;
  if (!shadow) {
    shadow = readerHost.attachShadow({ mode:'open' });
    shadow.addEventListener('click', e => {
      const path = e.composedPath();
      const a = path.find(n => n.tagName === 'A');
      if (a && (a.getAttribute('href') || '').startsWith('#')) {
        e.preventDefault(); const target = a.getAttribute('href').slice(1);
        closeReader(); if (spots[target]) goToChapter(target, false);
        return;
      }
      const b = path.find(n => n.dataset && n.dataset.lightbox);
      if (b) openLightbox(b.dataset.lightbox);
    });
  }
  const leaf = ch.section.querySelector('.leaf').cloneNode(true);
  leaf.querySelectorAll('img[src]').forEach(img => { const s = img.getAttribute('src'); if (!/^(https?:|data:|\/)/.test(s)) img.setAttribute('src', ROOT + s); });
  const css = court.style.replace(/:root\b/g, ':host');
  shadow.innerHTML = `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/remixicon@3.5.0/fonts/remixicon.css"><style>${css}</style>
    <style>
      :host{ display:flex; flex:1; min-height:0; font-family:'EB Garamond', Georgia, serif; font-size:1.15rem; line-height:1.62; color:var(--ink); }
      .page{ flex:1; min-width:0; width:auto; height:auto; padding:0; display:flex; }
      .leaf{ max-width:none; }
      .page-content{ padding-top:clamp(2.6rem, 4vw, 3rem); }
    </style><section class="page" id="r-${id}"></section><slot></slot>`;
  shadow.querySelector('section').appendChild(leaf);
  reader.setAttribute('aria-label', ch.title);
  lastFocus = document.activeElement;
  reader.classList.add('open'); hidePlacard();
  const sc = shadow.querySelector('.page-scroll'); if (sc) sc.scrollTop = 0;
  readerClose.focus();
  if (rubric) {                                       // an audience answer: open at the passage she pointed to
    const h = [...shadow.querySelectorAll('article.rubric h3')].find(n => n.textContent.replace(/\s+/g, ' ').trim() === rubric);
    const art = h && h.closest('article');
    if (art) {
      art.style.outline = '2px solid var(--gold)'; art.style.outlineOffset = '6px';
      requestAnimationFrame(() => art.scrollIntoView({ block:'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' }));
    }
  }
}
function closeReader(){
  reader.classList.remove('open');
  if (shadow) shadow.innerHTML = '<slot></slot>';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
readerClose.addEventListener('click', closeReader);
reader.addEventListener('click', e => { if (e.target === reader) closeReader(); });

/* ── Lightbox: plates and portraits ───────────────── */
let lbMode = 'precepts', lbIdx = 0, lbFocus = null, lbList = [];
function renderLightbox(){
  if (lbMode === 'fountain') {
    lb.classList.add('single');
    lbTitle.textContent = 'Royal Water Levels';
    lbImg.src = ROOT + 'IMG_4900.jpeg';
    lbImg.alt = 'The water fountain, filled to the level the court requires';
    lbCaption.textContent = 'Fill precisely thus, that the Lebensbrunnen may murmur without interruption.';
    return;
  }
  const item = lbList[lbIdx]; if (!item) return;
  lb.classList.toggle('single', lbList.length < 2);
  lbTitle.textContent = lbMode === 'precepts' ? "Preparing Her Majesty's Sustenance" : 'Portrait of Her Majesty';
  lbImg.src = ROOT + item.src; lbImg.alt = item.alt;
  lbCaption.textContent = lbMode === 'precepts' ? item.alt + '. It is decreed that the sacred supplements be integrated thoroughly into the royal meal.' : item.alt + '.';
  lbCounter.textContent = (lbIdx + 1) + ' / ' + lbList.length;
}
function openLightbox(mode, idx = 0){
  lbMode = mode; lbIdx = idx; lbFocus = document.activeElement;
  lbList = mode === 'precepts' ? court.precepts : mode === 'portraits' ? salonSlides : [];
  renderLightbox(); lb.classList.add('open'); lbClose.focus();
}
function closeLightbox(){ lb.classList.remove('open'); if (lbFocus && lbFocus.focus) lbFocus.focus(); }
lbClose.addEventListener('click', closeLightbox);
lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });
lbPrev.addEventListener('click', () => { lbIdx = (lbIdx - 1 + lbList.length) % lbList.length; renderLightbox(); });
lbNext.addEventListener('click', () => { lbIdx = (lbIdx + 1) % lbList.length; renderLightbox(); });
let salonSlides = [];
function openPortrait(i){ openLightbox('portraits', i); }

/* ── Tour ribbon, built from the Baedeker's own ribbon ── */
function buildTour(court){
  const tour = $('tour');
  for (const r of court.ribbon) {
    if (!spots[r.id]) continue;
    const b = document.createElement('button');
    b.innerHTML = r.html; b.setAttribute('aria-label', 'Walk to the painting: ' + r.label);
    if (r.decree) b.classList.add('decree');
    b.addEventListener('click', () => { closeReader(); goToChapter(r.id, false); dismissHint(); });
    tour.appendChild(b);
  }
  const ask = document.createElement('button');               // the audience, for those who cannot catch her
  ask.innerHTML = '<i class="ri-chat-smile-2-fill cover-icon" aria-hidden="true"></i><span class="word">Ask Her</span>';
  ask.setAttribute('aria-label', 'Ask Her Majesty about her care');
  ask.addEventListener('click', () => { closeReader(); dismissHint(); askLiesl(); });
  tour.appendChild(ask);
}
function askLiesl(){
  if (!liesl) return audience && audience.open();
  const at = liesl.position();
  const dx = guest.x - at.x, dz = guest.z - at.z, dd = Math.hypot(dx, dz) || 1;
  liesl.attend(guest);
  walkTo(at.x + dx / dd * 1.5, at.z + dz / dd * 1.5, Math.atan2(dx, dz), -0.42,
    () => setTimeout(() => audience && audience.open(), reduceMotion.matches ? 0 : 150));
}

/* ── Resize ───────────────────────────────────────── */
function resize(){
  const a = innerWidth / innerHeight;
  camera.aspect = a; camera.fov = a < 0.75 ? 74 : a < 1.1 ? 68 : 60;
  camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);

/* ── The loop ─────────────────────────────────────── */
let last = performance.now(), elapsed = 0;
let frame = 0;
function tick(){
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05), still = reduceMotion.matches;
  last = now; elapsed += dt; const t = elapsed;
  frame++;
  if (walk) {
    walk.t += dt / walk.dur; const k = ease(Math.min(walk.t, 1));
    for (const p of ['x', 'z', 'yaw', 'pitch']) guest[p] = walk.from[p] + (walk.to[p] - walk.from[p]) * k;
    if (walk.t >= 1) { const cb = walk.onArrive; walk = null; cb && cb(); }
  }
  if (keys.size) {
    const sp = 2.1 * dt, tr = 1.9 * dt; let f = 0, s = 0;
    if (keys.has('arrowup') || keys.has('w')) f += sp;
    if (keys.has('arrowdown') || keys.has('s')) f -= sp;
    if (keys.has('a')) s -= sp; if (keys.has('d')) s += sp;
    if (keys.has('arrowleft')) guest.yaw += tr; if (keys.has('arrowright')) guest.yaw -= tr;
    const sy = Math.sin(guest.yaw), cy = Math.cos(guest.yaw);
    [guest.x, guest.z] = confine(guest.x - sy * f + cy * s, guest.z - cy * f - sy * s);
  }
  camera.position.set(guest.x, EYE, guest.z);
  camera.rotation.set(0, 0, 0); camera.rotateY(guest.yaw); camera.rotateX(guest.pitch);

  if (!still) {
    for (const fl of flames) {
      const n = 0.86 + 0.14 * Math.sin(t * 9.3 + fl.seed) * Math.sin(t * 5.1 + fl.seed * 1.7);
      fl.f.scale.set(0.035 * fl.base, 0.07 * fl.base * n, 1); fl.halo.material.opacity = 0.45 + 0.15 * n;
    }
    for (const L of flickerLights) L.light.intensity = L.base * (L.strong ? 0.8 + 0.2 * Math.sin(t * 7 + L.seed) * Math.sin(t * 3.3) : 0.95 + 0.05 * Math.sin(t * 6 + L.seed));
    for (const c of crystalSets) c.rotation.y = t * 0.04;
    const sp = snow.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      let y = sp.getY(i) - dt * (0.35 + (i % 7) * 0.05); if (y < 0) y += 7;
      sp.setY(i, y); sp.setX(i, sp.getX(i) + Math.sin(t * 0.7 + i) * dt * 0.08);
    }
    sp.needsUpdate = true;
    dust.rotation.y = t * 0.01; dust.position.y = Math.sin(t * 0.2) * 0.08;
    if (crown) crown.rotation.y = t * 0.25;
  }
  if (liesl) liesl.update(dt, t, guest, still);
  if (frame % 8 === 0) updatePlacard();
  if (!reader.classList.contains('open') && !lb.classList.contains('open')) renderer.render(scene, camera);
}

/* ── Opening the doors ────────────────────────────── */
async function main(){
  try {
    court = await readBaedeker();
  } catch (e) {
    fail('The court records could not be fetched, so the salon stays dark. The Baedeker itself awaits you below.');
    throw e;
  }
  await Promise.race([
    Promise.all([`600 30px ${F.cinzel}`, `400 24px ${F.cinzel}`, `italic 600 60px ${F.garamond}`, `italic 400 38px ${F.garamond}`, `400 30px ${F.garamond}`].map(f => document.fonts.load(f))),
    new Promise(r => setTimeout(r, 4000))
  ]).catch(() => {});

  buildRoom();
  hangChapters(court);
  salonSlides = (() => { const used = new Set(Object.values(court.chapters).map(c => (c.photo || '').split('/').pop())); return court.slides.filter(s => !used.has(s.src.split('/').pop())).slice(0, SALON_SLOTS.length); })();
  hangSalon(court);
  setPrecedent(court);
  buildTour(court);
  audience = createAudience({
    court, root: $('audience'),
    onWalk: id => goToChapter(id, false),
    onRead: (id, rubric) => openReader(id, rubric),
    onOpen: () => { hidePlacard(); keys.clear(); walk = null; if (liesl) { liesl.attend(guest); audienceHold = setInterval(() => liesl.attend(guest), 4000); } },
    onClose: () => { clearInterval(audienceHold); audienceHold = null; }
  });

  liesl = createLiesl(THREE, { shadowMap: tex.shadow, coarse, confine, bounds:{ x: HW - 1.0, zMin: -HD + 1.4, zMax: HD - 0.9 }, table:{ x:0, z:0, r:1.0 }, obstacles });
  scene.add(liesl.object);
  liesl.meshes.forEach(m => pickable(m, { kind:'liesl' }));

  // the Okami manner: flat tonal bands and brushed ink over everything
  const okami = createOkami(THREE);
  const inkRoom = okami.inkMaterial({ colour:0x1a0c07, width:0.0042, jag:0.8 });
  const inkLiesl = okami.inkMaterial({ colour:0x4a2412, width:0.0050, jag:0.9 });
  const lieslParts = new Set(); liesl.object.traverse(o => lieslParts.add(o));
  const inked = okami.celShade(scene, { keep: new Set(pickables), live: [liesl.object, crown, ...crystalSets], inkFor: o => lieslParts.has(o) ? inkLiesl : inkRoom });
  if (location.search.includes('debug')) console.info('okami', inked);

  resize();
  renderer.compile(scene, camera);
  renderer.setAnimationLoop(tick);

  enterBtn.disabled = false; enterBtn.textContent = 'Enter the Salon';
  enterBtn.focus();
  const enter = () => {
    ante.classList.add('gone'); startWaltz();
    setTimeout(() => { ante.style.display = 'none'; }, reduceMotion.matches ? 0 : 1100);
    hintTimer = setTimeout(() => hint.classList.add('gone'), 9000);
  };
  enterBtn.addEventListener('click', enter, { once:true });
  if (new URLSearchParams(location.search).has('enter')) enter();   // for previews and screenshots
  const v = new URLSearchParams(location.search).get('view');
  if (v && spots[v]) { const s = spots[v]; Object.assign(guest, { x:s.x, z:s.z, yaw:s.yaw, pitch:s.pitch }); }
  if (v === 'liesl') { const p = liesl.position(); Object.assign(guest, { x:p.x + 0.6, z:p.z + 1.4, yaw:Math.atan2(0.6, 1.4), pitch:-0.45 }); }
}
main();
