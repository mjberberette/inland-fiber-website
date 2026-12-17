import * as THREE from 'three'

/* Small 3D illustrations in the same language as the pinned rack scene.
   One shared WebGL renderer draws every visible view and blits it into that view's 2D canvas. */

const GREEN = new THREE.Color('#28b183')
const BLUE = new THREE.Color('#1293e6')
const FLOOR_Y = -2.16
const time = { value: 0 }

/* ---------- materials ---------- */
const unitMat = new THREE.ShaderMaterial({
  uniforms: { uTime: time, uA: { value: GREEN }, uB: { value: BLUE } },
  vertexShader: /* glsl */ `
    attribute float aSeed;
    varying vec3 vN; varying vec2 vUv; varying float vSeed, vFront, vTop;
    void main(){
      vSeed = aSeed; vUv = uv;
      vFront = step(.5, normal.z); vTop = step(.5, normal.y);
      vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform vec3 uA, uB;
    varying vec3 vN; varying vec2 vUv; varying float vSeed, vFront, vTop;
    float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
    void main(){
      float light = .5 + .5 * dot(normalize(vN), normalize(vec3(.35, .55, .75)));
      vec3 col = vec3(.04, .075, .095) * (.35 + light * 1.5);
      if (vFront > .5) {
        float bays = step(.12, fract(vUv.x * 14.)) * step(vUv.x, .64) * step(.06, vUv.x);
        col *= mix(1., .55, bays * step(.2, vUv.y) * step(vUv.y, .8));
        vec2 g = vec2(vUv.x * 30., vUv.y);
        float id = floor(g.x), fx = fract(g.x);
        float led = step(.3, fx) * step(fx, .7) * step(.36, g.y) * step(g.y, .66) * step(20.5, id) * step(id, 27.5);
        float rate = .4 + h(id + vSeed * 31.) * 2.2;
        float blink = step(.35, fract(h(id * 3.1 + vSeed * 17.) + uTime * rate * .5));
        vec3 lc = mix(uA, uB, step(.62, h(id * 7.7 + vSeed * 53.)));
        col += led * blink * lc * 2.4;
        col += (1. - smoothstep(0., .012, vUv.x)) * uA * 1.6;
        float rim = (1. - smoothstep(0., .1, vUv.y)) + (1. - smoothstep(0., .1, 1. - vUv.y));
        col += rim * uA * .09;
      }
      col += vTop * uA * .05;
      gl_FragColor = vec4(col, 1.);
    }
  `,
})

const deskMat = new THREE.ShaderMaterial({
  uniforms: { uTime: time, uA: { value: GREEN }, uB: { value: BLUE } },
  vertexShader: /* glsl */ `
    attribute float aSeed, aDist;
    uniform float uTime;
    varying vec3 vN; varying vec2 vUv; varying float vLit, vTop, vSeed;
    void main(){
      float phase = mod(uTime * .22, 1.9);
      vLit = smoothstep(aDist, aDist + .12, phase) * (1. - smoothstep(1.6, 1.9, phase));
      vTop = step(.5, normal.y); vUv = uv; vSeed = aSeed;
      vN = normalize(normalMatrix * normal);
      vec3 p = position; p.y *= mix(.55, 1., vLit);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform vec3 uA, uB;
    varying vec3 vN; varying vec2 vUv; varying float vLit, vTop, vSeed;
    void main(){
      float light = .5 + .5 * dot(normalize(vN), normalize(vec3(.35, .7, .6)));
      vec3 col = vec3(.035, .06, .08) * (.4 + light * 1.4);
      vec3 c = mix(uA, uB, step(.8, vSeed));
      float edge = 1. - smoothstep(0., .1, min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y)));
      float screen = step(.3, vUv.x) * step(vUv.x, .7) * step(.3, vUv.y) * step(vUv.y, .7);
      float flicker = .75 + .25 * sin(uTime * 3. + vSeed * 40.);
      col += vTop * vLit * c * (edge * .9 + screen * 1.3 * flicker);
      col += (1. - vTop) * vLit * c * .12;
      gl_FragColor = vec4(col, 1.);
    }
  `,
})

function pulseMat(color, speed = 0.35, rep = 2) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uColor: { value: color }, uSpeed: { value: speed }, uRep: { value: rep } },
    vertexShader: /* glsl */ `
      attribute float aU, aSeed; varying float vU, vSeed;
      void main(){ vU = aU; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSpeed, uRep; uniform vec3 uColor; varying float vU, vSeed;
      void main(){
        float f = fract(vU * uRep - uTime * uSpeed * (.7 + vSeed * .6) + vSeed * 7.);
        float p = pow(f, 14.);
        gl_FragColor = vec4(mix(uColor, vec3(1.), p * .7), .3 + p * 1.6);
      }
    `,
  })
}

