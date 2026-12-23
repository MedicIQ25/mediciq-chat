// Prüft die Reanimation im RS-Simulator mit dem ECHTEN Fenster (public/einsatz/rea/js/rea-fenster.js), ohne Browser.
// Aufruf: node scripts/rea-fenster-pruefen.js [--teil=1|2]
const path = require('path'), fs = require('fs'), ladeMit = require('./rea-pruefung/mit-fenster.js'), W = path.join(__dirname, '../public/einsatz'), r = f => path.join(W, f);
const DATEIEN = ['js/rs-actions.js', 'js/rs-cases.js', 'js/rs-engine.js', 'js/rs-figuren.js', 'js/geburt-fenster.js', 'js/rs-geburt.js', 'js/rs-ui.js'], ZURUECK = 'Zurück zum Einsatz', NUR = (process.argv.find(a => a.startsWith('--teil=')) || '').slice(7);
let gut = 0, schlecht = 0; const pruefe = (n, ok, m = '') => { ok ? gut++ : schlecht++; console.log((ok ? 'OK     ' : 'FEHLER ') + n + (m !== '' ? '  [' + m + ']' : '')); };
function start(fall, i = 1) {
    const s = ladeMit({ wurzel: W, dateien: DATEIEN, ekg: r('rea/js/ekg-signal.js'), daten: r('rea/js/rea-daten.js'), kern: r('rea/js/rea-kern.js'), fenster: r('rea/js/rea-fenster.js'), anschluss: r('js/rs-rea.js') });
    s.lauf(`window.REA_TEST = { vorfuehrung: true }; (() => { let s = ${i * 7919 + 3}; Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; })();`);
    s.lauf(`document.getElementById('categorySelector').value = getAllCases().find(c => c.id === '${fall}').category; startMission('${fall}');`); return s;
}
if (!NUR || NUR === '1') { const s = start('rs_acs_hwi_01'); s.vor(3000); s.lauf('triggerArrest("VF")'); s.vor(500); const aed = s.huelle().querySelector('.rea');
    pruefe('AED-Ansicht, RS-Rolle, dunkel', aed.dataset.rolle === 'rs' && s.f().kern.aed === true && s.huelle().dataset.thema === 'dunkel', s.huelle().querySelector('.rea-szene').textContent); s.bisEnde();
    pruefe('kein Zugang, keine Medikamentengabe und keine Atemwegshilfe durch den RS', !s.f().kern.aktionen.some(a => ['iv', 'io', 'adrGeben', 'amioGeben', 'sga'].includes(a.a)), s.f().kern.aktionen.map(a => a.a).filter((a, i, l) => l.indexOf(a) === i).join(' '));
    s.tippe(ZURUECK); s.vor(500); pruefe('zurück im Einsatz', !s.huelle() && !s.lauf('p.ruhtSeit') && s.lauf('p.reaListe.length') === 1);
    pruefe('Webseite blendet die Kopfleiste aus und wieder ein', s.nachrichten.filter(n => n.type === 'SIMULATOR_VOLLBILD').map(n => n.an).join() === 'false,true,false'); }
for (const t of [1, 2]) if (!NUR || NUR === String(t)) {
    const faelle = JSON.parse(start('rs_acs_hwi_01').lauf('JSON.stringify(getAllCases().map(c => c.id))')); let n = 0, anders = 0, kaputt = 0, rosc = 0; const echt = [], bilder = new Set(), t0 = Date.now();
    faelle.forEach((f, i) => { if (i % 2 !== t - 1) return; try { const s = start(f, i + 1); if (!s.lauf('ReaAnschluss.aktiv()')) return anders++; n++; if (!s.lauf('p.isArrest')) s.lauf('triggerArrest()'); s.vor(100);
        s.huelle().querySelectorAll('img').forEach(b => bilder.add(b.src)); const e = s.bisEnde(); if (e === null) throw new Error('kein Ende'); echt.push(e); s.tippe(ZURUECK); s.vor(300);
        if (s.huelle() || s.lauf('p.ruhtSeit') || s.lauf('p.isArrest')) throw new Error('nicht zurück'); if (s.lauf('p.rea.ende') === 'rosc') rosc++; s.lauf('finishMission()'); if (!/Protokoll der Reanimation/.test(s.holen('eval-list').innerHTML)) throw new Error('Block in der Auswertung fehlt');
    } catch (x) { kaputt++; console.log('   FEHLER', f, String(x.stack).slice(0, 300)); } });
    echt.sort((a, b) => a - b); pruefe(`Teil ${t}: ${n} Einsätze durch das echte Fenster gespielt`, kaputt === 0, `Kreislauf zurück ${rosc}, bisheriges Feld ${anders}, echte Dauer ${echt[0]} bis ${echt[echt.length - 1]} s, Rechenzeit ${Math.round((Date.now() - t0) / 1000)} s`);
    const fehlt = [...bilder].filter(b => !fs.existsSync(path.join(W, b))); pruefe(`Teil ${t}: alle ${bilder.size} Bilder liegen im Projekt`, !fehlt.length, fehlt.join(', '));
}
console.log(`\n${gut} bestanden, ${schlecht} nicht bestanden`); process.exit(schlecht ? 1 : 0);
