// Simulator (seite.js) und das echte Fenster rea-fenster.js zusammen, im Seiten-Modell mini-dom.js.
// o: wurzel, dateien (Simulator), daten, kern, fenster, anschluss, ekg (volle Pfade), suche, bild (Millisekunden je Bild)
const vm = require('vm'), fs = require('fs'), path = require('path'), lade = require('./seite.js'), mini = require('./mini-dom.js');
module.exports = function (o) {
  const s = lade(o.wurzel, { suche: o.suche || '', dateien: o.dateien }), c = s.c, d = mini(), sim = s.document;
  const eigen = { createElement: d.createElement, body: d.body, getElementById: id => id === 'rea-overlay' ? d.body.querySelector('#rea-overlay') : sim.getElementById(id) };
  c.__doc = new Proxy(sim, { get: (t, k) => k === 'activeElement' ? d.activeElement : k in eigen ? eigen[k] : t[k] });
  c.__Image = function () { return new d.El('img'); };
  c.__win = new Proxy({}, { get: (t, k) => k === 'requestAnimationFrame' ? f => c.setTimeout(() => f(c.performance.now()), o.bild || 50) : c[k], set: (t, k, v) => { c[k] = v; return true; }, has: () => true });
  const code = f => fs.readFileSync(f, 'utf8');
  if (o.ekg) vm.runInContext(code(o.ekg), c, { filename: o.ekg });
  [o.daten, o.kern].forEach(f => vm.runInContext(code(f), c, { filename: f }));
  [o.fenster, o.anschluss].forEach(f => vm.runInContext('(function (window, document, Image, ResizeObserver) {' + code(f) + '\n})(__win, __doc, __Image, window.ResizeObserver);', c, { filename: f }));
  s.d = d; s.huelle = () => d.body.querySelector('#rea-overlay'); s.f = () => s.lauf('ReaAnschluss._fenster()');
  s.knopf = t => { const h = s.huelle(); return h && h.querySelectorAll('button').find(b => b.offsetParent && b.textContent.includes(t)); };
  s.tippe = t => { const b = s.knopf(t); if (!b) throw new Error('Knopf „' + t + '“ fehlt. Da sind: ' + (s.huelle() ? s.huelle().querySelectorAll('button').filter(b => b.offsetParent).map(b => b.textContent).join(' | ') : 'kein Fenster')); b.click(); };
  s.bisEnde = (max = 1500000) => { let n = 0; while (!s.f().ui.fertig && n < max) { s.vor(1000); n += 1000; } return s.f().ui.fertig ? n / 1000 : null; };
  return s;
};