const wire = (color, opacity) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })

/* ---------- builders ---------- */
const v = (x, y, z) => new THREE.Vector3(x, y, z)
const unitGeo = () => new THREE.BoxGeometry(1, 0.082, 1.5)

function racks(slots) {
  const U = 42
  const geo = unitGeo()
  const mesh = new THREE.InstancedMesh(geo, unitMat, slots.length * U)
  const seeds = new Float32Array(slots.length * U)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = v(1, 1, 1), up = v(0, 1, 0)
  const group = new THREE.Group()
  const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1, 4.34, 1.62))
  const frameMat = wire(0x9fd8ff, 0.22)
  let i = 0
  for (const [x, z, ry = 0] of slots) {
    q.setFromAxisAngle(up, ry)
    for (let u = 0; u < U; u++) {
      m.compose(v(x, (u - (U - 1) / 2) * 0.1, z), q, s)
      mesh.setMatrixAt(i, m)
      seeds[i++] = Math.random()
    }
    const f = new THREE.LineSegments(frameGeo, frameMat)
    f.position.set(x, 0, z)
    group.add(f)
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
  mesh.frustumCulled = false
  group.add(mesh)
  return group
}

function floor(size = 40, opacity = 0.45) {
  const g = new THREE.GridHelper(size, size * 2, 0x1a4a66, 0x0e2a3c)
  g.material.transparent = true
  g.material.opacity = opacity
  g.material.depthWrite = false
  g.position.y = FLOOR_Y
  return g
}

// paths: array of point lists. curved = smooth spline, otherwise straight runs
function pulses(paths, color, { curved = false, speed, rep } = {}) {
  const pos = [], aU = [], aSeed = []
  for (const pts of paths) {
    const curve = curved ? new THREE.CatmullRomCurve3(pts) : pts.reduce((c, p, i) => (i && c.add(new THREE.LineCurve3(pts[i - 1], p)), c), new THREE.CurvePath())
    const n = curved ? 70 : 90
    const sample = curve.getSpacedPoints(n)
    const seed = Math.random()
    for (let i = 0; i < n; i++) {
      pos.push(...sample[i].toArray(), ...sample[i + 1].toArray())
      aU.push(i / n, (i + 1) / n)
      aSeed.push(seed, seed)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1))
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(aSeed, 1))
  const l = new THREE.LineSegments(geo, pulseMat(color, speed, rep))
  l.frustumCulled = false
  return l
}

function box(w, h, d, color, opacity, pos = [0, 0, 0]) {
  const b = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), wire(color, opacity))
  b.position.set(...pos)
  return b
}

function dots(points, color, size = 0.16) {
  const geo = new THREE.BufferGeometry().setFromPoints(points)
  return new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
}

const orbit = (cam, a, r, y, look = v(0, 0, 0)) => { cam.position.set(Math.sin(a) * r, y, Math.cos(a) * r); cam.lookAt(look) }

