/* ============================================================
   FURNITURE · the drawing room's seats, stands and stove
   Rococo pieces in white paint, gilt and rose silk; Art Nouveau
   armchairs in mahogany and moss velvet; a tiled Kachelofen and a
   gilt harp in the far corners. Everything is built from a few
   hand-made primitives, so it bakes into a handful of meshes.
   Returns the floor circles that guest and Empress walk around.
   ============================================================ */

export function buildFurniture(THREE, scene, mats, { HW, HD }){
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const obstacles = [];

  /* ── materials ── */
  const gilt = mats.gold, giltSoft = mats.goldSoft, paint = mats.creamPaint;
  const roseSilk = new THREE.MeshStandardMaterial({ color:0xe2a3a0, roughness:0.62 });
  const ivorySilk = new THREE.MeshStandardMaterial({ color:0xf3e6cf, roughness:0.6 });
  const mahogany = new THREE.MeshStandardMaterial({ color:0x5a2414, roughness:0.4 });
  const moss = new THREE.MeshStandardMaterial({ color:0x5d6e3a, roughness:0.9 });
  const marble = new THREE.MeshStandardMaterial({ color:0xece4d6, roughness:0.2 });
  const porcelain = new THREE.MeshStandardMaterial({ color:0xf6f2ea, roughness:0.25 });
  const cobalt = new THREE.MeshStandardMaterial({ color:0x2c4a8a, roughness:0.3 });
  const roseBloom = new THREE.MeshStandardMaterial({ color:0xee8a9a, roughness:0.7 });
  const whiteBloom = new THREE.MeshStandardMaterial({ color:0xfbf3ec, roughness:0.7 });
  const leaf = new THREE.MeshStandardMaterial({ color:0x4f6e34, roughness:0.8 });

  /* ── primitives ── */
  // a tube along a smooth curve whose radius varies along its length (legs, arms, scrolls)
  function sweep(pts, radii, { radial = 8, seg = 0, closed = false } = {}){
    const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(...p)), closed, 'centripetal');
    const N = seg || Math.max(10, pts.length * 5);
    const fr = curve.computeFrenetFrames(N, closed);
    const pos = [], nor = [], idx = [];
    const rAt = t => { const f = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f)), k = f - i; return radii[i] * (1 - k) + radii[i + 1] * k; };
    for (let i = 0; i <= N; i++) {
      const t = i / N, P = curve.getPointAt(t), r = radii.length > 1 ? rAt(t) : radii[0];
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const n = V3(0, 0, 0).addScaledVector(fr.normals[i], c).addScaledVector(fr.binormals[i], s).normalize();
        pos.push(P.x + n.x * r, P.y + n.y * r, P.z + n.z * r); nor.push(n.x, n.y, n.z);
      }
    }
    const row = radial + 1;
    for (let i = 0; i < N; i++) for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    if (!closed) for (const [i, sgn] of [[0, -1], [N, 1]]) {        // flat caps
      const P = curve.getPointAt(i / N), T = curve.getTangentAt(i / N).multiplyScalar(sgn), c = pos.length / 3;
      pos.push(P.x, P.y, P.z); nor.push(T.x, T.y, T.z);
      for (let j = 0; j <= radial; j++) { const k = (i * row + j) * 3; pos.push(pos[k], pos[k + 1], pos[k + 2]); nor.push(T.x, T.y, T.z); }
      for (let j = 0; j < radial; j++) sgn > 0 ? idx.push(c, c + 1 + j, c + 2 + j) : idx.push(c, c + 2 + j, c + 1 + j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }
  // a plump cushion: a superellipsoid, flat on its faces and soft at its edges
  function pillow(w, h, d, e = 0.32, sw = 18, sh = 10){
    const g = new THREE.SphereGeometry(1, sw, sh), p = g.attributes.position;
    const f = (s, k) => Math.sign(s) * Math.pow(Math.abs(s), k);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const sag = 1 - 0.18 * (Math.pow(Math.abs(x), 6) + Math.pow(Math.abs(z), 6));   // a little lower towards the edges
      p.setXYZ(i, f(x, e) * w / 2, f(y, e * 1.4) * h / 2 * sag, f(z, e) * d / 2);
    }
    g.computeVertexNormals();
    return g;
  }
  // a flat outline drawn by a function of t in [0,1] going round, extruded with a soft bevel
  function outline(fn, n = 48){ const s = new THREE.Shape(); for (let i = 0; i <= n; i++) { const [x, y] = fn(i / n); i ? s.lineTo(x, y) : s.moveTo(x, y); } return s; }
  function slab(shape, depth, bevel = 0.012, seg = 2, curveSegments = 6){
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: seg, curveSegments });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };
  const place = (g, x, z, ry, r) => { g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g); if (r) obstacles.push({ x, z, r }); return g; };

  /* the rococo back: a cartouche whose crest swells to a central shell */
  const cartouche = (w, h, inset = 0) => t => {
    const W = w / 2 - inset, H = h - inset * 1.6, base = inset * 0.6;
    // walk: bottom left → top crest → bottom right → back along the bottom
    if (t < 0.25) { const k = t / 0.25; return [-W * (1 - 0.1 * Math.sin(k * Math.PI)), base + k * H * 0.72]; }
    if (t < 0.75) {
      const k = (t - 0.25) / 0.5, x = -1 + 2 * k;
      const crest = 0.72 + 0.2 * Math.cos(x * Math.PI / 2) + 0.08 * Math.pow(Math.cos(x * Math.PI / 2), 12) - 0.05 * Math.sin(Math.abs(x) * Math.PI) ;
      return [x * W, base + H * crest];
    }
    if (t < 0.95) { const k = (t - 0.75) / 0.2; return [W * (1 - 0.1 * Math.sin((1 - k) * Math.PI)), base + (1 - k) * H * 0.72]; }
    const k = (t - 0.95) / 0.05; return [W - 2 * W * k, base];
  };
  /* the Art Nouveau back: tall, flaring, with an ogee crest */
  const ogee = (w, h, inset = 0) => t => {
    const W = w / 2 - inset, H = h - inset * 1.6, base = inset * 0.6;
    if (t < 0.25) { const k = t / 0.25; return [-W * (0.72 + 0.28 * k * k), base + k * H * 0.78]; }
    if (t < 0.75) {
      const k = (t - 0.25) / 0.5, x = -1 + 2 * k, ax = Math.abs(x);
      const crest = 0.78 + 0.22 * (1 - ax * ax) + 0.05 * Math.sin(ax * Math.PI * 1.5) * (1 - ax);
      return [x * W, base + H * crest];
    }
    if (t < 0.95) { const k = (t - 0.75) / 0.2; return [W * (0.72 + 0.28 * (1 - k) * (1 - k)), base + (1 - k) * H * 0.78]; }
    const k = (t - 0.95) / 0.05; return [W * 0.72 - 2 * W * 0.72 * k, base];
  };

  /* legs */
  const cabriole = (h, ox, oz) => sweep([[0, 0, 0], [ox * 0.045, -h * 0.22, oz * 0.045], [-ox * 0.01, -h * 0.6, -oz * 0.01], [ox * 0.02, -h * 0.92, oz * 0.02], [ox * 0.05, -h, oz * 0.05]],
    [0.034, 0.03, 0.019, 0.016, 0.026], { radial: 7 });
  const whiplash = (h, ox, oz) => sweep([[0, 0, 0], [ox * 0.02, -h * 0.35, oz * 0.02], [ox * 0.05, -h * 0.75, oz * 0.05], [ox * 0.09, -h, oz * 0.09]],
    [0.028, 0.024, 0.018, 0.014], { radial: 7 });

  /* ── a seat of either school: armchair, canapé or window banquette ── */
  function seat({ w, d, h = 0.44, back = 0.62, arms = true, school = 'rococo', silk = roseSilk }){
    const g = new THREE.Group();
    const rococo = school === 'rococo';
    const frame = rococo ? paint : mahogany, trim = rococo ? gilt : giltSoft, cover = rococo ? silk : moss;
    const legH = h - 0.12;
    // seat rail and cushion
    add(g, pillow(w, 0.09, d, 0.22, 16, 8), frame, 0, legH + 0.035, 0);
    add(g, pillow(w - 0.04, 0.1, d - 0.05, 0.34), cover, 0, legH + 0.11, 0.01);
    if (rococo) {                                      // gilt bead along the front rail, curving like a bow
      add(g, sweep([[-w / 2 + 0.02, legH + 0.03, d / 2 + 0.005], [-w / 4, legH + 0.005, d / 2 + 0.015], [0, legH - 0.01, d / 2 + 0.02], [w / 4, legH + 0.005, d / 2 + 0.015], [w / 2 - 0.02, legH + 0.03, d / 2 + 0.005]], [0.011], { radial: 5 }), trim);
      add(g, new THREE.SphereGeometry(0.03, 10, 8), trim, 0, legH - 0.015, d / 2 + 0.02);   // the little shell at the centre of the apron
    }
    // legs
    const lx = w / 2 - 0.05, lz = d / 2 - 0.05;
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const leg = add(g, rococo ? cabriole(legH, sx * 0.7, sz * 0.7) : whiplash(legH, sx * 0.6, sz * 0.6), frame, sx * lx, legH, sz * lz);
      if (rococo) add(g, new THREE.SphereGeometry(0.022, 8, 6), trim, sx * (lx + 0.035), 0.025, sz * (lz + 0.035));   // gilt toes
    }
    if (w > 1.3) for (const sz of [1, -1]) add(g, rococo ? cabriole(legH, 0, sz * 0.7) : whiplash(legH, 0, sz * 0.6), frame, 0, legH, sz * lz);
    // back
    if (back > 0) {
      const bw = w - 0.06, by = legH + 0.08, bz = -d / 2 + 0.03, tilt = -0.12;
      const shape = rococo ? cartouche(bw, back) : ogee(bw, back);
      const inner = rococo ? cartouche(bw, back, 0.06) : ogee(bw, back, 0.07);
      const ring = outline(shape, 64); ring.holes.push(new THREE.Path(outline(inner, 64).getPoints()));
      const bg = new THREE.Group(); bg.position.set(0, by, bz); bg.rotation.x = tilt; g.add(bg);
      add(bg, slab(ring, 0.04, 0.01), frame);
      add(bg, slab(outline(inner, 64), 0.03, 0.022, 3), cover, 0, 0, 0.005);
      if (rococo) {                                     // gilt shell atop the crest, and a fillet inside the frame
        add(bg, new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim, 0, back * 0.99, 0.01, Math.PI / 2, 0, 0);
        add(bg, sweep(outline(cartouche(bw, back, 0.035), 40).getPoints().map(p => [p.x, p.y, 0.028]), [0.007], { radial: 4, closed: true, seg: 80 }), trim);
      } else {                                          // a carved stem and a pair of leaves rising up the splat
        add(bg, sweep([[0, 0.06, 0.03], [0.035, back * 0.3, 0.035], [-0.025, back * 0.55, 0.035], [0, back * 0.78, 0.03]], [0.011, 0.009, 0.007, 0.006], { radial: 5 }), trim);
        for (const s of [-1, 1]) add(bg, pillow(0.1, 0.012, 0.032, 0.5, 10, 6), trim, s * 0.055, back * 0.22, 0.04, Math.PI / 2, 0, s * -0.9);
        add(bg, new THREE.SphereGeometry(0.03, 10, 8), trim, 0, back * 0.8, 0.035).scale.set(0.75, 1.3, 0.6);   // a tulip bud at the head of the stem
      }
    }
    // arms
    if (arms) for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 0.02), top = legH + 0.32;
      if (rococo) {
        add(g, sweep([[x, legH + 0.06, d / 2 - 0.06], [x + sx * 0.04, top - 0.1, d / 2 - 0.02], [x + sx * 0.03, top, d / 2 - 0.1]], [0.026, 0.022, 0.024], { radial: 6 }), frame);
        add(g, sweep([[x + sx * 0.03, top, d / 2 - 0.1], [x + sx * 0.02, top + 0.02, 0], [x, top + 0.09, -d / 2 + 0.06]], [0.024, 0.022, 0.02], { radial: 6 }), frame);
        add(g, pillow(0.07, 0.04, d * 0.45, 0.35, 10, 6), cover, x + sx * 0.025, top + 0.03, -0.02);
        add(g, new THREE.TorusGeometry(0.03, 0.009, 6, 12), trim, x + sx * 0.035, top - 0.01, d / 2 - 0.08, 0, Math.PI / 2, 0);
      } else {
        add(g, sweep([[x, legH + 0.06, d / 2 - 0.05], [x + sx * 0.05, top - 0.14, d / 2 - 0.02], [x + sx * 0.06, top, d / 2 - 0.12], [x + sx * 0.03, top + 0.04, -d / 4], [x, top + 0.14, -d / 2 + 0.05]],
          [0.026, 0.022, 0.026, 0.022, 0.02], { radial: 6 }), frame);
        add(g, pillow(0.075, 0.035, d * 0.42, 0.4, 10, 6), cover, x + sx * 0.05, top + 0.03, -0.03);
      }
    }
    return g;
  }

  /* the méridienne: a long rococo day-bed, back at one end, a bolster for her ladyship */
  function chaise(){
    const g = new THREE.Group(), L = 1.86, D = 0.74, legH = 0.3;
    add(g, pillow(L, 0.09, D, 0.22, 18, 8), paint, 0, legH + 0.035, 0);
    add(g, pillow(L - 0.06, 0.12, D - 0.06, 0.34, 20, 10), ivorySilk, 0, legH + 0.12, 0);
    add(g, sweep([[-L / 2 + 0.04, legH + 0.025, D / 2 + 0.005], [-L / 4, legH, D / 2 + 0.015], [L / 4, legH, D / 2 + 0.015], [L / 2 - 0.04, legH + 0.025, D / 2 + 0.005]], [0.011], { radial: 5 }), gilt);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      add(g, cabriole(legH, sx * 0.7, sz * 0.7), paint, sx * (L / 2 - 0.06), legH, sz * (D / 2 - 0.06));
      add(g, new THREE.SphereGeometry(0.022, 8, 6), gilt, sx * (L / 2 - 0.025), 0.025, sz * (D / 2 - 0.025));
    }
    // the scrolled head
    const head = new THREE.Group(); head.position.set(-L / 2 + 0.03, legH + 0.08, 0); head.rotation.set(0, Math.PI / 2, 0); g.add(head);
    const hw = D - 0.04, hh = 0.62;
    const ring = outline(cartouche(hw, hh), 64); ring.holes.push(new THREE.Path(outline(cartouche(hw, hh, 0.06), 64).getPoints()));
    const tilt = new THREE.Group(); tilt.rotation.x = -0.32; head.add(tilt);
    add(tilt, slab(ring, 0.045, 0.01), paint);
    add(tilt, slab(outline(cartouche(hw, hh, 0.06), 64), 0.03, 0.022, 3), ivorySilk, 0, 0, 0.005);
    add(tilt, sweep(outline(cartouche(hw, hh, 0.035), 40).getPoints().map(p => [p.x, p.y, 0.03]), [0.007], { radial: 4, closed: true, seg: 80 }), gilt);
    add(tilt, new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gilt, 0, hh * 0.99, 0.01, Math.PI / 2, 0, 0);
    // the bolster with gilt-tasselled ends, and a low scroll at the foot
    add(g, new THREE.CylinderGeometry(0.1, 0.1, D - 0.14, 18), roseSilk, -L / 2 + 0.22, legH + 0.26, 0, Math.PI / 2, 0, 0);
    for (const sz of [-1, 1]) add(g, new THREE.SphereGeometry(0.035, 10, 8), gilt, -L / 2 + 0.22, legH + 0.26, sz * (D / 2 - 0.06));
    add(g, sweep([[L / 2 - 0.03, legH + 0.06, D / 2 - 0.04], [L / 2 + 0.01, legH + 0.22, D / 4], [L / 2 - 0.02, legH + 0.26, 0], [L / 2 + 0.01, legH + 0.22, -D / 4], [L / 2 - 0.03, legH + 0.06, -D / 2 + 0.04]],
      [0.03, 0.035, 0.04, 0.035, 0.03], { radial: 8 }), paint);
    return g;
  }

  /* a guéridon: a turned gilt stand with a marble top, a porcelain vase and roses */
  function gueridon(h = 0.78, r = 0.27, vase = true){
    const g = new THREE.Group();
    const prof = [[0, 0], [0.2, 0], [0.2, 0.03], [0.09, 0.07], [0.05, 0.14], [0.035, 0.42], [0.06, 0.5], [0.03, 0.62], [0.05, h - 0.06], [0.1, h - 0.03], [0, h - 0.03]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(prof, 16), gilt);
    add(g, new THREE.CylinderGeometry(r, r, 0.04, 28), marble, 0, h, 0);
    add(g, new THREE.TorusGeometry(r + 0.004, 0.013, 6, 32), gilt, 0, h, 0, Math.PI / 2, 0, 0);
    if (vase) {
      const vp = [[0, 0], [0.06, 0], [0.065, 0.02], [0.05, 0.04], [0.09, 0.12], [0.1, 0.2], [0.07, 0.29], [0.045, 0.33], [0.06, 0.36], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a, b));
      add(g, new THREE.LatheGeometry(vp, 18), porcelain, 0, h + 0.02, 0);
      add(g, new THREE.TorusGeometry(0.098, 0.012, 6, 24), cobalt, 0, h + 0.2, 0, Math.PI / 2, 0, 0);
      add(g, new THREE.TorusGeometry(0.062, 0.008, 6, 20), gilt, 0, h + 0.38, 0, Math.PI / 2, 0, 0);
      const bloom = new THREE.IcosahedronGeometry(0.045, 1), sprig = new THREE.IcosahedronGeometry(0.03, 0);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, rr = i ? 0.06 + (i % 3) * 0.025 : 0, y = h + 0.44 + (i ? -0.02 * (i % 3) : 0.04);
        add(g, bloom, i % 3 === 1 ? whiteBloom : roseBloom, Math.cos(a) * rr, y, Math.sin(a) * rr);
        add(g, sprig, leaf, Math.cos(a + 1.2) * (rr + 0.05), y - 0.05, Math.sin(a + 1.2) * (rr + 0.05));
      }
    }
    return g;
  }

  /* an oval tea table on cabriole legs */
  function teaTable(){
    const g = new THREE.Group(), h = 0.58;
    const top = add(g, new THREE.CylinderGeometry(1, 1, 0.035, 36), marble, 0, h, 0); top.scale.set(0.42, 1, 0.28);
    const rim = add(g, new THREE.TorusGeometry(1, 0.03, 6, 40), gilt, 0, h, 0, Math.PI / 2, 0, 0); rim.scale.set(0.42, 0.28, 1);
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) add(g, cabriole(h - 0.02, sx * 0.8, sz * 0.8), gilt, sx * 0.26, h - 0.02, sz * 0.15);
    const pot = [[0, 0], [0.05, 0], [0.07, 0.04], [0.065, 0.09], [0.03, 0.12], [0.012, 0.15], [0, 0.15]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(pot, 14), porcelain, -0.1, h + 0.02, 0);
    add(g, sweep([[-0.035, h + 0.11, 0], [-0.0, h + 0.13, 0], [0.01, h + 0.15, 0]], [0.008], { radial: 4 }), porcelain, -0.1 + 0.08, 0, 0);
    for (const [x, z] of [[0.14, 0.05], [0.2, -0.07]]) {
      add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.008, 18), porcelain, x, h + 0.022, z);
      add(g, new THREE.CylinderGeometry(0.032, 0.022, 0.04, 14), porcelain, x, h + 0.045, z);
    }
    return g;
  }

  /* the Kachelofen: a tiled stove in white glaze and gilt, crowned with an urn */
  function kachelofen(){
    const g = new THREE.Group();
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#f6f1e6'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {          // raised tiles with a gilt rosette each
      const cx = i * 64 + 32, cy = j * 64 + 32;
      x.strokeStyle = '#c9a75c'; x.lineWidth = 3; x.strokeRect(i * 64 + 3, j * 64 + 3, 58, 58);
      x.fillStyle = '#e9dfcb'; x.fillRect(i * 64 + 8, j * 64 + 8, 48, 48);
      x.fillStyle = '#f9f6ef'; x.fillRect(i * 64 + 11, j * 64 + 11, 42, 42);
      x.fillStyle = '#c9a75c';
      for (let k = 0; k < 6; k++) { x.beginPath(); x.ellipse(cx + Math.cos(k * Math.PI / 3) * 8, cy + Math.sin(k * Math.PI / 3) * 8, 6, 3, k * Math.PI / 3, 0, Math.PI * 2); x.fill(); }
      x.beginPath(); x.arc(cx, cy, 4, 0, Math.PI * 2); x.fill();
    }
    const tiles = new THREE.CanvasTexture(c); tiles.colorSpace = THREE.SRGBColorSpace; tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
    const glaze = new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.25 });
    const lower = new THREE.BoxGeometry(1.0, 1.1, 0.76); lower.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 3; });
    add(g, new THREE.BoxGeometry(1.14, 0.16, 0.9), paint, 0, 0.08, 0);
    add(g, lower, glaze, 0, 0.71, 0);
    add(g, new THREE.BoxGeometry(1.12, 0.12, 0.88), paint, 0, 1.32, 0);
    add(g, new THREE.BoxGeometry(1.16, 0.035, 0.92), gilt, 0, 1.395, 0);
    const drum = new THREE.CylinderGeometry(0.4, 0.42, 1.05, 24, 1, true); drum.attributes.uv.array.forEach((v, i, a) => { a[i] = i % 2 ? v * 3 : v * 6; });
    add(g, drum, glaze, 0, 1.94, 0);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(g, new THREE.BoxGeometry(0.035, 1.0, 0.03), gilt, Math.cos(a) * 0.415, 1.94, Math.sin(a) * 0.415, 0, -a, 0); }
    const cap = [[0, 0], [0.5, 0], [0.5, 0.06], [0.44, 0.1], [0.46, 0.16], [0.3, 0.24], [0.12, 0.3], [0, 0.3]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(cap, 24), paint, 0, 2.46, 0);
    add(g, new THREE.TorusGeometry(0.47, 0.02, 6, 32), gilt, 0, 2.53, 0, Math.PI / 2, 0, 0);
    const urn = [[0, 0], [0.08, 0], [0.05, 0.05], [0.12, 0.14], [0.13, 0.22], [0.08, 0.3], [0.1, 0.33], [0.03, 0.4], [0.04, 0.46], [0, 0.48]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(urn, 16), gilt, 0, 2.76, 0);
    add(g, new THREE.BoxGeometry(0.46, 0.38, 0.03), new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 0.6 }), 0, 0.62, 0.385);   // the little iron door
    add(g, new THREE.BoxGeometry(0.5, 0.42, 0.02), gilt, 0, 0.62, 0.378);
    return g;
  }

  /* a pedal harp, gilt, in the corner by the music */
  function harp(){
    const g = new THREE.Group();
    const H = 1.72;
    const prof = [[0, 0], [0.16, 0], [0.16, 0.05], [0.12, 0.09], [0.13, 0.13], [0, 0.13]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(prof, 16), gilt);                       // the base
    add(g, sweep([[-0.1, 0.13, 0], [-0.1, H * 0.6, 0], [-0.1, H - 0.08, 0]], [0.04, 0.035, 0.04], { radial: 10 }), gilt);   // the column
    const capP = [[0, 0], [0.07, 0], [0.09, 0.08], [0.06, 0.14], [0.08, 0.2], [0, 0.22]].map(([a, b]) => new THREE.Vector2(a, b));
    add(g, new THREE.LatheGeometry(capP, 12), gilt, -0.1, H - 0.08, 0);
    // the soundboard: a tapering box slanting from the base up to the neck
    const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.13, 1.42, 4, 1), new THREE.MeshStandardMaterial({ color: 0xc58c4a, roughness: 0.35 }));
    sb.position.set(0.28, 0.82, 0); sb.rotation.set(0, Math.PI / 4, -0.42); g.add(sb);
    // the neck: an S-curve from the column top to the soundboard top
    add(g, sweep([[-0.1, H + 0.02, 0], [0.04, H - 0.02, 0], [0.22, H - 0.18, 0], [0.4, H - 0.14, 0], [0.55, H - 0.28, 0]], [0.035, 0.03, 0.028, 0.03, 0.035], { radial: 8 }), gilt);
    add(g, new THREE.TorusGeometry(0.05, 0.015, 6, 14), gilt, 0.58, H - 0.33, 0);
    // strings, a fan of hairlines
    const sp = [];
    for (let i = 0; i < 18; i++) {
      const k = i / 17, tx = -0.03 + k * 0.56, ty = H - 0.02 - 0.28 * k * k - 0.08 * Math.sin(k * Math.PI);
      const bx = 0.13 + k * 0.33, by = 0.18 + k * 1.15;
      sp.push(bx, by, 0, tx, ty - 0.05, 0);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const strings = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.7 }));
    g.add(strings);
    return g;
  }

  /* ── the arrangement ──────────────────────────────── */
  // by the fireplace: a pair of Art Nouveau armchairs turned towards each other and the room
  place(seat({ w: 0.7, d: 0.66, back: 0.74, school: 'nouveau' }), -2.1, -HD + 1.08, 0.5, 0.5);
  place(seat({ w: 0.7, d: 0.66, back: 0.74, school: 'nouveau' }), 2.1, -HD + 1.08, -0.5, 0.5);
  place(gueridon(0.66, 0.22), -3.0, -HD + 0.55, 0, 0.3);
  place(gueridon(0.66, 0.22), 3.0, -HD + 0.55, 0, 0.3);

  // the left wall: the méridienne beneath the salon hang
  place(chaise(), -HW + 0.48, 0.05, Math.PI / 2, 0);
  obstacles.push({ x: -HW + 0.48, z: -0.55, r: 0.5 }, { x: -HW + 0.48, z: 0.6, r: 0.5 });
  place(gueridon(0.6, 0.2), -HW + 0.4, -1.25, 0, 0.28);

  // the right wall: a canapé with two fauteuils and a tea table, a conversation in rose silk
  place(seat({ w: 1.76, d: 0.7, back: 0.66 }), HW - 0.45, 0, -Math.PI / 2, 0);
  obstacles.push({ x: HW - 0.45, z: -0.55, r: 0.48 }, { x: HW - 0.45, z: 0.55, r: 0.48 });
  place(teaTable(), HW - 1.45, 0, Math.PI / 2, 0.42);
  place(seat({ w: 0.66, d: 0.62, back: 0.6 }), HW - 1.5, 1.05, Math.PI - 0.35, 0.42);
  place(seat({ w: 0.66, d: 0.62, back: 0.6 }), HW - 1.5, -1.05, 0.35, 0.42);

  // the near corners: Art Nouveau again, an armchair and a guéridon by each window
  place(seat({ w: 0.68, d: 0.64, back: 0.72, school: 'nouveau' }), -HW + 0.7, HD - 0.85, Math.PI - 0.8, 0.46);
  place(gueridon(), -HW + 0.45, HD - 1.75, 0, 0.3);
  place(seat({ w: 0.68, d: 0.64, back: 0.72, school: 'nouveau' }), HW - 0.7, HD - 0.85, Math.PI + 0.8, 0.46);
  place(gueridon(), HW - 0.45, HD - 1.75, 0, 0.3);

  // under each window, a rococo banquette in ivory silk
  for (const x of [-4, 4]) place(seat({ w: 1.3, d: 0.42, h: 0.42, back: 0, arms: false, silk: ivorySilk }), x, HD - 0.3, Math.PI, 0);

  // the far corners: the stove and the harp
  place(kachelofen(), -HW + 0.78, -HD + 0.78, Math.PI / 4, 0.75);
  place(harp(), HW - 0.65, -HD + 0.75, -Math.PI / 2 - 0.5, 0.55);

  return { obstacles };
}
