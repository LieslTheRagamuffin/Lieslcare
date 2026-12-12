/* ============================================================
   OKAMI MANNER · cel shading and sumi-ink outlines
   Every lit surface is drawn in three flat tonal bands, then
   given a brushed ink outline (an inverted hull whose width
   wavers like a brush stroke). Static pieces are baked into one
   mesh per material first, so the outlines cost few draw calls.
   ============================================================ */

export function createOkami(THREE){
  /* three bands: shadow, half-light, full light */
  const ramp = new THREE.DataTexture(new Uint8Array([92, 172, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false; ramp.needsUpdate = true;

  const toonCache = new Map();
  function toonOf(m){
    if (!m || !m.isMeshStandardMaterial) return m;
    let t = toonCache.get(m);
    if (t) return t;
    t = new THREE.MeshToonMaterial({
      color: m.color.clone(), map: m.map, vertexColors: m.vertexColors, gradientMap: ramp,
      emissive: m.emissive.clone(), emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
      alphaMap: m.alphaMap, alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity,
      depthWrite: m.depthWrite, side: m.side, fog: m.fog
    });
    t.userData = { ...m.userData };
    if (m.userData.ramp) {                       // a gentler ramp of its own (Her Majesty's coat)
      const r = new THREE.DataTexture(new Uint8Array(m.userData.ramp), m.userData.ramp.length, 1, THREE.RedFormat);
      r.minFilter = r.magFilter = THREE.NearestFilter; r.generateMipmaps = false; r.needsUpdate = true;
      t.gradientMap = r;
    }
    if (m.userData.selfLit) {                    // a glow in proportion to its own colour, so whites stay white by candlelight
      const k = m.userData.selfLit.toFixed(3);
      t.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ' + k + ';'); };
      t.customProgramCacheKey = () => 'selfLit' + k;
    }
    if (m.metalness > 0.5) {                    // gilt: a brighter flat gold that still glows in shadow
      t.color.multiplyScalar(1.12);
      t.emissive.copy(m.color).multiplyScalar(0.11);
      t.emissiveIntensity = 1;
    }
    toonCache.set(m, t);
    return t;
  }

  /* the ink: an inverted hull pushed out along welded normals, wavering like a brush */
  function inkMaterial({ colour = 0x1c0e08, width = 0.0030, jag = 0.9 } = {}){
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        inkColour: { value: new THREE.Color(colour) }, width: { value: width }, jag: { value: jag }
      }]),
      vertexShader: /* glsl */`
        attribute vec3 inkNormal;
        uniform float width;
        uniform float jag;
        #include <fog_pars_vertex>
        float brush(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main(){
          vec4 local = vec4(position, 1.0);
          vec3 n = inkNormal;
          #ifdef USE_INSTANCING
            local = instanceMatrix * local;
            n = mat3(instanceMatrix) * n;
          #endif
          vec4 mvPosition = modelViewMatrix * local;
          float d = clamp(-mvPosition.z, 0.35, 9.0);
          float w = width * d * (1.0 - 0.5 * jag + jag * brush(floor(position * 900.0)));
          if (dot(n, n) > 0.0) mvPosition.xyz += normalize(normalMatrix * n) * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 inkColour;
        #include <fog_pars_fragment>
        void main(){
          gl_FragColor = vec4(inkColour, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      side: THREE.BackSide, fog: true
    });
    m.userData.ink = { colour: new THREE.Color(colour), width, jag };
    return m;
  }

  /* averaged normals, so a box's hull closes at the corners; flat sheets get none */
  function weldInkNormals(g){
    if (g.attributes.inkNormal) return;
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, count = p.count;
    g.computeBoundingBox();
    const s = new THREE.Vector3(); g.boundingBox.getSize(s);
    const out = new Float32Array(count * 3);
    if (Math.min(s.x, s.y, s.z) < 1e-4) { g.setAttribute('inkNormal', new THREE.BufferAttribute(out, 3)); return; }
    const key = i => Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
    const slot = new Map(), acc = [], which = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      const k = key(i); let j = slot.get(k);
      if (j === undefined) { j = acc.length / 3; slot.set(k, j); acc.push(0, 0, 0); }
      acc[j * 3] += n.getX(i); acc[j * 3 + 1] += n.getY(i); acc[j * 3 + 2] += n.getZ(i);
      which[i] = j;
    }
    for (let i = 0; i < count; i++) {
      const j = which[i]; let x = acc[j * 3], y = acc[j * 3 + 1], z = acc[j * 3 + 2];
      let l = Math.hypot(x, y, z);
      if (l < 1e-3) { x = n.getX(i); y = n.getY(i); z = n.getZ(i); l = Math.hypot(x, y, z) || 1; }
      out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
    }
    g.setAttribute('inkNormal', new THREE.BufferAttribute(out, 3));
  }

  function addInk(mesh, mat){
    weldInkNormals(mesh.geometry);
    const hull = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, mat, mesh.count) : new THREE.Mesh(mesh.geometry, mat);
    if (mesh.isInstancedMesh) hull.instanceMatrix = mesh.instanceMatrix;
    hull.name = 'ink'; hull.userData.isInk = true; hull.renderOrder = -1;
    hull.frustumCulled = mesh.frustumCulled;
    mesh.add(hull);
    return hull;
  }

  /* bake the world transforms of many meshes that share a material into one geometry */
  function bake(parts, wantColour){
    let nv = 0, ni = 0;
    for (const g of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), ink = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const col = wantColour ? new Float32Array(nv * 3) : null;
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let ov = 0, oi = 0;
    for (const g of parts) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, ov * 3);
      nor.set(g.attributes.normal.array, ov * 3);
      ink.set(g.attributes.inkNormal.array, ov * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, ov * 2);
      if (col) { if (g.attributes.color) col.set(g.attributes.color.array, ov * 3); else col.fill(1, ov * 3, (ov + c) * 3); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.getX(i) + ov;
      else for (let i = 0; i < c; i++) idx[oi++] = i + ov;
      ov += c; g.dispose();
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    m.setAttribute('inkNormal', new THREE.BufferAttribute(ink, 3));
    m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) m.setAttribute('color', new THREE.BufferAttribute(col, 3));
    m.setIndex(new THREE.BufferAttribute(idx, 1));
    m.computeBoundingSphere();
    return m;
  }

  /*  celShade(scene, { keep, live, ink, inkFor })
      keep:  meshes that must stay separate (pickable things)
      live:  roots of anything that moves (left unbaked, but still shaded and inked)
      inkFor(mesh, material) → an ink material, or null for no outline              */
  function celShade(scene, { keep = new Set(), live = [], inkFor }){
    scene.updateMatrixWorld(true);
    const liveSet = new Set();
    for (const r of live) r && r.traverse(o => liveSet.add(o));

    const meshes = [];
    scene.traverse(o => { if (o.isMesh && !o.userData.isInk) meshes.push(o); });
    for (const o of meshes) if (!Array.isArray(o.material)) o.material = toonOf(o.material);

    /* bake: static, opaque, unpicked meshes, grouped by material */
    const groups = new Map();
    for (const o of meshes) {
      const mat = o.material;
      if (keep.has(o) || liveSet.has(o) || o.isInstancedMesh || Array.isArray(mat) || mat.transparent || !o.visible) continue;
      let hidden = false; o.traverseAncestors(a => { if (!a.visible) hidden = true; }); if (hidden) continue;
      if (!o.geometry.attributes.normal) continue;
      let gr = groups.get(mat); if (!gr) groups.set(mat, gr = []);
      gr.push(o);
    }
    const baked = [];
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const parts = list.map(o => {
        const g = o.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
        weldInkNormals(g);
        g.applyMatrix4(o.matrixWorld);
        const ink = g.attributes.inkNormal, nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), v = new THREE.Vector3();
        for (let i = 0; i < ink.count; i++) { v.fromBufferAttribute(ink, i); if (v.lengthSq() > 0) { v.applyMatrix3(nm).normalize(); ink.setXYZ(i, v.x, v.y, v.z); } }
        return g;
      });
      const mesh = new THREE.Mesh(bake(parts, !!mat.vertexColors), mat);
      mesh.name = 'baked:' + (mat.name || mat.type);
      mesh.userData.inkWanted = list.some(o => !o.userData.noInk);
      for (const o of list) o.removeFromParent();
      scene.add(mesh); baked.push(mesh);
    }

    /* ink: every solid thing that is big enough to read as a shape */
    let hulls = 0;
    scene.traverse(o => {
      if (!o.isMesh || o.userData.isInk || o.userData.noInk || o.userData.inkWanted === false) return;
      const mat = o.material;
      if (Array.isArray(mat) || mat.transparent || mat.isMeshBasicMaterial || mat.isShaderMaterial || mat.userData.noInk) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const sz = new THREE.Vector3(); o.geometry.boundingBox.getSize(sz);
      if (Math.min(sz.x, sz.y, sz.z) < 1e-4) return;                 // flat sheets have no silhouette to ink
      const s = new THREE.Vector3(); o.getWorldScale(s);
      if (o.geometry.boundingSphere.radius * Math.max(s.x, s.y, s.z) < 0.012) return;
      const im = inkFor(o, mat); if (!im) return;
      o.userData.inkPending = im;
    });
    const pending = []; scene.traverse(o => { if (o.userData.inkPending) pending.push(o); });
    for (const o of pending) { addInk(o, o.userData.inkPending); delete o.userData.inkPending; hulls++; }
    return { baked: baked.length, hulls };
  }

  return { ramp, toonOf, inkMaterial, celShade, weldInkNormals };
}
