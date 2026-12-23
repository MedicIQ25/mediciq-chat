// Kleines Seiten-Modell für Node: genug, um das echte rea/js/rea-fenster.js ohne Browser laufen zu lassen (kein Layout, keine Farben).
const LEER = new Set(['br', 'img', 'input', 'hr']);
const auf = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
module.exports = function (klick) {
  const doc = { activeElement: null };
  class Stil { constructor() { this.cssText = ''; } setProperty(k, v) { this[k] = String(v); } removeProperty(k) { delete this[k]; } getPropertyValue(k) { return this[k] || ''; } }
  class Text { constructor(t) { this.text = t; this.parent = null; } }
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.attr = {}; this.kinder = []; this.parent = null; this.hoerer = {}; this.style = new Stil(); this.scrollTop = 0; this.tabIndex = 0; this.width = 0; this.height = 0;
      const e = this; this.dataset = new Proxy({}, { get: (t, k) => typeof k === 'string' ? e.attr['data-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())] : undefined, set: (t, k, v) => { e.attr['data-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())] = String(v); return true; }, has: (t, k) => ('data-' + k) in e.attr, deleteProperty: (t, k) => { delete e.attr['data-' + k]; return true; } });
      this.classList = { _l: () => (e.attr.class || '').split(/\s+/).filter(Boolean), add: (...k) => { e.attr.class = [...new Set([...e.classList._l(), ...k])].join(' '); }, remove: (...k) => { e.attr.class = e.classList._l().filter(x => !k.includes(x)).join(' '); }, contains: k => e.classList._l().includes(k), toggle: (k, an) => { an = an === undefined ? !e.classList.contains(k) : !!an; an ? e.classList.add(k) : e.classList.remove(k); return an; } };
    }
    get className() { return this.attr.class || ''; } set className(v) { this.attr.class = v; }
    get id() { return this.attr.id || ''; } set id(v) { this.attr.id = v; }
    get src() { return this.attr.src || ''; } set src(v) { this.attr.src = v; }
    get hidden() { return 'hidden' in this.attr; } set hidden(v) { if (v) this.attr.hidden = ''; else delete this.attr.hidden; }
    get disabled() { return 'disabled' in this.attr; }
    get children() { return this.kinder.filter(k => k instanceof El); }
    get parentElement() { return this.parent; }
    get clientWidth() { return 360; } get clientHeight() { return 120; }
    get offsetParent() { for (let e = this; e; e = e.parent) { if (e.hidden) return null; if (e === doc.body) return this.parent; } return null; }
    get isConnected() { for (let e = this; e; e = e.parent) if (e === doc.body) return true; return false; }
    get textContent() { return this.kinder.map(k => k instanceof El ? k.textContent : k.text).join(''); } set textContent(t) { this.kinder = [new Text(String(t))]; }
    set innerHTML(h) { this.kinder.forEach(k => { k.parent = null; }); this.kinder = []; lies(String(h), this); }
    get innerHTML() { return this.kinder.map(k => k instanceof El ? k.outerHTML : k.text).join(''); }
    get outerHTML() { const t = this.tagName.toLowerCase(); return '<' + t + Object.entries(this.attr).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + '>' + this.innerHTML + '</' + t + '>'; }
    setAttribute(k, v) { this.attr[k] = String(v); } getAttribute(k) { return k in this.attr ? this.attr[k] : null; } removeAttribute(k) { delete this.attr[k]; } hasAttribute(k) { return k in this.attr; }
    appendChild(c) { if (c.parent) c.remove(); c.parent = this; this.kinder.push(c); return c; }
    remove() { if (this.parent) { this.parent.kinder = this.parent.kinder.filter(k => k !== this); this.parent = null; } }
    contains(n) { for (let e = n; e; e = e.parent) if (e === this) return true; return false; }
    matches(sel) { return sel.split(',').some(s => passt(this, s.trim().split(/\s+/))); }
    closest(sel) { for (let e = this; e; e = e.parent) if (e.matches(sel)) return e; return null; }
    querySelectorAll(sel) { const l = []; const geh = e => e.children.forEach(k => { if (k.matches(sel)) l.push(k); geh(k); }); geh(this); return l; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    addEventListener(t, f) { (this.hoerer[t] = this.hoerer[t] || []).push(f); } removeEventListener(t, f) { this.hoerer[t] = (this.hoerer[t] || []).filter(x => x !== f); }
    dispatchEvent(ev) { ev.target = ev.target || this; for (let e = this; e; e = e.parent) (e.hoerer[ev.type] || []).slice().forEach(f => f(ev)); return true; }
    click() { if (!this.disabled) this.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} }); }
    focus() { doc.activeElement = this; } blur() {} scrollIntoView() {} getBoundingClientRect() { return { width: 360, height: 120, top: 0, left: 0, right: 360, bottom: 120 }; }
    getContext() { return this._ctx = this._ctx || new Proxy({}, { get: (t, k) => k in t ? t[k] : () => ({ addColorStop() {} }), set: (t, k, v) => { t[k] = v; return true; } }); }
  }
  function einfach(e, s) {
    if (/:last-child$/.test(s)) { const g = e.parent ? e.parent.children : [e]; if (g[g.length - 1] !== e) return false; s = s.replace(/:last-child$/, ''); }
    const m = /^([a-zA-Z0-9]*)((?:[.#][\w-]+|\[[^\]]+\])*)$/.exec(s); if (!m) throw new Error('Auswahl nicht bekannt: ' + s);
    if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
    return (m[2].match(/[.#][\w-]+|\[[^\]]+\]/g) || []).every(t => t[0] === '.' ? e.classList.contains(t.slice(1)) : t[0] === '#' ? e.id === t.slice(1) : (x => x[2] !== undefined ? e.attr[x[1]] === x[2] : x[1] in e.attr)(/^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(t)));
  }
  function passt(e, teile) { if (!einfach(e, teile[teile.length - 1])) return false; let i = teile.length - 2, a = e.parent; while (i >= 0 && a) { if (einfach(a, teile[i])) i--; a = a.parent; } return i < 0; }
  function lies(h, ziel) {
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s=>\/]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)|(<)/g; let m, wo = ziel; const offen = [ziel];
    while ((m = re.exec(h))) {
      if (m[6]) throw new Error('HTML nicht lesbar bei: ' + h.slice(m.index, m.index + 80));
      if (m[5] !== undefined) { const t = new Text(auf(m[5])); t.parent = wo; wo.kinder.push(t); continue; }
      const tag = m[2].toLowerCase();
      if (m[1]) { if (offen.length < 2 || wo.tagName.toLowerCase() !== tag) throw new Error('</' + tag + '> passt nicht zu <' + wo.tagName + '> in: ' + h.slice(Math.max(0, m.index - 120), m.index + 20)); offen.pop(); wo = offen[offen.length - 1]; continue; }
      const e = new El(tag); (m[3].match(/[^\s=>\/]+(?:="[^"]*")?/g) || []).forEach(a => { const i = a.indexOf('='); if (i < 0) e.attr[a] = ''; else e.attr[a.slice(0, i)] = auf(a.slice(i + 2, -1)); });
      e.parent = wo; wo.kinder.push(e); if (!m[4] && !LEER.has(tag)) { offen.push(e); wo = e; }
    }
    if (offen.length > 1) throw new Error('<' + wo.tagName + '> nicht geschlossen in: ' + h.slice(0, 160));
  }
  doc.body = new El('body'); doc.El = El; doc.createElement = t => new El(t);
  return doc;
};
