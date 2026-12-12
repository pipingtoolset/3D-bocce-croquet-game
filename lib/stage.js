// 3D stage shared by both games: renderer, sky, sun with shadows,
// orbit camera you can drag to any angle, named camera presets with smooth
// moves, and a frame loop. Sims add their own ground and props.
//
// Drawing on demand (opts.onDemand): the frame loop always runs the frame
// functions, but the scene is only drawn when the stage is on screen and
// something changed: invalidate() was called (the clock moved, a setting
// changed), the viewer pressed or typed something, or the camera moved. A
// paused sim, a stage scrolled out of view and the hub therefore cost no GPU
// work. A redraw at least once a second covers anything that forgot to call
// invalidate().
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

export { THREE };

export class Stage {
  constructor(host, opts = {}) {
    this.host = host;
    // no anti-aliasing on the canvas itself: the lens pass draws the scene into its own 4x multisampled target
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: !!opts.preserve });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
    r.domElement.className = 'stage-canvas';
    r.domElement.setAttribute('aria-label', opts.label || '3D view. Drag to orbit, scroll or pinch to zoom.');
    r.domElement.setAttribute('role', 'img');
    host.append(r.domElement);

    const s = this.scene = new THREE.Scene();
    this.setSky(opts.sky || { top: 0x2c5fa8, mid: 0x86aede, horizon: 0xe8e4da, ground: 0x6f8a5c }); // late-afternoon sky: deep blue overhead, warm haze at the horizon
    s.fog = new THREE.Fog(opts.fog || 0xdfe0da, 70, 620);

    const cam = this.camera = new THREE.PerspectiveCamera(opts.fov || 38, 1, 0.05, 3000);
    cam.position.set(0, 1.4, 5);
    const ctl = this.controls = new OrbitControls(cam, r.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.target.set(0, 1, 0);
    ctl.minDistance = 0.4; ctl.maxDistance = 600; ctl.maxPolarAngle = Math.PI * 0.495;
    ctl.addEventListener('start', () => { this.userMoved = true; this.anim = null; this.onUserOrbit && this.onUserOrbit(); });

    // Three-point lighting: a low warm sun (key) that casts long soft shadows, cool sky fill, and a cool rim from behind
    // that separates the athlete from the background.
    const hemi = this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x5a4a38, 0.55); s.add(hemi);
    this.sunOff = new THREE.Vector3(-8, 8.5, 7); this.rimOff = new THREE.Vector3(7, 5, -9);   // where the sun and rim light sit, seen from what they light
    const sun = this.sun = new THREE.DirectionalLight(0xffdcb0, 3.1);
    sun.position.set(-8, 8.5, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3;   // the shadow box is a few metres across: 2048 is ample, and half the memory of 4096 squared four times over
    const rim = this.rim = new THREE.DirectionalLight(0x9fc4ff, 1.15); rim.position.set(7, 5, -9); s.add(rim); s.add(rim.target);
    const sc = sun.shadow.camera; sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.045;
    s.add(sun); s.add(sun.target);

    this.presets = {};
    this.frameFns = new Set();
    this.last = performance.now();
    this.onDemand = !!opts.onDemand; this.visible = !this.onDemand; this.need = 2; this.drawn = 0; // drawn: frames drawn so far (for checks)
    const seenPos = new THREE.Vector3(NaN), seenTarget = new THREE.Vector3(); let seenAt = 0;
    if (this.onDemand) {
      if ('IntersectionObserver' in window) new IntersectionObserver(es => { this.visible = es[es.length - 1].isIntersecting; if (this.visible) this.invalidate(); }).observe(host);
      else this.visible = true;
      // anything the viewer does may change the scene; what follows from it (camera moves, the clock) keeps itself drawn
      const wake = () => this.invalidate(3);
      ['pointerdown', 'pointerup', 'keydown', 'keyup', 'input', 'change'].forEach(ev => document.addEventListener(ev, wake, { capture: true, passive: true }));
      ['hashchange', 'resize', 'focus', 'pageshow'].forEach(ev => window.addEventListener(ev, wake));
      document.addEventListener('visibilitychange', wake);
    }
    const ro = new ResizeObserver(() => this.resize()); ro.observe(host); this.resize();
    const loop = now => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
      this.frameFns.forEach(fn => fn(dt));
      this.stepAnim(dt);
      ctl.update();
      if (this.onDemand) {
        if (!this.visible) return;
        const moved = !(cam.position.distanceToSquared(seenPos) < 1e-8) || ctl.target.distanceToSquared(seenTarget) > 1e-8; // a tenth of a millimetre
        if (!moved && this.need <= 0 && now - seenAt < 1000) return;
        if (this.need > 0) this.need--;
        seenPos.copy(cam.position); seenTarget.copy(ctl.target); seenAt = now;
      }
      this.draw(); this.drawn++;
    };
    this.raf = requestAnimationFrame(loop);
  }
  /**
   * Draw one frame through the lens pass: the scene is rendered to an off-screen target with its depth, then a single
   * full-screen pass adds a shallow depth of field (the athlete stays sharp, the distance softens), a little glow on
   * bright highlights, a gentle film grade and a vignette. If the pass cannot be set up the scene is drawn directly.
   */
  draw() {
    const r = this.renderer;
    if (this.post === undefined) { try { this.post = makePost(r); this.resize(); } catch (e) { console.warn('lens pass off', e); this.post = null; } }
    const p = this.post;
    if (!p) { r.render(this.scene, this.camera); return; }
    r.setRenderTarget(p.rt); r.render(this.scene, this.camera); r.setRenderTarget(null);
    const u = p.mat.uniforms, cam = this.camera;
    u.near.value = cam.near; u.far.value = cam.far;
    u.focus.value = Math.max(0.5, cam.position.distanceTo(this.controls.target));
    u.px.value.set(1 / p.rt.width, 1 / p.rt.height);
    r.render(p.scene, p.cam);
  }
  /** Ask for the scene to be drawn on the next frame(s). Call after changing anything in the scene outside a frame function. */
  invalidate(frames = 2) { if (frames > this.need) this.need = frames; }
  /** The stage was just put on screen: draw straight away, without waiting to be told it is in view. */
  show() { if (this.onDemand) this.visible = true; this.invalidate(); }
  setSky({ top, mid, horizon, ground, sun }) {
    const c = document.createElement('canvas'); c.width = sun ? 1024 : 4; c.height = 256;
    const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 256);
    const hex = v => '#' + new THREE.Color(v).getHexString();
    grd.addColorStop(0, hex(top)); if (mid != null) grd.addColorStop(0.36, hex(mid)); grd.addColorStop(0.49, hex(horizon)); grd.addColorStop(0.52, hex(horizon)); grd.addColorStop(1, hex(ground));
    g.fillStyle = grd; g.fillRect(0, 0, c.width, 256);
    if (sun) { // a glow round the sun, low over the horizon (the sky is wrapped round the world: x is the compass, y the height)
      const d = sun.dir.clone().normalize(), u = Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5, v = Math.asin(d.y) / Math.PI + 0.5;
      const x = u * c.width, y = (1 - v) * 256, col = new THREE.Color(sun.color), rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
      for (const ox of [-c.width, 0, c.width]) {
        const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, sun.size || 160);
        gr.addColorStop(0, `rgba(${rgb},0.95)`); gr.addColorStop(0.08, `rgba(${rgb},0.7)`); gr.addColorStop(0.35, `rgba(${rgb},0.22)`); gr.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = gr; g.fillRect(0, 0, c.width, 256);
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping;
    const old = this.scene.background; if (old && old.isTexture) old.dispose();
    this.scene.background = tex;
  }
  /**
   * The light of a place and time of day: sky (with a sun glow), sun colour, strength and direction (sunOff: from what it
   * lights toward the sun), fill from the sky and ground, rim light, fog and exposure. resetMood() puts the defaults back.
   */
  setMood(m) {
    const s = this.scene, r = this.renderer;
    if (!this.mood0) this.mood0 = { sky: { top: 0x2c5fa8, mid: 0x86aede, horizon: 0xe8e4da, ground: 0x6f8a5c }, fog: [s.fog.color.getHex(), s.fog.near, s.fog.far], exposure: r.toneMappingExposure,
      sun: [this.sun.color.getHex(), this.sun.intensity, this.sunOff.clone()], hemi: [this.hemi.color.getHex(), this.hemi.groundColor.getHex(), this.hemi.intensity], rim: [this.rim.color.getHex(), this.rim.intensity] };
    if (m.sunOff) this.sunOff.copy(m.sunOff);
    if (m.sky) this.setSky({ ...m.sky, sun: m.sky.sun ? { dir: this.sunOff, ...m.sky.sun } : null });
    if (m.fog) { s.fog.color.setHex(m.fog[0]); s.fog.near = m.fog[1]; s.fog.far = m.fog[2]; }
    if (m.exposure) r.toneMappingExposure = m.exposure;
    if (m.sun) { this.sun.color.setHex(m.sun[0]); this.sun.intensity = m.sun[1]; }
    if (m.hemi) { this.hemi.color.setHex(m.hemi[0]); this.hemi.groundColor.setHex(m.hemi[1]); this.hemi.intensity = m.hemi[2]; }
    if (m.rim) { this.rim.color.setHex(m.rim[0]); this.rim.intensity = m.rim[1]; }
    this.invalidate();
  }
  resetMood() {
    const d = this.mood0; if (!d) return;
    this.setMood({ sky: d.sky, fog: d.fog, exposure: d.exposure, sun: d.sun, sunOff: d.sun[2], hemi: d.hemi, rim: d.rim });
  }
  /** Keep the shadow box centred on what matters (e.g. the athlete). */
  shadowFocus(v, size = 5) {
    this.sun.target.position.copy(v); this.sun.position.copy(v).add(this.sunOff);
    if (this.rim) { this.rim.target.position.copy(v); this.rim.position.copy(v).add(this.rimOff); }
    const sc = this.sun.shadow.camera; sc.left = -size; sc.right = size; sc.top = size; sc.bottom = -size; sc.updateProjectionMatrix();
  }
  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.post) { const pr = this.renderer.getPixelRatio(); this.post.rt.setSize(Math.max(1, Math.round(w * pr)), Math.max(1, Math.round(h * pr))); }
    this.invalidate();
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
  }
  onFrame(fn) { this.frameFns.add(fn); return () => this.frameFns.delete(fn); }
  /** presets: {name: {pos:[x,y,z], target:[x,y,z], label}} */
  setPresets(p) { this.presets = p; }
  goTo(name, { instant = false, dur = 0.9 } = {}) {
    const p = typeof name === 'string' ? this.presets[name] : name; if (!p) return;
    const to = { pos: new THREE.Vector3(...p.pos), target: new THREE.Vector3(...p.target) };
    this.userMoved = false;
    if (instant) { this.camera.position.copy(to.pos); this.controls.target.copy(to.target); this.anim = null; return; }
    this.anim = { from: { pos: this.camera.position.clone(), target: this.controls.target.clone() }, to, t: 0, dur };
  }
  /** Set camera directly this frame (follow cams); cancels a preset move. */
  place(pos, target, lerp = 1) {
    this.camera.position.lerp(pos, lerp); this.controls.target.lerp(target, lerp); this.anim = null;
  }
  stepAnim(dt) {
    const a = this.anim; if (!a) return;
    a.t = Math.min(1, a.t + dt / a.dur); const e = a.t < .5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
    this.camera.position.lerpVectors(a.from.pos, a.to.pos, e); this.controls.target.lerpVectors(a.from.target, a.to.target, e);
    if (a.t >= 1) this.anim = null;
  }
  snapshot() { this.draw(); return this.renderer.domElement.toDataURL('image/png'); }
}

