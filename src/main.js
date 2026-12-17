import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { createScene } from './scene.js'
import { createViews } from './views.js'

gsap.registerPlugin(ScrollTrigger, SplitText)

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches

/* ---------- Smooth scroll ---------- */
const lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 })
lenis.on('scroll', ScrollTrigger.update)
gsap.ticker.add((t) => lenis.raf(t * 1000))
gsap.ticker.lagSmoothing(0)
lenis.stop()
if (import.meta.env.DEV) window.lenis = lenis
ScrollTrigger.clearScrollMemory('manual')
window.scrollTo(0, 0)

/* ---------- WebGL ---------- */
let scene = null
try {
  scene = createScene($('#gl'))
  gsap.ticker.add(scene.frame)
} catch (e) {
  console.warn('WebGL unavailable', e)
  document.body.classList.add('no-webgl')
}
try {
  const views = createViews()
  if (views) gsap.ticker.add(views.frame)
} catch (e) {
  console.warn('WebGL views unavailable', e)
}

/* ---------- Scroll -> scene state ---------- */
const sec = Object.fromEntries($$('[data-section]').map((el) => [el.dataset.section, el]))
let M = {}
function measure() {
  const y = window.scrollY
  M.vh = window.innerHeight
  for (const k in sec) {
    const r = sec[k].getBoundingClientRect()
    M[k] = { top: r.top + y, bottom: r.bottom + y }
  }
}
const sols = $$('[data-sol]')
const solCount = $('[data-sol-count]')
let solActive = 0
function setSol(i) {
  if (i === solActive) return
  solActive = i
  sols.forEach((el, n) => el.classList.toggle('is-active', n === i))
  solCount.textContent = `0${i + 1} / 04`
}
function updateState() {
  const y = window.scrollY, vh = M.vh
  const p = (a, b) => clamp((y - a) / (b - a))
  const { ground, solutions, contact } = M
  if (!scene) return
  const T = scene.target

  const heroOut = p(vh * 0.15, vh * 1.1)
  const beforeGround = 1 - p(ground.top - vh * 0.9, ground.top - vh * 0.25)
  const contactIn = p(contact.top - vh * 0.9, contact.top - vh * 0.1)
  T.fibers = Math.max((1 - heroOut * 0.72) * beforeGround, contactIn * 0.75)
  T.tunnel = contactIn > 0 ? 1 - contactIn * 0.55 : p(0, vh * 1.4)

  T.terrainP = p(ground.top - vh * 0.7, ground.bottom - vh)
  T.terrain = p(ground.top - vh * 0.7, ground.top) * (1 - p(ground.bottom - vh * 1.1, ground.bottom - vh * 0.5)) * (1 - 0.45 * p(ground.top + vh * 0.9, ground.top + vh * 1.7))

  const sp = p(solutions.top, solutions.bottom - vh)
  const step = Math.min(3, Math.floor(sp * 4))
  const f = sp * 4 - step
  T.sol = sp >= 1 ? 3 : Math.min(3, step + gsap.utils.clamp(0, 1, (f - 0.62) / 0.38))
  T.rack = p(solutions.top - vh * 0.55, solutions.top - vh * 0.05) * (1 - p(solutions.bottom - vh * 1.0, solutions.bottom - vh * 0.55))
  setSol(Math.min(3, Math.floor(sp * 4 + 0.12)))
}
lenis.on('scroll', updateState)
ScrollTrigger.addEventListener('refresh', () => { measure(); updateState() })

/* ---------- Anchors ---------- */
$$('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href')
    const el = id === '#top' ? 0 : $(id)
    if (el === null) return
    e.preventDefault()
    closeMenu()
    lenis.scrollTo(el, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) })
  }),
)

/* ---------- Nav + menu ---------- */
const nav = $('[data-nav]'), burger = $('[data-burger]'), menu = $('[data-menu]')
let menuOpen = false
const menuTl = gsap.timeline({ paused: true })
  .set(menu, { visibility: 'visible' })
  .fromTo(menu, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.8, ease: 'expo.inOut' })
  .from('.menu__links a', { yPercent: 110, opacity: 0, duration: 0.7, stagger: 0.06, ease: 'expo.out' }, '-=0.3')
  .from('.menu__foot', { opacity: 0, duration: 0.4 }, '-=0.4')
function openMenu() {
  menuOpen = true
  document.body.classList.add('menu-open')
  burger.setAttribute('aria-expanded', 'true')
  menu.setAttribute('aria-hidden', 'false')
  lenis.stop()
  menuTl.timeScale(1).play()
}
function closeMenu() {
  if (!menuOpen) return
  menuOpen = false
  document.body.classList.remove('menu-open')
  burger.setAttribute('aria-expanded', 'false')
  menu.setAttribute('aria-hidden', 'true')
  lenis.start()
  menuTl.timeScale(1.6).reverse()
}
burger.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()))
window.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu())
lenis.on('scroll', ({ scroll, direction }) => {
  nav.classList.toggle('is-scrolled', scroll > 40)
  nav.classList.toggle('is-hidden', direction === 1 && scroll > window.innerHeight * 0.6 && !menuOpen)
})

