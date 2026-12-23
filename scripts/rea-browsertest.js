/* Browsertest der Reanimation (Playwright/Chromium). Gleiche Datei im NotSan- und im RS-Projekt, sie erkennt selbst, wo sie liegt.
 * - Startseite: „Reanimation üben“ ist zu sehen und führt zur Übungsseite und zurück (auch in niedrigen Laptop-Fenstern)
 * - Übungsseite: vier Regeln vor dem ersten Mal, Vorführung bis zur Auswertung, geschaffte Szene wird gemerkt
 * - eingebettet: Die Webseite bekommt SIMULATOR_VOLLBILD (Kopfleiste am Handy aus und wieder ein), Hell/Dunkel in beide Richtungen
 * - im Einsatz: Stillstand öffnet das Fenster, der Einsatz ruht, danach geht er weiter, die Auswertung hat den eigenen Block
 * - wer andere Regeln braucht (Kinder, Unfälle …), bekommt das bisherige Feld
 * Überall: keine Seitenfehler, keine fehlenden Dateien, nichts ragt aus dem Bild, Knöpfe mindestens 44 Pixel.
 * Aufruf: node scripts/rea-browsertest.js [--teil=1|2]        Bilder: REA_BILDER=<Ordner>
 * Playwright 1.63.0 per NODE_PATH. Die drei Schriftdateien lädt der Test einmal und legt sie im Temp-Ordner ab.
 */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process');
function playwright() { try { return require('playwright'); } catch (e) { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } }
const RS = fs.existsSync(path.join(__dirname, '../public/einsatz')), WURZEL = path.join(__dirname, RS ? '../public/einsatz' : '..'), BILDER = process.env.REA_BILDER || null, NUR = (process.argv.find(a => a.startsWith('--teil=')) || '').slice(7);
if (BILDER) fs.mkdirSync(BILDER, { recursive: true });
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.json': 'application/json', '.svg': 'image/svg+xml' };
const HUELLE = z => `<!DOCTYPE html><html><body style="margin:0"><script>window.post=[];addEventListener('message',e=>post.push(e.data));</script><iframe id="f" src="/${z}" style="border:0;width:100vw;height:100vh;display:block"></iframe></body></html>`;
const server = () => new Promise(ok => { const s = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), rel = decodeURIComponent(u.pathname).slice(1) || 'index.html';
    if (rel === '__huelle') { res.writeHead(200, { 'Content-Type': TYPEN['.html'] }); return res.end(HUELLE(u.searchParams.get('z'))); }
    const datei = path.join(WURZEL, path.normalize(rel)); if (!datei.startsWith(WURZEL) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPEN[path.extname(datei).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(datei).pipe(res);
}); s.listen(0, '127.0.0.1', () => ok(s)); });

let gut = 0, schlecht = 0; const pruefe = (name, ok, info) => { ok ? gut++ : schlecht++; console.log((ok ? 'OK     ' : 'FEHLER ') + name + (info !== undefined && info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); };
const TMP = path.join(os.tmpdir(), 'rea-schriften'); fs.mkdirSync(TMP, { recursive: true });
let adresse, browser;

// Neue Seite. uhr: Die Zeit läuft nur mit vor(ms), so dauert ein ganzer Einsatz ein paar Sekunden.
async function seite({ b = 1366, h = 650, handy = false, hell = false, uhr = false } = {}) {
    const c = await browser.newContext({ viewport: { width: b, height: h }, deviceScaleFactor: handy ? 2 : 1, isMobile: handy, hasTouch: handy, locale: 'de-DE' });
    await c.addInitScript(hell => { try { if (!localStorage.getItem('miq_theme')) localStorage.setItem('miq_theme', hell ? 'light' : 'dark'); } catch (e) { /* egal */ } }, hell);
    await c.route(u => u.hostname !== '127.0.0.1', async r => { const u = r.request().url(); if (!/\.woff2$/.test(u)) return r.abort();
        const n = path.join(TMP, u.split('/').pop()); if (!fs.existsSync(n)) { const a = await fetch(u); if (!a.ok) return r.abort(); fs.writeFileSync(n, Buffer.from(await a.arrayBuffer())); }
        return r.fulfill({ status: 200, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(n) }); });
    const p = await c.newPage(), fehler = []; p.on('pageerror', e => fehler.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) fehler.push(m.text().slice(0, 160)); }); p.on('response', r => { if (r.status() >= 400) fehler.push(r.status() + ' ' + r.url()); });
    if (uhr) { await p.clock.install(); await p.addInitScript(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 66); window.cancelAnimationFrame = n => clearTimeout(n); }); }
    return { c, p, fehler, vor: ms => p.clock.runFor(ms) };
}
// Nachrichten zwischen Seite und Rahmen kommen unter Last später an: nachsehen, bis der Wert stimmt, höchstens 5 Sekunden
async function bis(s, lies, gut) { const ende = Date.now() + 5000; let w; do { await s.vor(50); w = await lies(); if (gut(w)) break; await new Promise(z => setTimeout(z, 40)); } while (Date.now() < ende); return w; }
const foto = async (p, name) => { if (BILDER) await p.screenshot({ path: path.join(BILDER, (RS ? 'rs_' : 'notsan_') + name + '.png') }); };