/* ---------- views ---------- */
const VIEWS = {
  // A row of racks — "Colocate with confidence"
  row() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
    scene.add(floor(30, 0.4), racks([-2.4, -1.2, 0, 1.2, 2.4].map((x) => [x, 0])))
    return { scene, cam, update: (t) => orbit(cam, 0.5 + Math.sin(t * 0.22) * 0.32, 12, 1.4 + Math.sin(t * 0.17) * 0.5, v(0, -0.1, 0)) }
  },
  // Looking down a cold aisle — Colocation + Cloud
  aisle() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.1, 100)
    const slots = []
    for (let i = 0; i < 12; i++) slots.push([-5 + i * 1.2, -1.75, 0], [-5 + i * 1.2, 1.75, Math.PI])
    const tray = [-0.45, -0.15, 0.15, 0.45].map((z) => [v(-12, 2.75, z), v(10, 2.75, z)])
    scene.add(floor(40, 0.55), racks(slots), pulses(tray, GREEN, { speed: 0.25, rep: 3 }))
    return { scene, cam, update: (t) => { cam.position.set(-8.2 + Math.sin(t * 0.2) * 1.2, 0.1 + Math.sin(t * 0.13) * 0.25, Math.sin(t * 0.16) * 0.25); cam.lookAt(9, 0.1, 0) } }
  },
  // Carriers converging on one facility — Network Services
  network() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    const g = new THREE.Group(), a = [], b = [], ends = []
    const N = 16
    for (let i = 0; i < N; i++) {
      const ang = (i / N) * Math.PI * 2 + Math.random() * 0.2, r = 6.5 + Math.random() * 2.5
      const start = v(Math.cos(ang) * r, FLOOR_Y, Math.sin(ang) * r)
      const mid = v(Math.cos(ang) * r * 0.5, 1.8 + Math.random() * 2.6, Math.sin(ang) * r * 0.5)
      ;(i % 2 ? a : b).push([start, mid, v(Math.cos(ang) * 0.3, 2.2, Math.sin(ang) * 0.3)])
      ends.push(start)
    }
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, (_, i) => v(Math.cos(i / 96 * 6.2832) * 7.6, FLOOR_Y, Math.sin(i / 96 * 6.2832) * 7.6))), wire(0x1293e6, 0.25))
    g.add(racks([[0, 0]]), pulses(a, GREEN, { curved: true }), pulses(b, BLUE, { curved: true }), dots(ends, 0xbfeedd, 0.22), ring)
    scene.add(floor(40, 0.3), g)
    return { scene, cam, update: (t, tall) => { g.rotation.y = t * 0.07; tall ? orbit(cam, 0.4, 16, 11 + Math.sin(t * 0.2), v(0, -0.3, 0)) : orbit(cam, 0.4, 19, 4.4 + Math.sin(t * 0.2) * 0.8, v(0, 0.5, 0)) } }
  },
  // Diverse underground fibre entrances
  entrances() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    const xs = [-1.2, 0, 1.2]
    const run = (side) => xs.flatMap((x, k) => [0, 1].map((j) => {
      const z = (k - 1) * 0.5 + j * 0.16 + side * 1.6, zr = -0.86 + j * 0.1
      return [v(side * 11, -3.5, z), v(side * 4.2, -3.5, z), v(x + side * 0.42, -3.5, zr), v(x + side * 0.42, 2.17, zr)]
    }))
    scene.add(floor(40, 0.5), racks(xs.map((x) => [x, 0])), pulses(run(-1), GREEN, { speed: 0.3, rep: 2.5 }), pulses(run(1), BLUE, { speed: 0.3, rep: 2.5 }))
    return { scene, cam, update: (t) => orbit(cam, -0.35 + Math.sin(t * 0.2) * 0.3, 15, 2.2, v(0, -0.9, 0)) }
  },
  // A + B power to every rack
  power() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    const xs = [-1.2, 0, 1.2]
    const feed = (side, z) => xs.map((x) => [v(side * 4.6, -0.4, z), v(side * 4.6, 2.9, z), v(x, 2.9, z), v(x, 2.17, z)])
    const src = (side, color) => {
      const g = new THREE.Group()
      g.add(box(1.5, 1.8, 1.7, color, 0.7, [side * 4.6, -1.26, 0]), box(1.1, 1.3, 1.3, color, 0.3, [side * 4.6, -1.5, 0]))
      return g
    }
    scene.add(floor(40, 0.5), racks(xs.map((x) => [x, 0])), src(-1, 0x28b183), src(1, 0x1293e6),
      pulses(feed(-1, 0.3), GREEN, { speed: 0.45, rep: 3 }), pulses(feed(1, -0.3), BLUE, { speed: 0.45, rep: 3 }))
    return { scene, cam, update: (t) => orbit(cam, 0.3 + Math.sin(t * 0.2) * 0.28, 16, 1.6, v(0, 0.2, 0)) }
  },
  // Layers of physical security around the rack
  security() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    const layers = [box(1.9, 4.7, 2.4, 0x28b183, 0.85), box(3.3, 5.1, 3.8, 0x28b183, 0.45), box(4.9, 5.5, 5.4, 0x1293e6, 0.3)]
    const sq = (w, d) => new THREE.BufferGeometry().setFromPoints([v(-w, 0, -d), v(w, 0, -d), v(w, 0, d), v(-w, 0, d)])
    const scans = [new THREE.LineLoop(sq(0.95, 1.2), wire(0xffffff, 0.9)), new THREE.LineLoop(sq(1.65, 1.9), wire(0x28b183, 0.8)), new THREE.LineLoop(sq(2.45, 2.7), wire(0x1293e6, 0.7))]
    const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => v(x * 2.45, 2.75, z * 2.7)))
    scene.add(floor(40, 0.5), racks([[0, 0]]), ...layers, ...scans, dots(corners, 0xffffff, 0.2))
    return { scene, cam, update: (t) => {
      scans.forEach((s, i) => (s.position.y = Math.sin(t * 0.9 - i * 0.9) * 2.2))
      orbit(cam, t * 0.12, 14.5, 3, v(0, 0, 0))
    } }
  },
  // Workforce-ready seats coming online — Business Continuity
  continuity() {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100)
    const NX = 16, NZ = 16, GAP = 0.78
    const geo = new THREE.BoxGeometry(0.5, 0.42, 0.5)
    const mesh = new THREE.InstancedMesh(geo, deskMat, NX * NZ)
    const seed = new Float32Array(NX * NZ), dist = new Float32Array(NX * NZ)
    const m = new THREE.Matrix4()
    let i = 0
    for (let x = 0; x < NX; x++) for (let z = 0; z < NZ; z++) {
      const px = (x - (NX - 1) / 2) * GAP + (x % 4 > 1 ? 0.14 : -0.14), pz = (z - (NZ - 1) / 2) * GAP + (z % 4 > 1 ? 0.14 : -0.14)
      m.makeTranslation(px, 0, pz); mesh.setMatrixAt(i, m)
      seed[i] = Math.random(); dist[i++] = Math.hypot(px, pz) / 9 + Math.random() * 0.06
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1))
    geo.setAttribute('aDist', new THREE.InstancedBufferAttribute(dist, 1))
    mesh.frustumCulled = false
    const g = new THREE.Group()
    g.add(mesh, box(13.6, 1.6, 13.6, 0x28b183, 0.4, [0, 0.55, 0]), box(15, 2.2, 15, 0x1293e6, 0.18, [0, 0.85, 0]))
    scene.add(g)
    return { scene, cam, update: (t, tall) => { g.rotation.y = t * 0.06; tall ? orbit(cam, 0, 12, 30, v(0, 0, 0)) : orbit(cam, 0, 27, 15 + Math.sin(t * 0.2) * 1.5, v(0, 0, 0)) } }
  },
}

