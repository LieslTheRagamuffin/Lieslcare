/* ============================================================
   KAISERIN LIESL · a procedural figure of Her Majesty
   Long-haired cream and apricot, pure white ruff, bib and paws,
   an apricot mask and forehead stripes, green-gold eyes, tufted
   ears and a plumed tail. Built from soft ellipsoids with a few
   tufted silhouettes, so it stays light enough for a phone.
   Units are metres. She faces +z in her own space.
   ============================================================ */

export function createLiesl(THREE, opts = {}){
  const S = 1.18;                                   // a touch larger than life, as befits the court
  const coarse = !!opts.coarse;
  const SHELLS = opts.shells ?? 0;                   // fur shells are off in the cel-shaded salon; the ink gives the tufts

  /* ── palette (sRGB, converted to linear for vertex colours) ── */
  const C = hex => new THREE.Color(hex);
  const WHITE = C(0xfbf6ee), CREAM = C(0xf2dcc0), CREAM2 = C(0xeccba2), APRICOT = C(0xe2a167),
        DEEP = C(0xcf8040), PINK = C(0xeaa4a2), BLUSH = C(0xf0c6b8);
  const mix = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
  const sm = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  /* ── a little value noise for tufts ── */
  const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  function vnoise(x, y, z){
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
             L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w);
  }

  /* ── an ellipsoid baked into her space, with fluff and colour ── */
  function ell(rx, ry, rz, cx, cy, cz, { fluff = 0, freq = 34, colour, seg = 26, droop = 0 } = {}){
    const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
    const p = g.attributes.position, col = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3);
    const n = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i) * rx, p.getY(i) * ry, p.getZ(i) * rz);
      n.set(v.x / (rx * rx), v.y / (ry * ry), v.z / (rz * rz)).normalize();
      nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
      if (fluff) {
        const wx = v.x + cx, wy = v.y + cy, wz = v.z + cz;
        const k = 0.55 * vnoise(wx * freq, wy * freq, wz * freq) + 0.45 * vnoise(wx * freq * 2.3 + 7, wy * freq * 2.3, wz * freq * 2.3);
        v.addScaledVector(n, fluff * (k - 0.25));
        if (droop) v.y -= droop * Math.max(0, -n.y + 0.2) * k;     // long fur hangs a little
      }
      v.x += cx; v.y += cy; v.z += cz;
      p.setXYZ(i, v.x, v.y, v.z);
      const c = colour(v.x, v.y, v.z);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));   // the smooth form's normals: clean tonal bands over tufted fur
    return g;
  }
  function merge(list){
    let nv = 0, ni = 0;
    for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
    const idx = new Uint32Array(ni); let ov = 0, oi = 0;
    for (const g of list) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, ov * 3); nor.set(g.attributes.normal.array, ov * 3);
      uv.set(g.attributes.uv.array, ov * 2); col.set(g.attributes.color.array, ov * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.getX(i) + ov;
      else for (let i = 0; i < c; i++) idx[oi++] = i + ov;
      ov += c; g.dispose();
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.setAttribute('color', new THREE.BufferAttribute(col, 3));
    m.setIndex(new THREE.BufferAttribute(idx, 1));
    return m;
  }
  function shellOf(geo, off){
    const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * off, p.getY(i) + n.getY(i) * off, p.getZ(i) + n.getZ(i) * off);
    return g;
  }

  /* ── materials: one soft coat, a few shells of strands ── */
  const strands = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), img = g.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const v = Math.pow(Math.random(), 0.8) * 255;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 9);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  })();
  const coat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:0.92, metalness:0, color:0xe8e2da });
  const SOFT = { selfLit:0.24, ramp:[128, 255] };     // in the cel-shaded salon: two gentle bands, and a little light of her own
  coat.userData = { ...SOFT };
  const faceCoat = coat.clone(); faceCoat.userData = { selfLit:0.26, ramp:[172, 255] };   // gentler bands on her face, so the markings read as markings
  const shellMats = Array.from({ length: SHELLS }, (_, i) => new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:0.95, metalness:0, alphaMap:strands, alphaTest:0.42 + i * (0.42 / SHELLS),
    color: new THREE.Color(1, 1, 1).multiplyScalar(0.98 + i * 0.05)
  }));
  const SHELL_GAP = 0.0085;

  /* ── body colouring, in her space (rest pose) ── */
  const bodyCol = (x, y, z) => {
    let c = CREAM.clone();
    c = mix(c, CREAM2, sm(0.23, 0.31, y) * 0.9);                       // warmer along the back
    c = mix(c, APRICOT, sm(0.27, 0.33, y) * sm(-0.05, -0.28, z) * 0.35); // a breath of apricot over the croup
    c = mix(c, WHITE, sm(0.14, 0.085, y));                             // pale underside
    c = mix(c, WHITE, sm(0.06, 0.18, z) * sm(0.31, 0.22, y) * (1 - 0.65 * sm(0.05, 0.11, Math.abs(x)))); // the white bib
    return c;
  };
  const ruffCol = (x, y, z) => mix(WHITE, CREAM, Math.min(1, sm(0.045, 0.1, Math.abs(x)) * 0.75 + sm(0.31, 0.38, y) * 0.45 + sm(0.17, 0.1, z) * 0.6));
  const blob = (x, y, z, cx, cy, cz, r) => Math.exp(-(((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (r * r)));
  const headCol = (x, y, z) => {                                       // her mask, from the portrait: all soft edges
    const front = sm(0.29, 0.36, z);
    let c = mix(CREAM, CREAM2, 0.15 + 0.35 * sm(0.37, 0.44, y));
    const crown = sm(0.37, 0.44, y) * sm(0.2, 0.33, z);
    c = mix(c, APRICOT, crown * 0.25);                                 // a warm wash over the crown
    const mid = Math.exp(-((x / (0.011 + 0.02 * sm(0.37, 0.44, y))) ** 2)) * sm(0.352, 0.385, y) * sm(0.27, 0.35, z);
    c = mix(c, APRICOT, mid * 0.62);                                    // the stripe down her forehead
    c = mix(c, DEEP, mid * 0.3 * sm(0.37, 0.41, y));
    const faint = Math.exp(-(((Math.abs(x) - 0.024 - (y - 0.38) * 0.35) / 0.0045) ** 2)) * sm(0.375, 0.41, y) * sm(0.29, 0.34, z);
    c = mix(c, APRICOT, faint * 0.3);                                  // faint tabby lines beside it, fading into cream
    c = mix(c, APRICOT, Math.exp(-((x / 0.012) ** 2)) * sm(0.338, 0.35, y) * sm(0.372, 0.35, y) * front * 0.75); // the bridge of her nose
    c = mix(c, mix(APRICOT, DEEP, 0.3), (blob(x, y, z, 0.026, 0.352, 0.37, 0.016) + blob(x, y, z, -0.026, 0.352, 0.37, 0.016)) * 0.5); // warmth below the eyes
    c = mix(c, WHITE, sm(0.334, 0.312, y) * front * 0.9);              // white chin
    return c;
  };
  const cheekCol = (x, y, z) => mix(mix(CREAM, CREAM2, 0.35), WHITE, sm(0.34, 0.29, y) * 0.75);
  const muzzleCol = (x, y, z) => mix(mix(CREAM, APRICOT, 0.12 + 0.25 * sm(0.33, 0.346, y)), WHITE, sm(0.334, 0.318, y) * 0.85);
  const earCol = (x, y, z) => mix(APRICOT, DEEP, sm(0.42, 0.48, y));
  const legCol = (x, y, z) => mix(CREAM, WHITE, sm(0.15, 0.1, y));
  const pawCol = () => WHITE;

  /* ── pivots in her space ── */
  const HIP = new THREE.Vector3(0, 0.19, -0.13);
  const NECK = new THREE.Vector3(0, 0.29, 0.19);
  const TAIL = new THREE.Vector3(0, 0.25, -0.25);
  const LEG_TOP = 0.205, LEG_LEN = LEG_TOP - 0.018;
  const shoulders = [new THREE.Vector3(0.062, LEG_TOP, 0.14), new THREE.Vector3(-0.062, LEG_TOP, 0.14)];
  const hips = [new THREE.Vector3(0.072, LEG_TOP, -0.15), new THREE.Vector3(-0.072, LEG_TOP, -0.15)];

  const meshes = [];
  function furred(geo, pivot, parent, { shells = true, gap = SHELL_GAP, mat = coat } = {}){
    geo.translate(-pivot.x, -pivot.y, -pivot.z);
    const m = new THREE.Mesh(geo, mat); parent.add(m); meshes.push(m);
    if (shells) for (let i = 0; i < SHELLS; i++) { const s = new THREE.Mesh(shellOf(geo, gap * (i + 1)), shellMats[i]); parent.add(s); meshes.push(s); }
    return m;
  }

  /* ── rig ── */
  const root = new THREE.Group(); root.name = 'Kaiserin Liesl';
  const scaler = new THREE.Group(); scaler.scale.setScalar(S); root.add(scaler);
  const body = new THREE.Group(); body.position.copy(HIP); scaler.add(body);
  const torso = new THREE.Group(); body.add(torso);

  furred(merge([
    ell(0.128, 0.118, 0.235, 0, 0.205, -0.005, { fluff:0.022, freq:30, colour:bodyCol, droop:0.01 }),
    ell(0.088, 0.105, 0.105, 0.064, 0.185, -0.15, { fluff:0.024, freq:30, colour:bodyCol, droop:0.012 }),   // haunches ("britches")
    ell(0.088, 0.105, 0.105, -0.064, 0.185, -0.15, { fluff:0.024, freq:30, colour:bodyCol, droop:0.012 }),
    ell(0.102, 0.12, 0.1, 0, 0.225, 0.16, { fluff:0.03, freq:22, colour:ruffCol, droop:0.025 }),            // the white ruff
    ell(0.085, 0.08, 0.08, 0, 0.29, 0.18, { fluff:0.024, freq:24, colour:ruffCol })                         // mane under the chin
  ]), HIP, torso);

  /* head: a broad round face. Only her outline is inked (a smooth hidden silhouette),
     so the markings, eyes and muzzle are drawn in colour alone, as in her portrait */
  const neck = new THREE.Group(); neck.position.copy(NECK).sub(HIP); body.add(neck);
  const head = new THREE.Group(); head.name = 'head'; neck.add(head);
  const HEAD = { c:[0, 0.356, 0.285], r:[0.098, 0.086, 0.088] };
  const PADS = [[0.015, 0.332, 0.36, 0.021, 0.016, 0.012], [-0.015, 0.332, 0.36, 0.021, 0.016, 0.012]];
  const CHIN = [0, 0.316, 0.351, 0.017, 0.011, 0.013];
  const frontOf = ([cx, cy, cz, rx, ry, rz], x, y) => { const q = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2; return q > 0 ? cz + rz * Math.sqrt(q) : -1; };
  const faceZ = (x, y) => Math.max(frontOf([...HEAD.c, ...HEAD.r], x, y), ...PADS.map(p => frontOf(p, x, y)), frontOf(CHIN, x, y));
  const quiet = m => { m.userData.noInk = true; return m; };       // no ink line on anything inside the face
  quiet(furred(merge([
    ell(...HEAD.r, ...HEAD.c, { fluff:0.004, freq:40, colour:headCol, seg:40 }),
    ell(0.046, 0.04, 0.042, 0.055, 0.333, 0.298, { fluff:0.009, freq:30, colour:cheekCol }),
    ell(0.046, 0.04, 0.042, -0.055, 0.333, 0.298, { fluff:0.009, freq:30, colour:cheekCol }),
    ell(0.075, 0.062, 0.055, 0, 0.372, 0.235, { fluff:0.008, freq:30, colour:headCol })
  ]), NECK, head, { gap:0.0035, mat:faceCoat }));
  quiet(furred(merge([
    ...PADS.map(([x, y, z, a, b, c]) => ell(a, b, c, x, y, z, { colour:muzzleCol, seg:20 })),
    ell(CHIN[3], CHIN[4], CHIN[5], CHIN[0], CHIN[1], CHIN[2], { colour:() => WHITE, seg:16 })
  ]), NECK, head, { shells:false, mat:faceCoat }));
  { // the silhouette that carries her ink: one smooth, round, slightly smaller shape hidden inside the fur
    const g = new THREE.SphereGeometry(1, 36, 26), p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
      const widen = 1 + 0.3 * Math.pow(Math.max(0, -ny), 1.2) * Math.max(0, 0.4 + 0.6 * nz);   // the cheeks
      const x = nx * 0.097 * widen, y = 0.354 + ny * (ny < 0 ? 0.071 : 0.082), z = 0.282 + nz * 0.084;
      p.setXYZ(i, x, y, z);
      const c = headCol(x, y, z); col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    g.translate(-NECK.x, -NECK.y, -NECK.z);
    head.add(new THREE.Mesh(g, faceCoat));
  }

  /* a small pink nose on an apricot bridge */
  const nose = quiet(new THREE.Mesh(new THREE.SphereGeometry(0.0098, 18, 12), new THREE.MeshStandardMaterial({ color:0xdf9a92, roughness:0.4 })));
  nose.material.userData = { selfLit:0.18, ramp:[150, 255] };
  { const p = nose.geometry.attributes.position;                   // softly triangular: broad on top, narrowing to the philtrum
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 + 0.28 * y / 0.0098)); }
    nose.geometry.computeVertexNormals(); }
  nose.scale.set(1.2, 0.72, 0.62); nose.position.set(0, 0.347, faceZ(0, 0.347) + 0.0028).sub(NECK); head.add(nose); meshes.push(nose);

  /* a fine mouth: the philtrum, then a soft curve each way */
  const lineMat = new THREE.MeshStandardMaterial({ color:0xbb8678, roughness:0.8 }); lineMat.userData = { selfLit:0.15, noInk:true };
  const onFace = (x, y, lift = 0.0007) => new THREE.Vector3(x, y, faceZ(x, y) + lift).sub(NECK);
  for (const pts of [[[0, 0.3405], [0, 0.3355], [0, 0.3318]], ...[1, -1].map(s => [[0, 0.3318], [s * 0.0055, 0.3298], [s * 0.011, 0.3304], [s * 0.0155, 0.3322]])]) {
    const m = quiet(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => onFace(x, y))), 12, 0.0007, 5), lineMat));
    head.add(m);
  }

  /* round green-gold eyes: pale olive with a golden ring, large soft pupils, a calm hooded lid */
  const ER = 0.0195;
  const eyeGeo = new THREE.SphereGeometry(ER, 40, 36); eyeGeo.rotateX(Math.PI / 2);   // the pole looks forward, so the rings are concentric
  { const p = eyeGeo.attributes.position, col = new Float32Array(p.count * 3);
    const PUP = C(0x161009), INNER = C(0xb8c398), MID = C(0x9cab72), GOLD = C(0xd4a454), RIM = C(0x6a5434);
    for (let i = 0; i < p.count; i++) {
      const th = Math.acos(Math.max(-1, Math.min(1, p.getZ(i) / ER)));   // angle from the front
      let c = mix(INNER, MID, sm(0.55, 0.8, th));
      c = mix(c, GOLD, sm(0.8, 0.96, th));
      c = mix(c, RIM, sm(1.02, 1.16, th));
      c = mix(c, PUP, sm(0.53, 0.46, th));
      col.set([c.r, c.g, c.b], i * 3);
    }
    eyeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  const eyeMat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:0.1, metalness:0 });
  eyeMat.userData = { selfLit:0.3, ramp:[175, 255], noInk:true };
  const glintMat = new THREE.MeshBasicMaterial({ color:0xfffdf6 });
  const lidCol = mix(CREAM2, APRICOT, 0.3), rimCol = C(0x9a6644);
  const lidMat = new THREE.MeshStandardMaterial({ color:lidCol, roughness:0.9 }); lidMat.userData = { ...SOFT, noInk:true };
  const lidRimMat = new THREE.MeshStandardMaterial({ color:rimCol, roughness:0.9 }); lidRimMat.userData = { selfLit:0.15, noInk:true };
  const HOOD = 0.37;                                                   // her resting lid: calm, a little lowered
  const eyes = [];
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.set(s * 0.039, 0.367, faceZ(s * 0.039, 0.367) - 0.0062).sub(NECK); e.rotation.set(-0.05, s * 0.32, 0); head.add(e);
    const sq = new THREE.Group(); sq.scale.set(1, 1, 0.62); e.add(sq);          // a gently domed eye, set into the face
    const ball = quiet(new THREE.Mesh(eyeGeo, eyeMat)); sq.add(ball);
    const rim = quiet(new THREE.Mesh(new THREE.TorusGeometry(ER * 0.93, 0.0009, 5, 40), lidRimMat)); rim.position.z = ER * 0.37; sq.add(rim);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 8, 6), glintMat); glint.position.set(s * -0.0045, 0.0055, ER * 0.62); e.add(glint);
    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.0012, 6, 4), glintMat); glint2.position.set(s * 0.004, -0.004, ER * 0.6); e.add(glint2);
    const lid = new THREE.Group(); lid.rotation.z = s * 0.07; sq.add(lid);    // the lid droops a touch towards the nose
    const lidSwing = new THREE.Group(); lid.add(lidSwing);
    const dome = quiet(new THREE.Mesh(new THREE.SphereGeometry(ER * 1.1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidMat)); lidSwing.add(dome);
    const edge = quiet(new THREE.Mesh(new THREE.TorusGeometry(ER * 1.1, 0.0011, 5, 40), lidRimMat)); edge.rotation.x = Math.PI / 2; lidSwing.add(edge);
    meshes.push(ball);
    eyes.push({ group:e, lid:lidSwing, ball });
  }

  /* tufted ears with pink insides and apricot tips */
  const ears = [];
  const pinkMat = new THREE.MeshStandardMaterial({ color:0xeba7a4, roughness:0.6, side:THREE.DoubleSide });
  const tuftMat = new THREE.MeshStandardMaterial({ color:0xf6e6d2, roughness:0.9 });
  pinkMat.userData = { ...SOFT, noInk:true }; tuftMat.userData = { ...SOFT, noInk:true };
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.set(s * 0.056, 0.41, 0.272).sub(NECK); e.rotation.set(-0.12, s * 0.3, -s * 0.36); head.add(e);
    const outer = new THREE.ConeGeometry(0.044, 0.07, 14, 3, true); outer.scale(1, 1, 0.42); outer.translate(0, 0.031, -0.004);
    { const p = outer.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 + 0.25 * Math.sin(Math.min(1, y / 0.066) * Math.PI))); } } // rounded flanks
    { const p = outer.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const c = earCol(0, 0.41 + p.getY(i), 0); col.set([c.r, c.g, c.b], i * 3); } outer.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    outer.computeVertexNormals();
    const om = new THREE.Mesh(outer, new THREE.MeshStandardMaterial({ vertexColors:true, roughness:0.9, side:THREE.DoubleSide })); e.add(om);
    om.material.userData = { ...SOFT };
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.058, 12, 1, true, -Math.PI * 0.45, Math.PI * 0.9), pinkMat);
    inner.position.set(0, 0.027, 0.006); inner.scale.set(1, 1, 0.3); e.add(inner);
    for (let k = 0; k < 4; k++) {                                       // the tufts (furnishings) inside the ear
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.04, 5), tuftMat);
      t.position.set((k - 1.5) * 0.01, 0.014, 0.012); t.rotation.set(0.55, 0, (k - 1.5) * 0.3); e.add(t);
    }
    const lynx = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.022, 5), new THREE.MeshStandardMaterial({ color:0xd88b4c, roughness:0.9 }));
    lynx.position.y = 0.072; e.add(lynx);
    meshes.push(om, inner);
    ears.push({ group:e, base:e.rotation.clone(), side:s });
  }

  /* long white whiskers, a few over the brows too */
  { const pts = [];
    const strand = (a, d, n = 4) => { const c = new THREE.CatmullRomCurve3([a, a.clone().addScaledVector(d, 0.5).add(new THREE.Vector3(0, 0.004, 0)), a.clone().add(d)]); const q = c.getPoints(n); for (let i = 0; i < n; i++) pts.push(q[i], q[i + 1]); };
    for (const s of [1, -1]) {
      for (let k = 0; k < 6; k++) {
        const x = s * (0.022 + (k % 2) * 0.006), y = 0.335 - Math.floor(k / 2) * 0.0045 - (k % 2) * 0.002;
        strand(new THREE.Vector3(x, y, faceZ(x, y)).sub(NECK), new THREE.Vector3(s * (0.15 + k * 0.008), 0.02 - k * 0.011, -0.03 + k * 0.004));
      }
      for (let k = 0; k < 2; k++) { const x = s * (0.03 + k * 0.012), y = 0.392; strand(new THREE.Vector3(x, y, faceZ(x, y)).sub(NECK), new THREE.Vector3(s * (0.05 + k * 0.01), 0.045, -0.01)); }
    }
    const w = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color:0xfffcf4, transparent:true, opacity:0.85 }));
    head.add(w); }
  /* legs: soft columns ending in white mittens with pink pads */
  const padMat = new THREE.MeshStandardMaterial({ color:0xe99a98, roughness:0.5 });
  padMat.userData = { ...SOFT };
  function makeLeg(top, parent, back){
    const pivot = new THREE.Group(); pivot.position.copy(top).sub(HIP); parent.add(pivot);
    const r = back ? 0.036 : 0.032;
    const parts = [ell(r, LEG_LEN / 2 + 0.01, r, top.x, top.y - LEG_LEN / 2 + 0.004, top.z, { fluff:0.012, freq:46, colour:legCol, seg:16 }),
                   ell(0.033, 0.02, 0.042, top.x, 0.02, top.z + 0.012, { fluff:0.004, freq:60, colour:pawCol, seg:16 })];
    furred(merge(parts), top, pivot, { shells: !coarse });
    for (const [dx, dz, s] of [[0, 0.01, 0.011], [-0.014, 0.03, 0.006], [0, 0.036, 0.006], [0.014, 0.03, 0.006]]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), padMat); pad.scale.y = 0.35;
      pad.position.set(top.x + dx, 0.002, top.z + dz).sub(top); pivot.add(pad);
    }
    return pivot;
  }
  const front = shoulders.map(p => makeLeg(p, body, false));
  const back = hips.map(p => makeLeg(p, body, true));

  /* the plume: one continuous mesh, bent along a chain of nine joints each frame */
  const tailRoot = new THREE.Group(); tailRoot.position.copy(TAIL).sub(HIP); body.add(tailRoot);
  const tail = [];
  const NT = 9, SEG = 0.046, TLEN = NT * SEG;
  { let parent = tailRoot;
    for (let i = 0; i < NT; i++) {
      const seg = new THREE.Group(); seg.position.z = i ? -SEG : 0; parent.add(seg);
      tail.push(seg); parent = seg;
    }
  }
  const plume = (() => {
    const TR = 22, TL = 76, BASE = 0.03;                 // radial and lengthwise divisions; the root starts inside the croup
    const nv = (TL + 1) * (TR + 1);
    const rest = new Float32Array(nv * 3), restN = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const seg = new Uint8Array(nv), wt = new Float32Array(nv);
    for (let j = 0; j <= TL; j++) {
      const f = j / TL, d = -BASE + f * (TLEN + BASE + 0.02);         // distance along the chain
      const g = Math.max(0, d) / TLEN;
      let r = 0.026 + 0.032 * Math.sin(Math.min(1, g * 1.1) * Math.PI * 0.92);
      if (g > 0.84) r *= Math.sqrt(Math.max(0, 1 - Math.pow((g - 0.84) / 0.2, 2)));   // a rounded tip
      if (j === TL) r = 0;
      const s = Math.max(0, d) / SEG, i0 = Math.min(NT - 1, Math.floor(s));
      for (let k = 0; k <= TR; k++) {
        const a = k / TR * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const tuft = Math.pow(vnoise(ca * 2.6 + 3, sa * 2.6, g * 11), 2.4);  // flame-like tufts of plume
        const rr = r * (1 + (0.18 + 0.32 * g) * tuft);
        const v = j * (TR + 1) + k;
        rest.set([ca * rr, sa * rr * 0.95, -d], v * 3);
        restN.set(j === TL ? [0, 0, -1] : [ca, sa, 0], v * 3);
        const ring = 0.13 * (0.5 + 0.5 * Math.cos(g * NT * Math.PI));
        const c = mix(mix(mix(CREAM2, APRICOT, 0.25 + g * 0.6), DEEP, ring), CREAM, sm(0.2, -0.9, sa) * 0.35);
        col.set([c.r, c.g, c.b], v * 3); uv.set([k / TR, f], v * 2);
        seg[v] = i0; wt[v] = i0 >= NT - 1 ? 0 : sm(0, 1, s - i0);
      }
    }
    const idx = [];
    for (let j = 0; j < TL; j++) for (let k = 0; k < TR; k++) {
      const a = j * (TR + 1) + k, b = a + TR + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(restN.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('inkNormal', geo.attributes.normal);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -TLEN / 2), TLEN);
    const mesh = new THREE.Mesh(geo, coat); tailRoot.add(mesh); meshes.push(mesh);

    const M = Array.from({ length: NT }, () => new THREE.Matrix4());
    const e0 = new Float32Array(16 * NT);
    function bend(){
      for (let i = 0; i < NT; i++) { tail[i].updateMatrix(); if (i) M[i].multiplyMatrices(M[i - 1], tail[i].matrix); else M[0].copy(tail[0].matrix); e0.set(M[i].elements, i * 16); }
      const P = geo.attributes.position.array, N = geo.attributes.normal.array;
      for (let v = 0; v < nv; v++) {
        const i = seg[v], w = wt[v];
        const x = rest[v * 3], y = rest[v * 3 + 1], z0 = rest[v * 3 + 2];
        const nx = restN[v * 3], ny = restN[v * 3 + 1], nz = restN[v * 3 + 2];
        let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0;
        for (let h = 0; h < 2; h++) {
          const ii = i + h, ww = h ? w : 1 - w; if (!ww) continue;
          const e = ii * 16, z = z0 + ii * SEG;                   // in the joint's own space
          px += ww * (e0[e] * x + e0[e + 4] * y + e0[e + 8] * z + e0[e + 12]);
          py += ww * (e0[e + 1] * x + e0[e + 5] * y + e0[e + 9] * z + e0[e + 13]);
          pz += ww * (e0[e + 2] * x + e0[e + 6] * y + e0[e + 10] * z + e0[e + 14]);
          qx += ww * (e0[e] * nx + e0[e + 4] * ny + e0[e + 8] * nz);
          qy += ww * (e0[e + 1] * nx + e0[e + 5] * ny + e0[e + 9] * nz);
          qz += ww * (e0[e + 2] * nx + e0[e + 6] * ny + e0[e + 10] * nz);
        }
        const l = Math.hypot(qx, qy, qz) || 1;
        P[v * 3] = px; P[v * 3 + 1] = py; P[v * 3 + 2] = pz;
        N[v * 3] = qx / l; N[v * 3 + 1] = qy / l; N[v * 3 + 2] = qz / l;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    }
    return { mesh, bend };
  })();

  /* soft shadow */
  if (opts.shadowMap) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.62 * S, 0.85 * S), new THREE.MeshBasicMaterial({ map:opts.shadowMap, transparent:true, depthWrite:false, opacity:0.85 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.011; root.add(sh);
  }

  /* ── behaviour ── */
  const bounds = opts.bounds || { x:6, zMin:-3.6, zMax:4.1 };
  const table = opts.table || { x:0, z:0, r:1 };
  const furniture = opts.obstacles || [];          // chairs and stands she strolls round, never through
  const rand = (a, b) => a + Math.random() * (b - a);
  const st = {
    x:1.2, z:-1.2, heading:-0.24,                   // she receives the guest on the rug
    mode:'sit', timer:8, target:null, path:[],
    walkAmt:0, sit:1, loaf:0, phase:0, speed:0, blink:0, nextBlink:3, earTwitch:0, nextTwitch:4,
    lookYaw:0, lookPitch:0, attending:0
  };
  const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const segHitsTable = (ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((table.x - ax) * dx + (table.z - az) * dz) / L));
    return Math.hypot(ax + dx * t - table.x, az + dz * t - table.z) < table.r + 0.25;
  };
  const segHits = (ax, az, bx, bz, o, pad) => {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L));
    return Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) < o.r + pad;
  };
  const clearOf = (ax, az, bx, bz) => furniture.every(o => !segHits(ax, az, bx, bz, o, 0.18));
  const freeAt = (x, z) => furniture.every(o => Math.hypot(x - o.x, z - o.z) > o.r + 0.3);
  function choosePath(guest){
    for (let tries = 0; tries < 30; tries++) {
      const x = rand(-bounds.x, bounds.x), z = rand(bounds.zMin, bounds.zMax);
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < 1.6 || d > 6.5) continue;
      if (Math.hypot(x - table.x, z - table.z) < table.r + 0.35) continue;
      if (guest && Math.hypot(x - guest.x, z - guest.z) < 0.9) continue;
      if (!freeAt(x, z)) continue;
      if (!segHitsTable(st.x, st.z, x, z)) { if (clearOf(st.x, st.z, x, z)) return [{ x, z }]; continue; }
      // go round the table on the nearer side
      const mx = (st.x + x) / 2, mz = (st.z + z) / 2;
      let nx = -(z - st.z), nz = x - st.x; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const side = (mx - table.x) * nx + (mz - table.z) * nz >= 0 ? 1 : -1;
      const wx = table.x + nx * side * (table.r + 0.7), wz = table.z + nz * side * (table.r + 0.7);
      if (Math.abs(wx) > bounds.x || wz < bounds.zMin || wz > bounds.zMax) continue;
      if (segHitsTable(st.x, st.z, wx, wz) || segHitsTable(wx, wz, x, z)) continue;
      if (!freeAt(wx, wz) || !clearOf(st.x, st.z, wx, wz) || !clearOf(wx, wz, x, z)) continue;
      return [{ x:wx, z:wz }, { x, z }];
    }
    return [{ x: Math.sign(st.x || 1) * -2.5, z: -2.6 }];
  }
  function rest(){
    st.mode = Math.random() < 0.58 ? 'sit' : 'loaf';
    st.timer = st.mode === 'sit' ? rand(6, 10) : rand(11, 17);
  }

  function attend(guest){
    st.mode = 'sit'; st.timer = 9; st.path = []; st.attending = 9;
    st.heading = wrap(st.heading);
    st.faceTo = Math.atan2(guest.x - st.x, guest.z - st.z);
  }

  /* ── pose ── */
  const tmp = new THREE.Vector3();
  function pose(t, guest, still){
    const w = st.walkAmt, s = st.sit, l = st.loaf;
    const ph = st.phase;

    // body: bob, gentle roll, sit pitch and loaf drop
    const pitch = -0.46 * s;
    body.rotation.set(pitch, 0, Math.sin(ph) * 0.035 * w);
    body.position.set(HIP.x, HIP.y - 0.075 * s - 0.088 * l + Math.abs(Math.sin(ph)) * 0.007 * w, HIP.z);
    torso.scale.set(1 + 0.02 * l, 1 + (still ? 0 : Math.sin(t * 1.5) * 0.012) - 0.03 * l, 1);

    // front legs: alternate in a lateral walk; upright when sitting, folded under when loafing
    const gait = [0.25, 0.75, 0, 0.5];                 // LF, RF, LH, RH as phase offsets (lateral sequence)
    const shoulderY = body.position.y + (shoulders[0].y - HIP.y) * Math.cos(pitch) - (shoulders[0].z - HIP.z) * Math.sin(pitch);
    front.forEach((leg, i) => {
      const a = ph + gait[i] * Math.PI * 2;
      leg.rotation.x = Math.sin(a) * 0.42 * w - pitch - 1.45 * l;
      const lift = Math.max(0, Math.cos(a)) * 0.14 * w;
      const reach = s > 0.01 ? (shoulderY - 0.012) / LEG_LEN : 1;
      leg.scale.y = (1 - lift) * (1 + (reach - 1) * s) * (1 - 0.45 * l);
    });
    back.forEach((leg, i) => {
      const a = ph + gait[i + 2] * Math.PI * 2;
      leg.rotation.x = Math.sin(a) * 0.4 * w - 0.95 * s + 1.4 * l;
      const lift = Math.max(0, Math.cos(a)) * 0.14 * w;
      leg.scale.y = (1 - lift) * (1 - 0.25 * s) * (1 - 0.45 * l);
    });

    // head: level against the body's pitch, looking where she pleases
    neck.rotation.x = -pitch;
    head.rotation.set(st.lookPitch + 0.12 * l + Math.sin(ph * 2) * 0.03 * w, st.lookYaw, -st.lookYaw * 0.15);

    // eyes: slow blinks; heavy-lidded in a loaf
    const lidOpen = Math.max(HOOD, st.blink, 0.62 * l * (0.5 + 0.5 * Math.sin(t * 0.4)));
    eyes.forEach(e => { e.lid.rotation.x = -1.7 + lidOpen * 2.8; });

    // ears
    ears.forEach(e => { e.group.rotation.z = e.base.z - e.side * st.earTwitch * 0.35; e.group.rotation.x = e.base.x - st.earTwitch * 0.2; });

    // the plume: carried high on the walk, curled round the feet when seated, wrapped along the flank in a loaf
    const sway = still ? 0 : Math.sin(t * 1.4) * 0.12;
    tail.forEach((seg, i) => {
      const f = i / (NT - 1);
      const walkX = (i === 0 ? 0.62 : 0.075 + f * 0.03), walkY = sway * (0.4 + f);
      const sitX = (i === 0 ? -1.35 + 0.46 : 0.03), sitY = i === 0 ? 0.6 : 0.3 + (still ? 0 : (f > 0.7 ? Math.sin(t * 2.3) * 0.12 : 0));
      const loafX = (i === 0 ? -0.3 : 0.02), loafY = i === 0 ? 1.3 : 0.2;
      const idle = Math.max(0, 1 - w - s - l);
      seg.rotation.x = walkX * (w + idle * 0.6) + sitX * s + loafX * l;
      seg.rotation.y = walkY * (w + idle) + sitY * s + loafY * l;
    });
    plume.bend();
  }

  function update(dt, t, guest, still){
    if (still) {                                       // reduced motion: she rests where she is
      st.walkAmt = 0; st.sit = 0; st.loaf = 1; st.blink = 0;
      root.position.set(st.x, 0, st.z); root.rotation.y = st.heading;
      pose(0, guest, true);
      return;
    }
    st.timer -= dt; st.attending = Math.max(0, st.attending - dt);

    if (st.mode !== 'walk' && st.timer <= 0) { st.path = choosePath(guest); st.mode = 'walk'; st.faceTo = null; }

    let targetSpeed = 0;
    if (st.mode === 'walk') {
      const wp = st.path[0];
      if (!wp) { rest(); }
      else {
        const dx = wp.x - st.x, dz = wp.z - st.z, d = Math.hypot(dx, dz);
        const want = Math.atan2(dx, dz), turn = wrap(want - st.heading);
        st.heading += Math.sign(turn) * Math.min(Math.abs(turn), 1.5 * dt);
        targetSpeed = 0.27 * Math.max(0.25, 1 - Math.abs(turn) / 1.4) * Math.min(1, d / 0.35 + 0.3);
        // pause for a guest standing in her way
        if (guest && Math.hypot(guest.x - st.x, guest.z - st.z) < 0.85) {
          const toG = wrap(Math.atan2(guest.x - st.x, guest.z - st.z) - st.heading);
          if (Math.abs(toG) < 0.9) { st.mode = 'sit'; st.timer = rand(4, 7); st.path = []; targetSpeed = 0; }
        }
        if (d < 0.08) { st.path.shift(); if (!st.path.length) rest(); }
      }
    }
    if (st.mode !== 'walk' && st.faceTo != null) {
      const turn = wrap(st.faceTo - st.heading);
      st.heading += Math.sign(turn) * Math.min(Math.abs(turn), 1.4 * dt);
      if (Math.abs(turn) > 0.25) targetSpeed = 0.05;
    }
    st.speed += (targetSpeed - st.speed) * Math.min(1, dt * 3);
    st.x += Math.sin(st.heading) * st.speed * dt;
    st.z += Math.cos(st.heading) * st.speed * dt;
    st.phase += st.speed * dt * (Math.PI * 2 / (0.36 * S));

    // pose weights ease towards the mode
    const k = Math.min(1, dt * 2.4);
    const wantSit = st.mode === 'sit' && st.speed < 0.08 ? 1 : 0, wantLoaf = st.mode === 'loaf' && st.speed < 0.06 ? 1 : 0;
    st.walkAmt += (Math.min(1, st.speed / 0.2) - st.walkAmt) * Math.min(1, dt * 5);
    st.sit += (wantSit * (1 - st.walkAmt) - st.sit) * k;
    st.loaf += (wantLoaf * (1 - st.walkAmt) - st.loaf) * k * 0.7;

    // gaze: the guest when close or summoned, otherwise ahead with idle glances
    let yaw = Math.sin(t * 0.23) * 0.35 * (1 - st.walkAmt), pitchUp = 0;
    if (guest) {
      const gd = Math.hypot(guest.x - st.x, guest.z - st.z);
      const rel = wrap(Math.atan2(guest.x - st.x, guest.z - st.z) - st.heading);
      if ((gd < 3.2 || st.attending) && Math.abs(rel) < 1.9 && st.mode !== 'walk') {
        yaw = Math.max(-1, Math.min(1, rel)); pitchUp = -Math.min(0.55, Math.atan2(1.25, gd) * 0.7);
      }
    }
    st.lookYaw += (yaw - st.lookYaw) * Math.min(1, dt * 2.5);
    st.lookPitch += (pitchUp - st.lookPitch) * Math.min(1, dt * 2.5);

    // blinks and ear twitches
    st.nextBlink -= dt;
    if (st.nextBlink <= 0) { st.blinkT = 0; st.nextBlink = rand(2.5, 6) * (st.sit > 0.5 ? 0.7 : 1); }
    if (st.blinkT != null) { st.blinkT += dt; const slow = st.sit > 0.5 ? 0.55 : 0.22; st.blink = Math.sin(Math.min(1, st.blinkT / slow) * Math.PI); if (st.blinkT > slow) { st.blinkT = null; st.blink = 0; } }
    st.nextTwitch -= dt;
    if (st.nextTwitch <= 0) { st.twitchT = 0; st.nextTwitch = rand(3, 9); }
    if (st.twitchT != null) { st.twitchT += dt; st.earTwitch = Math.sin(Math.min(1, st.twitchT / 0.25) * Math.PI); if (st.twitchT > 0.25) { st.twitchT = null; st.earTwitch = 0; } }

    root.position.set(st.x, 0, st.z);
    root.rotation.y = st.heading;
    pose(t, guest, false);
  }

  root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  return {
    object: root,
    meshes,
    update,
    attend,
    position: () => new THREE.Vector3(st.x, 0, st.z),
    _state: st                                        // for previews and tests
  };
}