// Spielt die Vorführung bis zur Auswertung und misst dabei jede Ansicht. holen: Ausdruck für das offene Fenster
async function spielen(s, ziel, holen, name) {
    const funde = new Set(), arten = new Set(); let ende = false;
    for (let i = 0; i < 1500 && !ende; i++) { await s.vor(400);
        const r = await ziel.evaluate(holen => { const f = eval(holen), w = f.wurzel, u = f.ui, aus = [];
            if (u.fertig) return { aus, ende: true };
            for (const n of w.children) { if (!n.offsetParent || /rea-(ansage|ende)/.test(n.className)) continue; const q = n.getBoundingClientRect(); if (q.height && (q.bottom > innerHeight + 1 || q.right > innerWidth + 1 || q.left < -1)) aus.push(n.className.split(' ')[0] + ' ragt hinaus'); }
            w.querySelectorAll('button').forEach(k => { if (!k.offsetParent || k.classList.contains('rea-satz')) return; const q = k.getBoundingClientRect(); if (q.height < 43.5 || q.width < 43.5) aus.push('Knopf klein ' + k.dataset.k); });
            const t = /undefined|NaN|\[object|\{n\}|\{x\}/.exec(w.innerText); if (t) aus.push('Text: ' + w.innerText.substr(Math.max(0, t.index - 30), 70));
            return { aus, ende: false, art: u.blatt ? 'blatt-' + u.blatt : u.art }; }, holen);
        r.aus.forEach(x => funde.add(r.art + ': ' + x)); ende = r.ende; if (r.art && !arten.has(r.art)) { arten.add(r.art); if (/^(kacheln|pause|frage)$/.test(r.art)) await foto(s.p, name + '_' + r.art); } }
    return { ende, funde: [...funde], arten: arten.size };
}

async function teil1() {
    const G = [['Laptop', { b: 1366, h: 650 }], ['Laptop hell', { b: 1280, h: 580, hell: !RS }], ['Handy', { b: 390, h: 664, handy: true }], ['kleines Handy', { b: 360, h: 560, handy: true, hell: !RS }]];
    await Promise.all(G.map(async ([name, g]) => { const s = await seite(g), { p } = s; await p.goto(adresse + 'index.html'); await p.waitForTimeout(350);
        const l = await p.evaluate(() => { const q = e => { const r = document.querySelector(e).getBoundingClientRect(); return { l: r.left, o: r.top, r: r.right, u: r.bottom, h: r.height }; }; return { start: q('.start-btn'), rea: q('.rea-knopf'), breit: document.documentElement.scrollWidth - innerWidth, H: innerHeight, B: innerWidth }; });
        pruefe(name + ': „Einsatz starten“ und „Reanimation üben“ sind ohne Rollen zu sehen', l.start.o >= 0 && l.rea.o >= l.start.u && l.rea.u <= l.H && l.rea.h >= 44 && l.start.h >= 43 && l.rea.l >= 0 && l.rea.r <= l.B && l.breit <= 0, `Start ${Math.round(l.start.o)}, Üben ${Math.round(l.rea.o)} von ${l.H}`); await foto(p, 'start_' + name.replace(/ /g, '_'));
        let land = null; if (!RS) { await p.selectOption('#stateSelector', 'Hessen'); land = 'Hessen'; }
        await p.click('.rea-knopf'); await p.waitForSelector('.szene'); await p.waitForTimeout(250); await foto(p, 'ueben_' + name.replace(/ /g, '_'));
        const u = await p.evaluate(() => ({ n: document.querySelectorAll('.szene').length, land: document.querySelector('#landfeld').hidden ? null : document.querySelector('#land').value, breit: document.documentElement.scrollWidth - innerWidth, lato: document.fonts.check('900 16px "Lato Rea"'), klein: [...document.querySelectorAll('button, a, select')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).length, thema: document.documentElement.dataset.thema }));
        pruefe(name + ': Übungsseite vollständig', u.n === (RS ? 3 : 4) && u.land === land && u.breit <= 0 && u.lato && !u.klein && u.thema === (g.hell ? 'hell' : 'dunkel'), u);
        await p.locator('[data-szene]').first().click(); const regeln = await p.locator('.vorher .regeln li').count(), passt = await p.evaluate(() => { const r = document.querySelector('.los').getBoundingClientRect(); return r.bottom <= innerHeight && r.height >= 44; });
        await p.click('.los'); await p.waitForFunction(() => !!window.reaOffen); await p.waitForTimeout(250); pruefe(name + ': vier Regeln, dann der Einsatz', regeln === 4 && passt && await p.evaluate(() => reaOffen.kern.zustand.t === 0 && !document.querySelector('.vorher'))); await foto(p, 'einsatz_' + name.replace(/ /g, '_'));
        await p.reload(); await p.waitForSelector('.szene'); await p.click('.zurueck'); await p.waitForSelector('.start-btn'); pruefe(name + ': zurück zum Simulator, keine Fehler', !s.fehler.length, s.fehler.slice(0, 3).join(' | ')); await s.c.close(); }));

    { // Vorführung auf der Übungsseite, eingebettet wie auf der Webseite
        const s = await seite({ b: 390, h: 664, handy: true, uhr: true }), { p } = s; await p.goto(adresse + '__huelle?z=' + encodeURIComponent('rea/index.html?szene=wohnzimmer&zeig=1&stumm=1')); await s.vor(500); const f = p.frame({ url: /rea\/index/ });
        const voll = () => p.evaluate(() => post.filter(d => d && d.type === 'SIMULATOR_VOLLBILD').map(d => d.an).join()); pruefe('Handy: Die Webseite blendet beim Öffnen die Kopfleiste aus', await voll() === 'false,true', await voll());
        const r = await spielen(s, f, 'reaOffen', 'vorfuehrung'); pruefe('Handy: Vorführung läuft bis zur Auswertung, nichts ragt hinaus', r.ende && !r.funde.length, r.funde.length ? r.funde.slice(0, 5) : r.arten + ' Ansichten'); await s.vor(600); await foto(p, 'auswertung');
        await f.evaluate(() => [...document.querySelectorAll('.rea button')].find(b => b.offsetParent && /Andere Szene/.test(b.innerText)).click()); await s.vor(300); pruefe('danach kommt die Kopfleiste wieder, die Auswahl ist da', (await voll()).endsWith('false') && await f.evaluate(() => document.querySelector('#buehne').hidden && document.querySelectorAll('.szene').length > 2));
        if (!RS) { await p.evaluate(() => document.getElementById('f').contentWindow.postMessage({ typ: 'MIQ_THEME', theme: 'light' }, '*')); const lies = () => f.evaluate(() => document.documentElement.dataset.thema + localStorage.getItem('miq_theme')), hell = await bis(s, lies, x => x === 'helllight'); await f.click('#thema'); const m = await bis(s, () => p.evaluate(() => JSON.stringify(post.filter(d => d && d.typ === 'MIQ_THEME_WECHSEL'))), x => x !== '[]'); pruefe('Hell/Dunkel: Webseite schaltet um, Knopf meldet es zurück', hell === 'helllight' && m === '[{"typ":"MIQ_THEME_WECHSEL","theme":"dark"}]', [hell, m]); }
        pruefe('Übungsseite eingebettet: keine Fehler', !s.fehler.length, s.fehler.slice(0, 3).join(' | ')); await s.c.close(); }
    // Großes Tablet hochkant und fast quadratische Fenster: Der Brustkorb mit den Händen ist immer im Bild
    await Promise.all([[1024, 1366], [1200, 1150]].map(async ([b, h]) => { const s = await seite({ b, h, uhr: true }), { p } = s; await p.goto(adresse + 'rea/index.html?szene=wohnzimmer&zeig=1&stumm=1'); let m;
        for (let i = 0; i < 80; i++) { await s.vor(400); m = await p.evaluate(() => { const w = document.querySelector('.rea'); if (!w) return {}; const f = w.querySelector('.rea-figur').style, z = n => parseFloat(f.getPropertyValue(n)); return { lage: w.dataset.lage, hand: Math.round(z('--x') + .33 * z('--g')), breit: w.querySelector('.rea-buehne').clientWidth }; }); if (m.lage === 'druecken') break; }
        await foto(p, 'gross_' + b); const r = await spielen(s, p, 'reaOffen', 'gross_' + b); pruefe(b + ' × ' + h + ': Hände auf dem Brustkorb zu sehen, nichts ragt hinaus', m.lage === 'druecken' && m.hand <= m.breit && r.ende && !r.funde.length && !s.fehler.length, r.funde.length ? r.funde.slice(0, 5) : m); await s.c.close(); }));
    { const s = await seite({ b: 390, h: 664, handy: true, uhr: true }), { p } = s; await p.goto(adresse + 'rea/index.html?szene=wohnzimmer&hilfe=1&stumm=1'); await s.vor(400); await p.evaluate(() => { ReaKern.autospiel(reaOffen.kern, x => x.zustand.phase === 'rosc'); reaOffen.zeichne(); }); await s.vor(6500);
      const g = await p.evaluate(() => (JSON.parse(localStorage.getItem('mq_rea_uebung')).geschafft || {})); pruefe('Geschaffte Szene wird gemerkt', (g[(RS ? 'rs' : 'notsan') + ':wohnzimmer'] || {}).mit === true && !s.fehler.length, g); await s.c.close(); }
}

async function teil2() {
    const FALL = RS ? 'rs_acs_hwi_01' : 'fall_01', ANDERE = RS ? ['rs_sids_01'] : ['fall_paed_02', 'fall_trauma_01', 'fall_gyn_01'];
    const start = async (s, fall, davor = '') => { await s.p.goto(adresse + (RS ? 'index.html' : 'index.html?fall=' + fall)); await s.vor(300);
        await s.p.evaluate(({ fall, RS, davor }) => { window.KINDER_TEST = { aus: true }; if (davor) eval(davor); if (RS) { document.getElementById('categorySelector').value = getAllCases().find(c => c.id === fall).category; startMission(fall); } else { document.getElementById('categorySelector').value = Object.keys(scenarioDB).find(k => scenarioDB[k].some(c => c.id === fall)); forcedCaseId = fall; startMission(); } }, { fall, RS, davor }); await s.vor(12000); };
    const uhr = p => p.evaluate(() => (document.getElementById('mission-timer') || {}).textContent), rea = p => p.evaluate(() => { const o = document.getElementById('rea-overlay'); return { offen: !!o, thema: o && o.dataset.thema, alt: document.getElementById('arrest-hud').classList.contains('hidden') }; });
    await Promise.all([['Laptop', { b: 1366, h: 650 }], ['Handy', { b: 390, h: 664, handy: true }], ...(RS ? [] : [['Handy hell', { b: 360, h: 640, handy: true, hell: true }]])].map(async ([name, g]) => {
        const s = await seite({ ...g, uhr: true }), { p } = s; await start(s, FALL, 'window.REA_TEST = { vorfuehrung: true }'); const t0 = await uhr(p); await p.evaluate(RS => RS ? triggerArrest('VF') : triggerArrest(), RS); await s.vor(700);
        const a = await rea(p); pruefe(name + ': Stillstand öffnet das neue Fenster, das alte Feld bleibt zu', a.offen && a.alt && a.thema === (g.hell ? 'hell' : 'dunkel'), a); await foto(p, 'im_einsatz_' + name.replace(/ /g, '_'));
        const r = await spielen(s, p, 'ReaAnschluss._fenster()', 'im_einsatz_' + name.replace(/ /g, '_')); pruefe(name + ': Reanimation läuft bis zur Auswertung, nichts ragt hinaus', r.ende && !r.funde.length, r.funde.length ? r.funde.slice(0, 5) : r.arten + ' Ansichten'); pruefe(name + ': so lange steht die Einsatzuhr', await uhr(p) === t0, t0); await s.vor(600); await foto(p, 'im_einsatz_ende_' + name.replace(/ /g, '_'));
        const min = await p.evaluate(() => ReaAnschluss._fenster().kern.zustand.t); await p.evaluate(() => [...document.querySelectorAll('#rea-overlay button')].find(b => b.offsetParent && /Zurück zum Einsatz/.test(b.innerText)).click()); await s.vor(1500);
        const z = await p.evaluate(() => ({ weg: !document.getElementById('rea-overlay'), lebt: !p.isArrest, note: p.reaListe.length })), sek = t => { const m = /(\d+):(\d\d)/.exec(t); return +m[1] * 60 + +m[2]; }; pruefe(name + ': zurück im Einsatz, die Uhr rechnet die Reanimation dazu', z.weg && z.lebt && z.note === 1 && Math.abs(sek(await uhr(p)) - sek(t0) - min) < 5, `${t0} + ${Math.round(min)} s = ${await uhr(p)}`); await foto(p, 'danach_' + name.replace(/ /g, '_'));
        await p.evaluate(RS => { if (!RS) { switchTab('HANDOVER'); document.getElementById('final-diagnosis').value = p.activeCase.diagnosis; document.getElementById('final-department').value = p.activeCase.department; } finishMission(); }, RS); await s.vor(1800); const block = await p.evaluate(() => { const e = document.getElementById('eval-list'), n = [...e.querySelectorAll('details, div, section')].find(x => /Protokoll der Reanimation/.test(x.textContent)); return { da: !!n, breit: document.documentElement.scrollWidth - innerWidth }; }); pruefe(name + ': Block in der Auswertung, keine Fehler', block.da && block.breit <= 0 && !s.fehler.length, s.fehler.slice(0, 3).join(' | '));
        await p.evaluate(() => { const n = [...document.getElementById('eval-list').querySelectorAll('*')].find(x => x.children.length < 4 && /^\s*Reanimation/.test(x.textContent)); if (n) n.scrollIntoView(); }); await s.vor(200); await foto(p, 'auswertung_einsatz_' + name.replace(/ /g, '_')); await s.c.close(); }));
    // Nach gut 30 Sekunden beenden: Die Auswertung muss trotzdem kommen, mit „noch offen“ und 40 Punkten Abzug in jeder Teilnote
    { const s = await seite({ b: 390, h: 664, handy: true, uhr: true }), { p } = s; await start(s, FALL); await p.evaluate(RS => RS ? triggerArrest('VF') : triggerArrest(), RS); await s.vor(500); await p.evaluate(() => ReaKern.autospiel(ReaAnschluss._fenster().kern, r => r.zustand.t >= 30)); await s.vor(300);
        const klick = t => p.evaluate(t => { const b = [...document.querySelectorAll('#rea-overlay button')].find(b => b.offsetParent && (b.dataset.k === t || b.innerText.includes(t))); if (b) b.click(); return !!b; }, t), wege = [await klick('raus:')]; await s.vor(400); wege.push(await klick('Beenden und auswerten')); await s.vor(600); wege.push(await klick('Zurück zum Einsatz')); await s.vor(1500);
        await p.evaluate(RS => { if (!RS) { switchTab('HANDOVER'); document.getElementById('final-diagnosis').value = p.activeCase.diagnosis; document.getElementById('final-department').value = p.activeCase.department; } finishMission(); }, RS); await s.vor(1800);
        const e = await p.evaluate(() => ({ zu: !document.getElementById('eval-modal').offsetHeight, offen: (document.getElementById('eval-list').innerText.match(/noch offen/g) || []).length, ende: document.getElementById('eval-list').innerText.includes('vorzeitig beendet'), schief: /NaN|undefined/.test(document.getElementById('eval-modal').innerText), breit: document.documentElement.scrollWidth - innerWidth }));
        pruefe('Vorzeitig beendet: Auswertung kommt vollständig', wege.every(Boolean) && !e.zu && e.offen >= 3 && e.ende && !e.schief && e.breit <= 0 && !s.fehler.length, [wege.join(), JSON.stringify(e), s.fehler.slice(0, 2).join(' | ')].join(' ')); await p.evaluate(() => { const n = [...document.querySelectorAll('#eval-list .eval-block')].find(x => /^\s*Reanimation/.test(x.textContent)); if (n) n.scrollIntoView(); }); await s.vor(200); await foto(p, 'vorzeitig_beendet'); await s.c.close(); }
    // Im Stillstand sind die Augen zu, auch wenn der Patient vorher weder blinzelte (GCS 15) noch bewusstlos war (GCS bis 8)
    for (const gcs of [15, 12, 7]) { const s = await seite({ uhr: true }), { p } = s; await start(s, FALL); await p.evaluate(g => { p.gcs = g; const n = document.getElementById('patient-augen-zu'); if (g === 12 && n.dataset.src) { n.classList.add('hidden'); n.removeAttribute('src'); } triggerArrest(); }, gcs);
        const a = await bis(s, () => p.evaluate(() => [...document.querySelectorAll('#rea-overlay img')].some(i => /augen-zu/.test(i.getAttribute('src') || '') && i.naturalWidth > 0 && !i.hidden)), x => x); pruefe('Stillstand bei GCS ' + gcs + ': Augen zu', a); await s.c.close(); }
    if (!RS) { const s = await seite({ uhr: true }), { p } = s; await start(s, FALL); await p.evaluate(() => triggerArrest()); await s.vor(500); const a = (await rea(p)).thema; await p.evaluate(() => toggleTheme()); await s.vor(200); const b = (await rea(p)).thema; pruefe('Hell/Dunkel wirkt auch auf das offene Fenster', a === 'dunkel' && b === 'hell', [a, b]); await foto(p, 'hell_im_einsatz'); await s.c.close(); }
    for (const f of ANDERE) { const s = await seite({ uhr: true }), { p } = s; await start(s, f); await p.evaluate(() => { if (!p.isArrest) triggerArrest(); }); await s.vor(500); const a = await rea(p); pruefe(f + ': bisheriges Feld, kein neues Fenster', !a.offen && !a.alt && !s.fehler.length, s.fehler.join(' | ')); await s.c.close(); }
}

(async () => { const s = await server(), t0 = Date.now(); adresse = 'http://127.0.0.1:' + s.address().port + '/'; browser = await playwright().chromium.launch();
    if (!NUR || NUR === '1') await teil1(); if (!NUR || NUR === '2') await teil2();
    await browser.close(); s.close(); console.log(`\n${RS ? 'RS' : 'NotSan'}: ${gut} bestanden, ${schlecht} nicht bestanden (${Math.round((Date.now() - t0) / 1000)} s)`); process.exit(schlecht ? 1 : 0);
})().catch(e => { console.log('ABBRUCH ' + String(e.stack).slice(0, 600)); process.exit(2); });