function makePost(r) {
  // The scene is drawn into this target already tone-mapped and in display colour (flagging it like an XR target makes
  // three apply both, exactly as it does for the screen), so see-through overlays blend just as they do without the pass.
  const depth = new THREE.DepthTexture(1, 1); depth.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(1, 1, { depthTexture: depth, depthBuffer: true, samples: 4 });
  rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.texture.internalFormat = 'RGBA8'; // plain 8-bit storage for both the anti-aliased buffer and its texture: the values in it are display-ready
  const mat = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: rt.texture }, tDepth: { value: depth }, near: { value: 0.05 }, far: { value: 3000 }, focus: { value: 5 }, px: { value: new THREE.Vector2(1, 1) } },
    depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      #include <common>
      #include <packing>
      uniform sampler2D tColor; uniform sampler2D tDepth; uniform float near; uniform float far; uniform float focus; uniform vec2 px;
      varying vec2 vUv;
      float viewZ(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
      // blur radius in pixels: nothing within about half the focus distance blurs; the far distance blurs most
      float coc(float z){ float d = abs(z - focus) / focus; return smoothstep(0.5, 2.2, d) * (z > focus ? 4.5 : 2.5); }
      void main(){
        float z0 = viewZ(vUv), c0 = coc(z0);
        vec3 col = texture2D(tColor, vUv).rgb; float w = 1.0; vec3 glow = vec3(0.0);
        const float GA = 2.39996323;
        // turn the sample ring a different amount at every pixel, so a blurred thin line becomes soft grain, not copies
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        for (int i = 1; i <= 20; i++){
          float fi = float(i), rad = sqrt(fi / 20.0), a = fi * GA + turn;
          vec2 dir = vec2(cos(a), sin(a));
          vec2 uv = vUv + dir * rad * c0 * px;
          float zi = viewZ(uv), ci = coc(zi);
          // a sharp subject must not smear into the blurred background behind it
          float wi = (zi < z0 * 0.97 && ci < 0.6) ? 0.0 : 1.0;
          col += texture2D(tColor, uv).rgb * wi; w += wi;
          vec3 g = texture2D(tColor, vUv + dir * rad * px * 22.0).rgb;
          glow += max(g - vec3(0.82), vec3(0.0));
        }
        col /= w; col += glow / 20.0 * 0.9;
        // grade: a little less saturation, warm highlights, cool shadows, a touch more contrast, a soft vignette
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, 0.88);
        col *= mix(vec3(0.95, 0.985, 1.05), vec3(1.04, 1.0, 0.95), smoothstep(0.0, 0.7, l));
        col = mix(col, col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0)), 0.14);
        vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * 0.5;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); // already display colour: written as is
      }`
  });
  const scene = new THREE.Scene(); const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  return { rt, mat, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}

/** Small helpers for building props. */
export function mat(color, opts = {}) { return new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.75, metalness: opts.metal ?? 0, ...opts.extra }); }
export function mesh(geo, material, { cast = true, receive = false } = {}) { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = receive; return m; }

// ---------- surface textures (all drawn on a canvas, seeded so every load looks the same) ----------
function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function finish(c, aniso = 8) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; }
/** Soft light and dark patches (wrapping at the edges) plus fine grain, over whatever is already drawn. */
function weather(g, N, r, { blotches = 60, blotch = 0.06, grain = 0.05, warm = 0.5 } = {}) {
  for (let i = 0; i < blotches; i++) {
    const x = r() * N, y = r() * N, rad = N * (0.06 + r() * 0.16), dark = r() < 0.5, al = blotch * (0.4 + r() * 0.6);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      if (x + ox + rad < 0 || x + ox - rad > N || y + oy + rad < 0 || y + oy - rad > N) continue;
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      gr.addColorStop(0, dark ? `rgba(0,0,0,${al})` : `rgba(255,255,255,${al})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 255 * grain; d[i] += n; d[i + 1] += n; d[i + 2] += n * warm; }
  g.putImageData(img, 0, 0);
}
/** A striped grass texture (mowing lines) drawn on a canvas: soft-edged stripes, uneven patches and fine blade grain. */
export function grassTexture(a = '#5f9a3e', b = '#558f37', stripes = 8, noise = 0.06) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), r = rng(stripes * 13 + 1);
  const sh = N / stripes;
  for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(0, i * sh, N, sh); }
  // soften each stripe edge so mowing lines fade into each other
  for (let i = 0; i <= stripes; i++) { const y = i * sh, e = Math.max(3, sh * 0.12), gr = g.createLinearGradient(0, y - e, 0, y + e), from = i % 2 ? b : a, to = i % 2 ? a : b; gr.addColorStop(0, from); gr.addColorStop(1, to); g.fillStyle = gr; g.fillRect(0, y - e, N, 2 * e); }
  weather(g, N, r, { blotches: 70, blotch: 0.05, grain: noise * 1.3, warm: 0.5 });
  return finish(c);
}
