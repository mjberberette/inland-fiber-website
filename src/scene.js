import * as THREE from 'three'

const GREEN = new THREE.Color('#28b183')
const BLUE = new THREE.Color('#1293e6')

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= .5; } return s; }
`

/* ---------- Fibers: a bundle of light-carrying strands ---------- */
function createFibers(lowPower) {
  const LINES = lowPower ? 200 : 380
  const SEG = 150
  const count = LINES * SEG
  const aU = new Float32Array(count)
  const aRnd = new Float32Array(count * 3)
  const index = []
  for (let l = 0; l < LINES; l++) {
    const a = Math.random() * Math.PI * 2
    const r = Math.pow(Math.random(), 1.6) * 1.5 + 0.03
    const seed = Math.random()
    for (let s = 0; s < SEG; s++) {
      const i = l * SEG + s
      aU[i] = s / (SEG - 1)
      aRnd.set([a, r, seed], i * 3)
      if (s < SEG - 1) index.push(i, i + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1))
  geo.setAttribute('aRnd', new THREE.BufferAttribute(aRnd, 3))
  geo.setIndex(index)

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSpread: { value: 1 },
      uA: { value: GREEN },
      uB: { value: BLUE },
    },
    vertexShader: /* glsl */ `
      attribute float aU; attribute vec3 aRnd;
      uniform float uTime, uSpread;
      varying float vU, vSeed;
      void main(){
        float a = aRnd.x, r = aRnd.y, seed = aRnd.z;
        float x = (aU - .5) * 52.;
        float tw = a + aU * 9.42 + uTime * .12;
        float flare = (.3 + 3.4 * pow(abs(aU - .5) * 2., 2.2)) * uSpread;
        float wob = sin(aU * 11. + seed * 40. + uTime * .7) * .12 * (1. + r);
        vec3 p = vec3(
          x,
          sin(aU * 5. + uTime * .22) * 1.1 + cos(tw) * r * flare + wob,
          cos(aU * 3.4 + uTime * .17) * 1.4 + sin(tw) * r * flare * 1.4
        );
        vU = aU; vSeed = seed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpacity; uniform vec3 uA, uB;
      varying float vU, vSeed;
      void main(){
        float speed = .05 + vSeed * .16;
        float f = fract(vU * 1.6 - uTime * speed + vSeed * 9.);
        float pulse = pow(f, 26.) * 1.9 + pow(f, 5.) * .16;
        float edge = smoothstep(0., .08, vU) * smoothstep(1., .92, vU);
        vec3 col = mix(uB, uA, smoothstep(.25, .8, vSeed));
        col = mix(col, vec3(1.), pow(f, 40.) * .8);
        gl_FragColor = vec4(col, (.11 + pulse) * edge * uOpacity);
      }
    `,
  })
  const lines = new THREE.LineSegments(geo, mat)
  lines.frustumCulled = false
  return { object: lines, mat }
}

/* ---------- Terrain: the Central Florida ridge above sea level ---------- */
function createTerrain(lowPower) {
  const N = lowPower ? 130 : 210
  const SIZE = 64
  const pos = new Float32Array(N * N * 3)
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const k = (i * N + j) * 3
      pos[k] = (i / (N - 1) - 0.5) * SIZE
      pos[k + 2] = (j / (N - 1) - 0.5) * SIZE
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uRise: { value: 0 },
      uScale: { value: 1 },
      uA: { value: GREEN },
      uB: { value: BLUE },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uRise, uScale;
      varying float vH, vFade;
      ${NOISE}
      void main(){
        vec3 p = position;
        float ridge = exp(-(p.x * p.x) / 130.) * (.55 + .75 * fbm(p.xz * .11 + 3.));
        float h = ridge * 5.2 + fbm(p.xz * .22) * 1.3 - 1.25;
        h *= uRise;
        float water = step(h, 0.);
        p.y = mix(h, sin(p.x * .6 + uTime * .8) * .04 + sin(p.z * .5 - uTime * .6) * .04, water);
        vH = water > .5 ? -1. : h / 4.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vFade = smoothstep(34., 20., length(position.xz));
        gl_PointSize = uScale * mix(34., 20., water) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec3 uA, uB;
      varying float vH, vFade;
      void main(){
        float d = length(gl_PointCoord - .5);
        float a = smoothstep(.5, .1, d);
        vec3 col = vH < 0. ? uB * .8 : mix(uA * .8, mix(uA, vec3(1.), .4), clamp(vH, 0., 1.));
        float alpha = (vH < 0. ? .4 : .65 + vH * .5) * a * vFade * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false

  // Elevation marker: sea level -> ridge
  const markerGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 4.6, 0)])
  const markerMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false })
  const marker = new THREE.Line(markerGeo, markerMat)
  marker.position.set(0.6, 0, 4)
  const group = new THREE.Group()
  group.add(points, marker)
  return { object: group, mat, marker, markerMat }
}

/* ---------- Racks: partial rack -> full rack -> cage -> suite ---------- */
function createRacks() {
  const RACKS = 10
  const UNITS = 42
  const PITCH = 0.1
  const geo = new THREE.BoxGeometry(1, 0.082, 1.5)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSol: { value: 0 },
      uA: { value: GREEN },
      uB: { value: BLUE },
    },
    vertexShader: /* glsl */ `
      attribute float aRack, aU, aSeed;
      uniform float uSol;
      varying vec3 vN; varying vec2 vUv; varying float vActive, vSeed, vVis, vFront, vTop;
      void main(){
        float delay = aU / 42. * .25;
        float vis = aRack < .5 ? 1. : (aRack < 2.5 ? smoothstep(1.1 + delay, 1.65 + delay, uSol) : smoothstep(2.1 + delay, 2.65 + delay, uSol));
        float third = step(13.5, aU) * step(aU, 27.5);
        float fill = smoothstep(.1, .95, uSol);
        float wave = smoothstep(0., .15, fill - abs(aU - 20.5) / 20.5 * .85);
        vActive = aRack < .5 ? max(third, wave) : 1.;
        vVis = vis; vSeed = aSeed; vUv = uv;
        vFront = step(.5, normal.z); vTop = step(.5, normal.y);
        vN = normalize(normalMatrix * normal);
        vec3 p = position * vec3(mix(.6, 1., vis), vis, mix(.6, 1., vis));
        p.z += (1. - vActive) * -.12;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpacity; uniform vec3 uA, uB;
      varying vec3 vN; varying vec2 vUv; varying float vActive, vSeed, vVis, vFront, vTop;
      float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
      void main(){
        float light = .5 + .5 * dot(normalize(vN), normalize(vec3(.35, .55, .75)));
        vec3 col = mix(vec3(.022, .032, .045), vec3(.04, .075, .095), vActive) * (.35 + light * 1.5);
        if (vFront > .5) {
          // drive bays
          float bays = step(.12, fract(vUv.x * 14.)) * step(vUv.x, .64) * step(.06, vUv.x);
          col *= mix(1., .55, bays * step(.2, vUv.y) * step(vUv.y, .8));
          // status LEDs
          vec2 g = vec2(vUv.x * 30., vUv.y);
          float id = floor(g.x), fx = fract(g.x);
          float led = step(.3, fx) * step(fx, .7) * step(.36, g.y) * step(g.y, .66) * step(20.5, id) * step(id, 27.5);
          float rate = .4 + h(id + vSeed * 31.) * 2.2;
          float blink = step(.35, fract(h(id * 3.1 + vSeed * 17.) + uTime * rate * .5));
          vec3 lc = mix(uA, uB, step(.62, h(id * 7.7 + vSeed * 53.)));
          col += led * blink * lc * mix(.12, 2.4, vActive);
          // active edge light
          float edge = 1. - smoothstep(0., .012, vUv.x);
          col += edge * uA * 1.6 * vActive;
          float rim = (1. - smoothstep(0., .1, vUv.y)) + (1. - smoothstep(0., .1, 1. - vUv.y));
          col += rim * uA * .09 * vActive;
        }
        col += vTop * uA * .05 * vActive;
        gl_FragColor = vec4(col, uOpacity * step(.02, vVis) * mix(.5, 1., vActive));
      }
    `,
  })
  const mesh = new THREE.InstancedMesh(geo, mat, RACKS * UNITS)
  const aRack = new Float32Array(RACKS * UNITS)
  const aU = new Float32Array(RACKS * UNITS)
  const aSeed = new Float32Array(RACKS * UNITS)
  // rack slots: 0 = centre, 1-2 = cage neighbours, 3-4 = row ends, 5-9 = second row
  const slots = [
    [0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0],
    [-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1],
  ]
  const m = new THREE.Matrix4()
  let i = 0
  slots.forEach(([sx, sz], r) => {
    for (let u = 0; u < UNITS; u++) {
      m.makeTranslation(sx * 1.2, (u - (UNITS - 1) / 2) * PITCH, sz * 3.4)
      mesh.setMatrixAt(i, m)
      aRack[i] = r; aU[i] = u; aSeed[i] = Math.random()
      i++
    }
  })
  geo.setAttribute('aRack', new THREE.InstancedBufferAttribute(aRack, 1))
  geo.setAttribute('aU', new THREE.InstancedBufferAttribute(aU, 1))
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1))
  mesh.frustumCulled = false

  const lineMat = (color, opacity = 0) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })

  // Rack frame around the centre rack
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.1, 4.34, 1.62)), lineMat(0x9fd8ff))

  // Cage: vertical bars around three racks
  const cagePts = []
  const cw = 4.3, ch = 4.7, cd = 2.6
  const bar = (x, z) => cagePts.push(x, -ch / 2, z, x, ch / 2, z)
  for (let x = -cw / 2; x <= cw / 2 + 0.001; x += cw / 26) { bar(x, cd / 2); bar(x, -cd / 2) }
  for (let z = -cd / 2; z <= cd / 2 + 0.001; z += cd / 14) { bar(-cw / 2, z); bar(cw / 2, z) }
  ;[-ch / 2, 0, ch / 2].forEach((y) => {
    cagePts.push(-cw / 2, y, cd / 2, cw / 2, y, cd / 2, -cw / 2, y, -cd / 2, cw / 2, y, -cd / 2)
    cagePts.push(-cw / 2, y, -cd / 2, -cw / 2, y, cd / 2, cw / 2, y, -cd / 2, cw / 2, y, cd / 2)
  })
  const cageGeo = new THREE.BufferGeometry()
  cageGeo.setAttribute('position', new THREE.Float32BufferAttribute(cagePts, 3))
  const cage = new THREE.LineSegments(cageGeo, lineMat(0x28b183))

  // Suite: a private room around both rows
  const suite = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(8.4, 5.4, 7.6)), lineMat(0x28b183))
  suite.position.set(0, 0.25, -1.7)

  const floor = new THREE.GridHelper(40, 80, 0x1a4a66, 0x0e2a3c)
  floor.material.transparent = true
  floor.material.opacity = 0
  floor.material.depthWrite = false
  floor.position.y = -2.16

  const group = new THREE.Group()
  group.add(floor, mesh, frame, cage, suite)
  return { object: group, mat, frame, cage, suite, floor }
}

const lerp = (a, b, t) => a + (b - a) * t
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export function createScene(canvas) {
  const lowPower = matchMedia('(max-width: 800px), (pointer: coarse)').matches
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x000000, 0)
  renderer.autoClear = false

  // targets written by the page, eased values consumed by the renderer
  const target = { intro: 0, fibers: 1, tunnel: 0, terrain: 0, terrainP: 0, rack: 0, sol: 0 }
  const state = { ...target }
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 }

  const fibers = createFibers(lowPower)
  const fiberScene = new THREE.Scene()
  const fiberGroup = new THREE.Group()
  fiberGroup.add(fibers.object)
  fiberScene.add(fiberGroup)
  const fiberCam = new THREE.PerspectiveCamera(42, 1, 0.1, 200)

  const terrain = createTerrain(lowPower)
  const terrainScene = new THREE.Scene()
  terrainScene.add(terrain.object)
  const terrainCam = new THREE.PerspectiveCamera(40, 1, 0.1, 200)

  const racks = createRacks()
  const rackScene = new THREE.Scene()
  rackScene.add(racks.object)
  const rackCam = new THREE.PerspectiveCamera(34, 1, 0.1, 200)

  let W = 1, H = 1, portrait = false
  function resize() {
    W = window.innerWidth; H = window.innerHeight
    portrait = W < 900
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 2))
    renderer.setSize(W, H, false)
    for (const cam of [fiberCam, terrainCam, rackCam]) { cam.aspect = W / H; cam.updateProjectionMatrix() }
    // Push the rack off-centre so it sits beside (desktop) or above (mobile) the copy
    if (portrait) rackCam.setViewOffset(W, H, 0, H * 0.2, W, H)
    else rackCam.setViewOffset(W, H, -W * 0.2, 0, W, H)
    terrain.mat.uniforms.uScale.value = renderer.getPixelRatio() * (H / 900)
  }
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / W) * 2 - 1
    mouse.y = (e.clientY / H) * 2 - 1
  })

  // rack camera keyframes per solution: [position, lookAt]
  const rackKeys = [
    [new THREE.Vector3(3.4, 0.5, 7.4), new THREE.Vector3(0, 0, 0)],
    [new THREE.Vector3(4.2, 1.0, 8.2), new THREE.Vector3(0, 0, 0)],
    [new THREE.Vector3(5.6, 2.2, 10.6), new THREE.Vector3(0, 0, 0)],
    [new THREE.Vector3(10.5, 6.6, 15.5), new THREE.Vector3(0, -0.2, -1.6)],
  ]
  const rp = new THREE.Vector3(), rl = new THREE.Vector3()

  const clock = new THREE.Clock()
  let visible = true
  document.addEventListener('visibilitychange', () => { visible = !document.hidden })

  function frame() {
    if (!visible) return
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = reduced ? 20 : clock.elapsedTime
    const k = 1 - Math.pow(0.001, dt) // frame-rate independent easing
    for (const key in target) state[key] = lerp(state[key], target[key], key === 'sol' ? k * 0.7 : k)
    mouse.sx = lerp(mouse.sx, mouse.x, k * 0.5)
    mouse.sy = lerp(mouse.sy, mouse.y, k * 0.5)

    renderer.clear()

    // Fibers
    const fo = state.fibers * state.intro
    if (fo > 0.003) {
      fibers.mat.uniforms.uTime.value = t
      fibers.mat.uniforms.uOpacity.value = fo
      fibers.mat.uniforms.uSpread.value = lerp(2.4, 1, sstep(0, 1, state.intro))
      fiberGroup.rotation.y = lerp(-0.42, -Math.PI / 2, sstep(0, 1, state.tunnel)) + mouse.sx * 0.06
      fiberGroup.rotation.z = lerp(0.16, 0, state.tunnel)
      fiberGroup.position.y = portrait ? 0.4 : -0.3
      fiberCam.position.set(mouse.sx * 0.7, -mouse.sy * 0.5, lerp(15, 9, state.tunnel) + (1 - state.intro) * 6)
      fiberCam.lookAt(0, 0, 0)
      renderer.render(fiberScene, fiberCam)
    }

    // Terrain
    if (state.terrain > 0.003) {
      const p = state.terrainP
      terrain.mat.uniforms.uTime.value = t
      terrain.mat.uniforms.uOpacity.value = state.terrain
      terrain.mat.uniforms.uRise.value = sstep(0, 0.3, p)
      terrain.markerMat.opacity = state.terrain * sstep(0.2, 0.4, p) * 0.7
      terrain.marker.scale.y = sstep(0.2, 0.45, p)
      terrain.object.rotation.y = -0.5 + p * 0.9 + mouse.sx * 0.04
      terrainCam.position.set(0, lerp(9, 4.2, p) - mouse.sy * 0.4, lerp(30, 19, p))
      terrainCam.lookAt(0, lerp(0.5, 2.2, p), 0)
      renderer.clearDepth()
      renderer.render(terrainScene, terrainCam)
    }

    // Racks
    if (state.rack > 0.003) {
      const s = Math.min(2.999, Math.max(0, state.sol))
      const i = Math.floor(s), f = sstep(0, 1, s - i)
      rp.lerpVectors(rackKeys[i][0], rackKeys[i + 1][0], f)
      rl.lerpVectors(rackKeys[i][1], rackKeys[i + 1][1], f)
      if (portrait) rp.multiplyScalar(1.5)
      rackCam.position.set(rp.x + mouse.sx * 0.5, rp.y - mouse.sy * 0.4, rp.z)
      rackCam.lookAt(rl)
      racks.object.rotation.y = Math.sin(t * 0.25) * 0.12 - 0.15 + (1 - state.rack) * -0.8
      racks.mat.uniforms.uTime.value = t
      racks.mat.uniforms.uOpacity.value = state.rack
      racks.mat.uniforms.uSol.value = state.sol
      racks.frame.material.opacity = state.rack * 0.35 * (1 - sstep(1.1, 1.6, state.sol))
      racks.cage.material.opacity = state.rack * 0.5 * sstep(1.3, 2, state.sol) * (1 - sstep(2.15, 2.7, state.sol))
      racks.suite.material.opacity = state.rack * 0.6 * sstep(2.4, 3, state.sol)
      racks.floor.material.opacity = state.rack * 0.5
      renderer.clearDepth()
      renderer.render(rackScene, rackCam)
    }
  }

  return { target, frame, resize }
}
