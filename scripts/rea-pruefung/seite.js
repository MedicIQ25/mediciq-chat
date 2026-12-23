// Lädt den Simulator-Code OHNE Browser in einer vm mit einfachen Platzhaltern für die Seite (NotSan- und RS-Simulator).
// Uhr und Taktgeber sind gestellt: vor(ms) lässt die Zeit laufen.
const vm = require('vm'), fs = require('fs'), path = require('path');
module.exports = function lade(W, opt = {}) {
  let jetzt = 1766400000000; // fester Startwert
  let nr = 1; const timer = new Map();
  const elemente = new Map();
  function klassen(anfang) { const s = new Set(anfang || []); return {
    add: (...a) => a.forEach(x => s.add(x)), remove: (...a) => a.forEach(x => s.delete(x)),
    toggle: (x, f) => { const an = f === undefined ? !s.has(x) : !!f; an ? s.add(x) : s.delete(x); return an; }, contains: x => s.has(x), _s: s, get length() { return s.size; }, [Symbol.iterator]: () => s[Symbol.iterator]() }; }
  const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : (() => ({ addColorStop() {}, width: 10 })), set: (t, k, v) => { t[k] = v; return true; } });
  function el(id, tag) {
    const e = { id: id || '', tagName: (tag || 'DIV').toUpperCase(), classList: klassen(), style: { setProperty() {}, removeProperty() {} }, dataset: {}, children: [], options: [], childNodes: [],
      textContent: '', innerHTML: '', innerText: '', value: '', checked: false, disabled: false, src: '', title: '', width: 600, height: 150, clientWidth: 600, clientHeight: 150, scrollTop: 0, scrollHeight: 0, offsetWidth: 600,
      _attr: {}, setAttribute(k, v) { this._attr[k] = String(v); }, getAttribute(k) { return k in this._attr ? this._attr[k] : null; }, removeAttribute(k) { delete this._attr[k]; }, hasAttribute(k) { return k in this._attr; }, toggleAttribute() {},
      addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, appendChild(c) { this.children.push(c); return c; }, append() {}, prepend() {}, insertAdjacentHTML(p, h) { this.innerHTML += h; }, insertBefore(c) { return c; }, remove() {}, removeChild() {}, replaceChildren() {},
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, focus() {}, blur() {}, click() {}, scrollIntoView() {}, getContext() { return ctx2d; }, getBoundingClientRect() { return { x: 0, y: 0, width: 600, height: 150, top: 0, left: 0, right: 600, bottom: 150 }; }, play() { return Promise.resolve(); }, pause() {}, contains() { return false; } };
    e.parentElement = null; Object.defineProperty(e, 'src', { get() { return e._attr.src || ''; }, set(v) { e._attr.src = String(v); } }); return e; // wie im Browser: src steht auch im Attribut
  }
  const holen = id => { if (!elemente.has(id)) { const e = el(id); if (/^(arrest-hud|tab-rea|.*-modal|layer-|patient-(?!body|view|lips))/.test(id)) e.classList.add('hidden'); e.parentElement = el(''); elemente.set(id, e); } return elemente.get(id); };
  const document = { getElementById: holen, querySelector: () => null, querySelectorAll: sel => sel === `[id$="-modal"]` ? [...elemente.values()].filter(e => /-modal$/.test(e.id)) : [], createElement: t => el('', t), createElementNS: (n, t) => el('', t), addEventListener(typ, fn) { (this._h[typ] = this._h[typ] || []).push(fn); }, _h: {}, removeEventListener() {}, body: el('body'), head: el('head'), documentElement: el('html'), hidden: false, visibilityState: 'visible', readyState: 'complete', createTextNode: t => ({ textContent: t }) };
  const speicher = {}; const localStorage = { getItem: k => k in speicher ? speicher[k] : null, setItem: (k, v) => { speicher[k] = String(v); }, removeItem: k => { delete speicher[k]; } };
  const nachrichten = [];
  function Ton() { return { play: () => Promise.resolve(), pause() {}, addEventListener() {}, paused: true, volume: 1, loop: false, currentTime: 0 }; }
  const g = { console, document, localStorage, sessionStorage: localStorage, navigator: { userAgent: 'node', maxTouchPoints: 0 }, location: { search: opt.suche || '', href: 'http://x/', reload() {} }, performance: { now: () => jetzt },
    setTimeout: (f, ms = 0) => { const n = nr++; timer.set(n, { f, um: jetzt + ms }); return n; }, clearTimeout: n => timer.delete(n),
    setInterval: (f, ms) => { const n = nr++; timer.set(n, { f, um: jetzt + ms, alle: ms }); return n; }, clearInterval: n => timer.delete(n),
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, queueMicrotask: f => { micro.push(f); }, Audio: Ton, Image: function () { return el('', 'img'); }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), MutationObserver: function () { return { observe() {}, disconnect() {} }; }, ResizeObserver: function () { return { observe() {}, disconnect() {} }; },
    alert: t => alarme.push(t), confirm: () => true, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), URLSearchParams, URL, fetch: () => Promise.reject(new Error('kein Netz')), open: () => null, innerWidth: 1366, innerHeight: 860, devicePixelRatio: 1, postMessage: m => nachrichten.push(m), Intl, structuredClone };
  const micro = []; const alarme = [];
  g.AudioContext = function () { const kn = () => ({ connect() {}, disconnect() {}, start() {}, stop() {}, frequency: { setValueAtTime() {}, value: 0, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, gain: { setValueAtTime() {}, value: 0, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }, type: "" }); return { state: "running", currentTime: 0, destination: {}, createOscillator: kn, createGain: kn, resume: () => Promise.resolve(), suspend: () => Promise.resolve() }; };
  g.window = g; g.self = g; g.parent = { postMessage: m => nachrichten.push(m) }; g.top = g; g.globalThis = g;
  const c = vm.createContext(g);
  c.__jetzt = () => jetzt;
  vm.runInContext('Date.now = () => __jetzt();', c);
  const dateien = opt.dateien || ['js/geburt-fenster.js', 'js/kinder-fenster.js', 'js/script.js'];
  dateien.forEach(f => vm.runInContext(fs.readFileSync(path.isAbsolute(f) ? f : path.join(W, f), 'utf8'), c, { filename: f }));
  const leere = () => { while (micro.length) micro.shift()(); };
  leere();
  return {
    c, holen, nachrichten, alarme, document,
    lauf: code => { const r = vm.runInContext(code, c); leere(); return r; },
    jetzt: () => jetzt,
    vor(ms) { const ziel = jetzt + ms; for (;;) { let n = null, best = Infinity; for (const [k, t] of timer) if (t.um <= ziel && t.um < best) { best = t.um; n = k; } if (n === null) break; const t = timer.get(n); jetzt = Math.max(jetzt, t.um); if (t.alle) t.um = jetzt + t.alle; else timer.delete(n); t.f(); leere(); } jetzt = ziel; },
    akte: () => holen('summary-content').innerHTML.replace(/<div class="log-entry"/g, '\n<div').replace(/<[^>]+>/g, '').trim()
  };
};