/* ---------- Cursor + magnetic ---------- */
if (fine && !reduced) {
  const cursor = $('.cursor')
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.35, ease: 'power3' })
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.35, ease: 'power3' })
  window.addEventListener('pointermove', (e) => { xTo(e.clientX); yTo(e.clientY); cursor.classList.add('is-on') })
  document.addEventListener('pointerleave', () => cursor.classList.remove('is-on'))
  $$('a, button, [data-sol]').forEach((el) => {
    el.addEventListener('pointerenter', () => cursor.classList.add('is-hover'))
    el.addEventListener('pointerleave', () => cursor.classList.remove('is-hover'))
  })
  $$('[data-magnetic]').forEach((el) => {
    const x = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' })
    const y = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' })
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      x((e.clientX - r.left - r.width / 2) * 0.3)
      y((e.clientY - r.top - r.height / 2) * 0.4)
    })
    el.addEventListener('pointerleave', () => { x(0); y(0) })
  })
}

/* ---------- Marquees ---------- */
$$('[data-marquee]').forEach((m) => {
  const track = $('.marquee__track', m)
  for (let i = 0; i < 3; i++) m.appendChild(track.cloneNode(true)).setAttribute('aria-hidden', 'true')
})

/* ---------- Scroll animations ---------- */
function initAnimations() {
  const mm = gsap.matchMedia()

  // Split headings
  $$('[data-split]').forEach((el) => {
    SplitText.create(el, {
      type: 'lines,words',
      mask: 'lines',
      autoSplit: true,
      onSplit: (self) =>
        gsap.from(self.words, {
          yPercent: 115, rotate: 4, duration: 1.2, ease: 'expo.out', stagger: 0.05,
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        }),
    })
  })

  $$('[data-reveal]').forEach((el) =>
    gsap.from(el, { y: 40, opacity: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }),
  )
  $$('[data-reveal-list]').forEach((el) =>
    gsap.from(el.children, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.09, scrollTrigger: { trigger: el, start: 'top 88%', once: true } }),
  )

  // Counters
  $$('[data-count]').forEach((el) => {
    const end = +el.dataset.count, comma = el.dataset.format === 'comma'
    const o = { v: 0 }
    gsap.to(o, {
      v: end, duration: 2, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 92%', once: true },
      onUpdate: () => (el.textContent = comma ? Math.round(o.v).toLocaleString('en-US') : Math.round(o.v)),
    })
  })

  // Hero parallax out
  gsap.to('.hero__title', { yPercent: -18, opacity: 0.0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 20%', scrub: true } })
  gsap.to('.hero__bottom, .hero__top', { opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: '15% top', end: '55% top', scrub: true } })

  // Pillars: horizontal on desktop
  const track = $('[data-pillars-track]'), bar = $('[data-pillars-bar]'), pc = $('[data-pillar-count]')
  mm.add('(min-width: 900px)', () => {
    const dist = () => track.scrollWidth - window.innerWidth
    const tween = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: {
        trigger: '.pillars', start: 'top top', end: 'bottom bottom', scrub: 0.5, invalidateOnRefresh: true,
        onUpdate: (s) => {
          bar.style.transform = `scaleX(${s.progress})`
          pc.textContent = `0${Math.round(s.progress * 2) + 1} / 03`
        },
      },
    })
    $$('.pillar').forEach((p) => {
      gsap.fromTo($('.pillar__num', p), { xPercent: 40 }, { xPercent: -40, ease: 'none', scrollTrigger: { trigger: p, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true } })
    })
  })
  mm.add('(max-width: 899px)', () => {
    $$('.pillar').forEach((p) => {
      gsap.from($('.pillar__media', p), { clipPath: 'inset(100% 0 0 0)', duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: p, start: 'top 75%', once: true } })
      gsap.from($$('.pillar__title, .pillar__text', p), { y: 50, opacity: 0, duration: 1.1, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: p, start: 'top 80%', once: true } })
    })
  })

  // Ground: the 168ft count is scrubbed with the terrain rising
  const gc = $('[data-ground-count]')
  const g = { v: 0 }
  gsap.to(g, {
    v: 168, ease: 'power2.out',
    scrollTrigger: { trigger: '.ground', start: 'top 60%', end: 'top -15%', scrub: 0.6 },
    onUpdate: () => (gc.textContent = Math.round(g.v)),
  })
  gsap.fromTo('.ground__scale i', { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.ground', start: 'top 60%', end: 'top -15%', scrub: 0.6 } })
  gsap.to('.ground__figure', { opacity: 0.07, scale: 0.9, ease: 'none', scrollTrigger: { trigger: '.ground__content .display', start: 'top 95%', end: 'top 45%', scrub: true } })
  gsap.to('.ground__scale, .ground__label', { opacity: 0, ease: 'none', scrollTrigger: { trigger: '.ground__content .display', start: 'top 95%', end: 'top 60%', scrub: true } })

  $$('.colo__media, .feature__viz').forEach((el) =>
    gsap.from(el, { opacity: 0, scale: 0.9, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%', once: true } }),
  )

  // Additional services rows
  $$('[data-extra]').forEach((el) => {
    gsap.from(el, { '--line': 0, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } })
    gsap.from(el.children, { yPercent: 120, duration: 1.1, ease: 'expo.out', stagger: 0.06, scrollTrigger: { trigger: el, start: 'top 90%', once: true } })
  })

  // Spec cards: stacked, each one recedes as the next slides over it
  const specs = $$('.spec')
  specs.forEach((card, i) => {
    gsap.from($$('.spec__main li', card), { opacity: 0, x: -24, duration: 0.9, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: card, start: 'top 55%', once: true } })
    if (i < specs.length - 1)
      gsap.to(card, { scale: 0.92, filter: 'brightness(.45)', ease: 'none', scrollTrigger: { trigger: specs[i + 1], start: 'top bottom', end: 'top 12%', scrub: true } })
  })

  // Marquee drift follows scroll velocity
  $$('[data-marquee]').forEach((m) => {
    const dir = m.classList.contains('marquee--rev') ? 1 : -1
    gsap.fromTo(m, { xPercent: dir * -4 }, { xPercent: dir * 4, ease: 'none', scrollTrigger: { trigger: m, start: 'top bottom', end: 'bottom top', scrub: 0.8 } })
  })

  // Footer wordmark
  gsap.from('.footer__word', { yPercent: 60, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } })

  ScrollTrigger.refresh()
}