export function createViews() {
  const els = [...document.querySelectorAll('[data-viz]')]
  if (!els.length) return null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const dpr = Math.min(window.devicePixelRatio, 1.5)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  renderer.setScissorTest(true)
  const gl = renderer.domElement

  const views = els.map((el) => {
    const canvas = el.appendChild(document.createElement('canvas'))
    return { el, canvas, ctx: canvas.getContext('2d'), w: 0, h: 0, visible: false, built: null }
  })
  const byEl = new Map(views.map((vw) => [vw.el, vw]))

  let W = 0, H = 0
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const vw = byEl.get(e.target)
      vw.w = Math.max(2, Math.round(e.contentRect.width * dpr))
      vw.h = Math.max(2, Math.round(e.contentRect.height * dpr))
      vw.canvas.width = vw.w; vw.canvas.height = vw.h
    }
    W = Math.max(...views.map((x) => x.w)); H = Math.max(...views.map((x) => x.h))
    renderer.setSize(W, H, false)
  })
  const io = new IntersectionObserver((entries) => entries.forEach((e) => (byEl.get(e.target).visible = e.isIntersecting)), { rootMargin: '15%' })
  views.forEach((vw) => { ro.observe(vw.el); io.observe(vw.el) })

  const clock = new THREE.Clock()
  let pageVisible = true
  document.addEventListener('visibilitychange', () => { pageVisible = !document.hidden })

  function frame() {
    if (!pageVisible || !W) return
    const t = reduced ? 12 : clock.getElapsedTime()
    time.value = t
    for (const vw of views) {
      if (!vw.visible) continue
      vw.built ??= VIEWS[vw.el.dataset.viz]()
      const { scene, cam, update } = vw.built
      const aspect = vw.w / vw.h
      if (cam.aspect !== aspect) {
        cam.aspect = aspect
        // keep the subject framed in tall, narrow containers
        cam.zoom = aspect < 1 && vw.el.dataset.viz !== 'aisle' ? Math.max(0.6, aspect) : 1
        cam.updateProjectionMatrix()
      }
      update(t, aspect < 0.8)
      renderer.setViewport(0, 0, vw.w, vw.h)
      renderer.setScissor(0, 0, vw.w, vw.h)
      renderer.clear()
      renderer.render(scene, cam)
      vw.ctx.clearRect(0, 0, vw.w, vw.h)
      vw.ctx.drawImage(gl, 0, H - vw.h, vw.w, vw.h, 0, 0, vw.w, vw.h)
    }
  }
  return { frame }
}