/* ---------- Form (no backend on the static build: hands off to the visitor's mail client) ---------- */
const form = $('[data-form]'), status = $('[data-form-status]')
form.addEventListener('submit', (e) => {
  e.preventDefault()
  if (!form.checkValidity()) {
    status.textContent = 'Please complete all three fields.'
    form.reportValidity()
    return
  }
  const d = new FormData(form)
  const subject = encodeURIComponent(`Website enquiry from ${d.get('name')}`)
  const body = encodeURIComponent(`${d.get('message')}\n\n— ${d.get('name')}\n${d.get('email')}`)
  window.location.href = `mailto:sales@inlandfiber.com?subject=${subject}&body=${body}`
  status.textContent = 'Thank you — your email app is opening to send this.'
})
$('[data-year]').textContent = new Date().getFullYear()

/* ---------- Preloader + intro ---------- */
function intro() {
  document.body.classList.remove('is-loading')
  lenis.start()
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
  tl.to('.loader__inner', { yPercent: -30, opacity: 0, duration: 0.7, ease: 'power3.in' })
    .to('.loader', { clipPath: 'inset(0 0 100% 0)', duration: 1.1, ease: 'expo.inOut' }, '-=0.25')
    .set('.loader', { display: 'none' })
    .from('.hero__title .line > span', { yPercent: 120, rotate: 5, duration: 1.5, stagger: 0.11 }, '-=0.6')
    .from('[data-hero-fade]', { y: 30, opacity: 0, duration: 1.2, stagger: 0.09 }, '-=1.1')
    .from('.nav', { yPercent: -100, opacity: 0, duration: 1, clearProps: 'all' }, '-=1.2')
  if (scene) tl.to(scene.target, { intro: 1, duration: 2.6, ease: 'power2.out' }, 0.5)
}

async function boot() {
  measure(); updateState()
  const count = $('[data-loader-count]'), barEl = $('[data-loader-bar]')
  const o = { v: 0 }
  const ready = Promise.race([
    Promise.all([document.fonts.ready, ...$$('img[loading="eager"]').map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r })))]),
    new Promise((r) => setTimeout(r, 5000)),
  ])
  const render = () => { count.textContent = Math.round(o.v); barEl.style.transform = `scaleX(${o.v / 100})` }
  if (reduced) { await ready; o.v = 100; render() }
  else {
    await gsap.to(o, { v: 82, duration: 1.3, ease: 'power2.inOut', onUpdate: render })
    await ready
    await gsap.to(o, { v: 100, duration: 0.5, ease: 'power2.out', onUpdate: render })
  }
  window.scrollTo(0, 0)
  initAnimations()
  intro()
}
boot()
