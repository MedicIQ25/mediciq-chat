/* Klicktest des RS-Einsatz-Simulators (public/einsatz/) für „C1: Kinder, Geburt, Patientinnen“ (Playwright/Chromium).
 * Ein kleiner HTTP-Server im Skript liefert public/ aus, dazu unter /alt/einsatz/ den Stand von origin/main
 * (oder MQ_VERGLEICH) zum Vergleich. Die Uhr der Seite läuft über page.clock, damit Minuten in Sekunden vergehen.
 * Geprüft wird:
 * - die vier neuen Fälle „Geburt & Gyn“ (rs_gyn_01 … rs_gyn_04): Start, Geburt-Tab, typische Maßnahmen, typische
 *   Fehler (am Kind ziehen, Tamponade, vaginale Untersuchung, flache Rückenlage), Verlauf (Geburt, Krampfanfall,
 *   Linksseitenlage), Auswertung erscheint, Ergebnis-Nachricht mit kategorie 'gyn'
 * - Bestandsschutz: Für alle bisherigen Fälle ergibt dieselbe Maßnahmenfolge im neuen und im alten Stand genau
 *   dieselbe Bewertung; die neuen Maßnahmen tauchen in bisherigen Fällen nirgends auf
 * - Stichproben bisheriger Fälle (Kind, Patientin, ab 75 J., N2/N3) inkl. Auswertung
 * - Figuren: ohne Bilddateien bleibt alles wie bisher; mit (simulierten) Bilddateien wechselt die Figur
 * - keine Konsolenfehler (außer den erwarteten 404 der noch fehlenden Figurenbilder)
 * Aufruf (Playwright 1.63.0 passend zu chromium-1243):
 *   NODE_PATH=<ordner>/node_modules node scripts/c1-rs-browsertest.js
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const { execFileSync } = require('child_process');
const { geburtDurchspielen } = require('./geburt-fenster-durchlauf');

function playwright() {
    try { return require('playwright'); } catch (e) { /* global */ }
    const global = execFileSync('npm', ['root', '-g'], { shell: true }).toString().trim();
    return require(path.join(global, 'playwright'));
}

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const VERGLEICH = process.env.MQ_VERGLEICH || 'origin/main';
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
const FIGUR_404 = /\/assets\/(patient-(frau|schwangere(-oben|-unten)?|seniorin|senior)|kind-(saeugling|kleinkind|schulkind))\.webp$/;

let fehler = 0;
const pruefe = (bed, m) => { if (!bed) { fehler++; console.log('  FEHLER ' + m); } else if (process.env.MQ_LAUT) console.log('  ok ' + m); };

// alter Stand (nur Code; Bilder und Töne sind unverändert und kommen aus public/)
const altCache = {};
function altDatei(rel) {
    if (!(rel in altCache)) {
        try { altCache[rel] = execFileSync('git', ['show', `${VERGLEICH}:public/einsatz/${rel}`], { cwd: ROOT, maxBuffer: 20e6 }); }
        catch (e) { altCache[rel] = null; }
    }
    return altCache[rel];
}

function server() {
    return new Promise(res => {
        const s = http.createServer((req, rsp) => {
            let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
            if (u.endsWith('/')) u += 'index.html';
            const typ = TYPEN[path.extname(u)] || 'application/octet-stream';
            if (u.startsWith('/alt/einsatz/') && !u.startsWith('/alt/einsatz/assets/')) {
                const inhalt = altDatei(u.slice('/alt/einsatz/'.length));
                if (!inhalt) { rsp.writeHead(404); rsp.end(); return; }
                rsp.writeHead(200, { 'Content-Type': typ }); rsp.end(inhalt); return;
            }
            if (u.startsWith('/alt/')) u = u.slice(4);
            const f = path.join(PUBLIC, u);
            if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
            rsp.writeHead(200, { 'Content-Type': typ }); fs.createReadStream(f).pipe(rsp);
        });
        s.listen(0, '127.0.0.1', () => res(s));
    });
}

// ---------------------------------------------------------------------------------------------
// Hilfen in der Seite
// ---------------------------------------------------------------------------------------------
async function oeffne(ctx, url, konsole) {
    const page = await ctx.newPage();
    page.on('console', m => {
        if (m.type() !== 'error') return;
        const ort = (m.location() && m.location().url) || '';
        if (/404/.test(m.text()) && FIGUR_404.test(ort)) { konsole.erwartet404++; return; }
        konsole.fehler.push(`${m.text()} ${ort}`);
    });
    page.on('pageerror', e => konsole.fehler.push('pageerror: ' + e.message));
    // gleiche Zufallsfolge in jedem Lauf (Reanimation, EKG-Rauschen), damit alt und neu vergleichbar sind
    await page.addInitScript(() => { let s = 42; Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; });
    await page.clock.install({ time: new Date('2026-12-13T10:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-13T10:00:01Z'));
    await page.goto(url);
    await page.waitForFunction(() => typeof p !== 'undefined' && p.activeCase && !document.getElementById('sim-interface').classList.contains('hidden'), null, { polling: 100 });
    // EKG-Kurve nicht zeichnen (spart beim Vorspulen viel Zeit, ändert nichts am Ablauf)
    await page.evaluate(() => { initEKG = () => {}; if (typeof ekgAnimId !== 'undefined') cancelAnimationFrame(ekgAnimId); });
    await page.clock.runFor(500);
    return page;
}

// Maßnahme wie per Klick auslösen (Materialfenster: alles abhaken, Ziel wählen, bestätigen) und Zeit vorspulen
async function tue(page, token, ziel) {
    const dauer = await page.evaluate(({ token, ziel }) => {
        for (const tab of Object.keys(ACTIONS)) {
            const idx = ACTIONS[tab].findIndex(a => a.token === token);
            if (idx < 0) continue;
            const a = ACTIONS[tab][idx];
            processAction(tab, idx);
            const mm = document.getElementById('material-modal');
            if (mm && !mm.classList.contains('hidden')) {
                document.querySelectorAll('.m-check').forEach(c => { c.checked = true; });
                if (ziel) document.getElementById('action-target').value = ziel;
                confirmProc();
            }
            return (a.time || (a.needsMaterial ? 3 : 0)) * 1000;
        }
        throw new Error('Maßnahme fehlt: ' + token);
    }, { token, ziel });
    await page.clock.runFor(dauer + 400);
}
async function sauerstoff(page, geraet = 'maske', fluss = 10) {
    await page.evaluate(({ geraet, fluss }) => {
        const idx = ACTIONS.B.findIndex(a => a.token === 'o2_modal'); processAction('B', idx);
        document.getElementById('o2-device').value = geraet; document.getElementById('o2-flow').value = String(fluss); applyO2();
    }, { geraet, fluss });
    await page.clock.runFor(4500);
}
// warten, bis die Figur (rs-figuren.js lädt sie nach) im Bild ist und geladen hat
async function figurWarten(page, bild) {
    for (let i = 0; i < 50; i++) {
        const ok = await page.evaluate(b => { const el = document.getElementById('patient-body'); return el.getAttribute('src').endsWith(b) && el.complete && el.naturalWidth > 0; }, bild);
        if (ok) return true;
        await page.waitForTimeout(100);
    }
    return false;
}
async function grundcheck(page) {   // 4S und SAMPLER über ihre Fenster
    await page.evaluate(() => { showFourSModal(); closeFourSModal(); });
    for (const l of ['S', 'A', 'M', 'P']) {
        await page.evaluate(l => { if (document.getElementById('sampler-modal').classList.contains('hidden')) showSamplerModal(); askSampler(l); }, l);
        await page.clock.runFor(2500);
        await page.evaluate(() => document.querySelectorAll('.sampler-btn').forEach(b => { b.disabled = false; }));
    }
    await page.evaluate(() => closeSamplerModal());
}
const log = page => page.evaluate(() => document.getElementById('summary-content').innerText);
const zustand = page => page.evaluate(() => ({
    gyn: p.gyn ? JSON.parse(JSON.stringify(p.gyn)) : null, gcs: p.gcs, rr: p.rr_sys, hr: p.hr, spo2: p.spo2, position: p.position,
    done: p.evaluation.diagnosticsDone.slice(), contra: p.evaluation.contraDone.slice(), fehler: (p.evaluation.errorDetails || []).slice(),
    bild: document.getElementById('patient-body').getAttribute('src'), paed: document.getElementById('patient-view').classList.contains('paed-mode'),
    geburtTab: !document.getElementById('tab-geburt').classList.contains('hidden')
}));
async function beenden(page) {
    await page.evaluate(() => {
        window.__ergebnis = null;
        window.addEventListener('message', e => { if (e.data && e.data.typ === 'RS_SIMULATOR_ERGEBNIS') window.__ergebnis = e.data.ergebnisse; });
        finishMission();
    });
    await page.clock.runFor(1500);
    return page.evaluate(() => ({
        events: p.evaluation.scoreEvents.map(e => `${e.letter}|${e.weight}|${e.critical ? 'K' : ''}|${e.text}`),
        scores: ['X', 'A', 'B', 'C', 'D', 'E'].map(l => p.evaluation['score' + l]).concat(p.evaluation.overallScore),
        auswertung: !document.getElementById('eval-modal').classList.contains('hidden') && document.getElementById('eval-list').innerText.length > 100,
        ergebnis: window.__ergebnis
    }));
}
// Übergabe über die echten Fenster (Diagnose, Klinik, SINNHAFT-Schritte mit beliebigen Antworten)
async function uebergabe(page, diagnose, klinik) {
    await page.evaluate(({ diagnose, klinik }) => {
        window.__ergebnis = null;
        window.addEventListener('message', e => { if (e.data && e.data.typ === 'RS_SIMULATOR_ERGEBNIS') window.__ergebnis = e.data.ergebnisse; });
        switchTab('HANDOVER');
        document.getElementById('final-diagnosis').value = diagnose;
        document.getElementById('final-department').value = klinik;
        startSinnhaftHandover();
    }, { diagnose, klinik });
    for (let i = 0; i < 30; i++) {
        const weiter = await page.evaluate(() => {
            if (!p.sinnhaft || document.getElementById('sinnhaft-modal').classList.contains('hidden')) return false;
            const body = document.getElementById('sinnhaft-body');
            const gruppen = new Set([...body.querySelectorAll('input[type=radio]')].map(r => r.name));
            gruppen.forEach(n => { const r = body.querySelector(`input[name="${n}"]`); r.checked = true; r.dispatchEvent(new Event('change')); });
            const f = body.querySelector('[onclick^="answerSinnhaftFConfirm(true)"]') || body.querySelector('[onclick^="answerSinnhaftFPick"]');
            if (f) { f.click(); return true; }
            const b = document.getElementById('sinnhaft-continue');
            if (b && !b.disabled) b.click();
            return true;
        });
        if (!weiter) break;
        await page.clock.runFor(200);
    }
    await page.clock.runFor(1500);
    return page.evaluate(() => ({
        events: p.evaluation.scoreEvents.map(e => `${e.letter}|${e.weight}|${e.critical ? 'K' : ''}|${e.text}`),
        gesamt: p.evaluation.overallScore,
        auswertung: !document.getElementById('eval-modal').classList.contains('hidden'),
        ergebnis: window.__ergebnis
    }));
}
const hat = (events, teil) => events.some(e => e.includes(teil));

// ---------------------------------------------------------------------------------------------
(async () => {
    const srv = await server();
    const BASIS = `http://127.0.0.1:${srv.address().port}`;
    const browser = await playwright().chromium.launch();
    const konsole = { fehler: [], erwartet404: 0 };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const t0 = Date.now();
    try {
        // =========================== 1. Notgeburt – richtiger Weg (Geburtsfenster) ===========================
        console.log('rs_gyn_01 Notgeburt (richtiger Weg im Geburtsfenster, Übergabe über SINNHAFT)');
        const fensterOeffnen = async (pg, variante) => {
            await pg.evaluate(v => { window.GEBURT_TEST = { tempo: 8, variante: v }; switchTab('GEBURT'); }, variante);
            await pg.click('#tab-content .action-btn:has-text("Geburtsfenster")');
            await pg.waitForSelector('#gf-overlay .gf-panel');
        };
        const ruhig = { umschlingung: false, reize: false, atonie: false, plazenta: false };
        let page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_01`, konsole);
        let z = await zustand(page);
        pruefe(z.geburtTab, 'Geburt-Tab sichtbar');
        pruefe(z.gyn && z.gyn.geburt === 'kopf_sichtbar', 'Geburt läuft, Kopf sichtbar');
        pruefe(await figurWarten(page, 'patient-schwangere.webp') && !(await zustand(page)).paed, 'Schwangerenfigur geladen');
        const knoepfe = await page.evaluate(() => { switchTab('GEBURT'); const n = [...document.querySelectorAll('#tab-content .action-btn')].map(b => b.textContent); switchTab('ANAMNESE'); return n; });
        pruefe(knoepfe.length === 3 && /Geburtsfenster/.test(knoepfe[0]), `Geburt-Tab: Fensterknopf, Kopf nachsehen, Blutung (${knoepfe.length}: ${knoepfe.join(' | ')})`);
        await grundcheck(page);
        for (const t of ['psa', 'call_nef', 'call_hebamme', 'entkleiden_unten', 'kopf_sichtbar']) await tue(page, t);
        pruefe((await log(page)).includes('NEF ist alarmiert, Eintreffen in ca. 10 Minuten'), 'Notarzt-Anfahrt 10 Minuten (naDelayMs)');
        await page.clock.resume();
        await fensterOeffnen(page, { ...ruhig, umschlingung: true, reize: true, atonie: true, plazenta: true });
        let gf = await geburtDurchspielen(page, { rs: true, kopf: 'damm', schulter: 'senken', lage: 'halbsitzend', cm: '1520', kl: '5', nabel: true });
        pruefe(!gf.fehler.length, 'Geburtsfenster ohne Fehler ' + JSON.stringify(gf.fehler.map(f => f.key)));
        pruefe(/RS-Lektion/.test(gf.regel.quelle), 'Maßstab RS-Lektion und BPR');
        z = await zustand(page);
        pruefe(z.gyn.geburt === 'geboren' && ['kopf_sichtbar', 'geburt_vorbereiten', 'mitpressen', 'kopf_fuehren', 'nb_waerme', 'apgar', 'abnabeln', 'blutung_pp', 'plazenta'].every(t => z.done.includes(t)),
            'Fenster meldet die Schritte als bisherige Tokens ' + JSON.stringify(z.done));
        pruefe((await log(page)).includes('Geburt begleitet'), 'Geburtsprotokoll im Einsatzprotokoll');
        for (const t of ['spo2_clip', 'puls', 'temperatur', 'BZ']) await tue(page, t);
        await page.evaluate(() => { p.discovered.af = true; p.discovered.gcs = true; p.discovered.rr = true; ['mundraum', 'Lunge', 'X-Check', 'RR_Measure'].forEach(markDone); });
        let erg = await uebergabe(page, 'Notgeburt (Geburt vor Ort)', 'Gynäkologie / Geburtshilfe');
        pruefe(erg.auswertung, 'Auswertung erscheint');
        pruefe(erg.ergebnis && erg.ergebnis.kategorie === 'gyn' && erg.ergebnis.fallId === 'rs_gyn_01', 'Ergebnis-Nachricht mit kategorie gyn');
        const gynAbzug = erg.events.filter(e => /abgenabelt|Nabelklemmen|Geburt erst|RTW verlegt|Neugeborenes|abgesaugt|nicht durchgeführt|Kontraindiziert|Kopf beim|Nabelschnur|Blutung nach/.test(e));
        pruefe(!gynAbzug.length, 'keine Abzüge bei richtigem Geburtsablauf ' + JSON.stringify(gynAbzug));
        console.log(`  Gesamt ${erg.gesamt} %, offene Punkte: ${erg.events.length}, Hinweise im Fenster: ${gf.hinweise.length}`);
        await page.close();

        // =========================== 2. Notgeburt – typische Fehler ===========================
        console.log('rs_gyn_01 Notgeburt (Fehlerweg, Fenster öffnet sich von selbst)');
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_01`, konsole);
        await tue(page, 'toggle_rtw');
        await tue(page, 'vaginal_unters');
        await page.clock.resume();
        await page.evaluate(v => { window.GEBURT_TEST = { tempo: 8, variante: v }; p.evaluation.startTime = Date.now() - 151000; }, { ...ruhig, umschlingung: true });
        await page.waitForFunction(() => GeburtFenster.istOffen(), null, { timeout: 6000 });
        pruefe(await page.evaluate(() => GeburtFenster._zustand().phase === 3), 'Fenster öffnet sich nach 2,5 min von selbst in der Geburtsphase');
        gf = await geburtDurchspielen(page, { rs: true, kopf: 'keine', schulter: 'senken', nabel: false, frueh: true, absaugen: true, ziehen: true, spaetWarm: true, cm: '30', kl: '5' });
        pruefe(JSON.stringify(gf.fehler.map(f => f.key).sort()) === JSON.stringify(['abnabeln_frueh', 'absaugen', 'kalt', 'kopf_ungebremst']), 'Fensterfehler ' + JSON.stringify(gf.fehler.map(f => f.key)));
        erg = await beenden(page);
        pruefe(erg.auswertung, 'Auswertung erscheint');
        for (const [teil, m] of [['RTW verlegt', 'RTW vor der Geburt'], ['Am Kopf des Kindes gezogen', 'am Kind ziehen'], ['Vaginale Untersuchung', 'vaginale Untersuchung'],
            ['Zu früh abgenabelt', 'zu früh abgenabelt'], ['zu spät warm eingewickelt', 'Wärme zu spät'], ['abgesaugt', 'Absaugen'], ['Kopf beim Durchtritt', 'Kopf unkontrolliert'],
            ['Geburt vorbereitet (warme Tücher, 2 sterile Nabelklemmen, sterile Schere) – nicht durchgeführt', 'Geburt nicht vorbereitet']]) pruefe(hat(erg.events, teil), 'Abzug: ' + m);
        z = await zustand(page);
        pruefe(z.fehler.some(f => f.includes('Am Kopf des Kindes gezogen') || f.includes('Niemals am Kopf')), 'Ziehen am Kind steht bei den kritischen Fehlern ' + JSON.stringify(z.fehler).slice(0, 200));
        await page.close();

        // =========================== 3. Eklampsie ===========================
        console.log('rs_gyn_02 Eklampsie');
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_02`, konsole);
        z = await zustand(page);
        pruefe(z.gyn.krampf && z.gcs === 3, 'Krampfanfall läuft bei Eintreffen');
        await tue(page, 'ssl');
        z = await zustand(page);
        pruefe(!z.done.includes('ssl') && (await log(page)).includes('Während des Krampfanfalls nicht möglich'), 'Seitenlage während des Anfalls gesperrt');
        pruefe(!(await log(page)).includes('Schnarchende Atmung'), 'keine Atemweg-Warnung während des Anfalls');
        await tue(page, 'schutz_krampf');
        await page.clock.runFor(40000);
        z = await zustand(page);
        pruefe(!z.gyn.krampf && z.gcs <= 8, `Anfall endet, postiktal GCS ${z.gcs.toFixed(1)}`);
        await tue(page, 'linksseitenlage');
        z = await zustand(page);
        pruefe(z.done.includes('ssl') && z.gyn.links, 'Linksseitenlage zählt als Seitenlage');
        await tue(page, 'reizabschirmung');
        await sauerstoff(page);
        await tue(page, 'call_nef');
        await page.evaluate(() => { p.discovered.af = true; });
        await page.clock.runFor(200000);
        z = await zustand(page);
        pruefe(!(await log(page)).includes('Erneuter Krampfanfall'), 'mit Reizabschirmung kein weiterer Anfall');
        pruefe((await log(page)).includes('Der Notarzt trifft ein') && z.rr < 172, `Notarzt senkt den Blutdruck (RR ${Math.round(z.rr)})`);
        erg = await beenden(page);
        pruefe(erg.auswertung && !hat(erg.events, 'Seitenlage links') && !hat(erg.events, 'Reizabschirmung'), 'Seitenlage und Reizabschirmung gewertet');
        await page.close();
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_02`, konsole);
        await page.clock.runFor(42000);
        await tue(page, 'ssl');
        await page.clock.runFor(160000);
        pruefe((await log(page)).includes('Erneuter Krampfanfall'), 'ohne Reizabschirmung folgt ein weiterer Anfall');
        z = await zustand(page);
        pruefe(z.done.includes('linksseitenlage') && (await log(page)).includes('Bei Schwangeren immer auf die linke Seite'), 'stabile Seitenlage bei Schwangeren = links');
        erg = await beenden(page);
        pruefe(hat(erg.events, 'Erneuter Krampfanfall'), 'Abzug für weiteren Anfall');
        await page.close();

        // =========================== 4. Blutung Spätschwangerschaft ===========================
        console.log('rs_gyn_03 Blutung in der Spätschwangerschaft');
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_03`, konsole);
        await tue(page, 'tamponade');
        await tue(page, 'vaginal_unters');
        await tue(page, 'flach');
        pruefe((await log(page)).includes('nie flach auf den Rücken'), 'Hinweis bei flacher Rückenlage');
        await page.clock.runFor(30000);
        const rrVorher = (await zustand(page)).rr;
        await tue(page, 'linksseitenlage');
        await tue(page, 'sterile_vorlage');
        await tue(page, 'mutterpass');
        await tue(page, 'waerme');
        await page.clock.runFor(60000);
        z = await zustand(page);
        pruefe(z.gyn.links && z.rr > rrVorher, `Linksseitenlage stabilisiert etwas (RR ${Math.round(rrVorher)} → ${Math.round(z.rr)})`);
        erg = await beenden(page);
        pruefe(erg.auswertung, 'Auswertung erscheint');
        pruefe(hat(erg.events, 'Kontraindiziert: Tamponade') && hat(erg.events, 'Kontraindiziert: Vaginale Untersuchung') && hat(erg.events, 'Kontraindiziert: Flache Rückenlage'), 'Tamponade, vaginale Untersuchung, flache Lage als Fehler gewertet');
        pruefe(!hat(erg.events, 'Linksseitenlage bzw. Kippung') && !hat(erg.events, 'Sterile Vorlage'), 'Linksseitenlage und Vorlage gewertet');
        await page.close();

        // =========================== 5. Vena-cava-Kompressionssyndrom ===========================
        console.log('rs_gyn_04 Vena-cava-Kompressionssyndrom');
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_04`, konsole);
        await page.clock.runFor(30000);
        z = await zustand(page);
        pruefe(z.rr < 88, `in Rückenlage fällt der Blutdruck weiter (${Math.round(z.rr)})`);
        await tue(page, 'linksseitenlage');
        await page.clock.runFor(60000);
        z = await zustand(page);
        pruefe(z.rr >= 112 && z.hr <= 92, `Linksseitenlage: Erholung auf RR ${Math.round(z.rr)}, HF ${Math.round(z.hr)}`);
        await tue(page, 'entkleiden_oben');
        await tue(page, 'RR_Measure');
        erg = await beenden(page);
        pruefe(erg.auswertung && !hat(erg.events, 'zu spät') && !hat(erg.events, 'nicht erneut kontrolliert') && !hat(erg.events, 'Notarzt-Indikation'), 'rechtzeitig umgelagert, RR kontrolliert, kein NA nötig');
        await page.close();
        page = await oeffne(ctx, `${BASIS}/einsatz/?fall=rs_gyn_04`, konsole);
        await page.clock.runFor(130000);
        await tue(page, 'uterus_links');
        erg = await beenden(page);
        pruefe(hat(erg.events, 'Linksseitenlage zu spät') && hat(erg.events, 'nicht erneut kontrolliert'), 'zu spät umgelagert und RR nicht kontrolliert');
        await page.close();

        // =========================== 6. Stichproben bisheriger Fälle ===========================
        console.log('Stichproben bisheriger Fälle');
        const stichproben = [
            // seit den gelieferten Bildern (13.12.2026) mit der passenden Figur
            ['rs_krupp_01', 'kind-kleinkind.webp', true], ['rs_copd_01', 'patient-frau.webp', false], ['rs_exsikkose_01', 'patient-seniorin.webp', false],
            ['rs_oedem_01', 'patient-senior.webp', false], ['rs_acs_hwi_01', 'patient-mann.webp', false], ['rs_hoden_01', 'patient-mann.webp', false],
            ['rs_verbruehung_kind', 'kind-kleinkind.webp', true], ['rs_sids_01', 'kind-saeugling.webp', true]
        ];
        for (const [id, bild, paed] of stichproben) {
            page = await oeffne(ctx, `${BASIS}/einsatz/?fall=${id}`, konsole);
            await figurWarten(page, bild);
            z = await zustand(page);
            pruefe(z.bild.endsWith(bild) && z.paed === paed && !z.geburtTab, `${id}: Bild ${bild} (${z.bild}), ohne Geburt-Tab`);
            const sichtbar = await page.evaluate(() => ['ANAMNESE', 'X', 'C', 'D', 'E'].map(t => { switchTab(t); return document.getElementById('tab-content').innerText; }).join(' '));
            pruefe(!/Hebamme|Linksseitenlage|Tamponade|vaginal|Reizabschirmung|Vorlage/i.test(sichtbar), `${id}: keine Geburt-&-Gyn-Maßnahmen`);
            await grundcheck(page);
            await tue(page, 'spo2_clip');
            if (id === 'rs_verbruehung_kind') {
                await tue(page, 'kuehlung');
                pruefe((await log(page)).includes('kühlt eine Verbrühung nicht aktiv'), 'N3: Kühlen wird als Fehler erklärt');
            }
            erg = await beenden(page);
            pruefe(erg.auswertung, `${id}: Auswertung erscheint`);
            const lern = await page.evaluate(() => p.activeCase.lernziel);
            if (id === 'rs_sids_01') pruefe(lern.includes('15:2') && !lern.includes('30:2'), 'N2: Lernziel 15:2');
            if (id === 'rs_verbruehung_kind') {
                // Prüfseite: bei N2/N3 ändert sich nur der Lernziel-Text, die Bewertung bleibt wie bisher (kein Abzug fürs Kühlen)
                pruefe(/Keine Kühlung/.test(lern) && !hat(erg.events, 'Kühlung'), 'N3: neues Lernziel, Bewertung unverändert');
            }
            await page.close();
        }

        // =========================== 7. Bestandsschutz: alt gegen neu ===========================
        console.log(`Bestandsschutz: alle bisherigen Fälle, neu gegen ${VERGLEICH}`);
        const fallIds = async pfad => {
            const pg = await ctx.newPage(); await pg.goto(`${BASIS}${pfad}`);
            const l = await pg.evaluate(() => getAllCases().map(c => c.id)); await pg.close(); return l;
        };
        const ids = await fallIds('/alt/einsatz/');
        const neuIds = await fallIds('/einsatz/');
        // keine feste Fallzahl (die wächst mit jeder Etappe): Der alte Stand muss Fälle liefern, und keiner davon darf im neuen fehlen
        const fehlen = ids.filter(id => !neuIds.includes(id));
        pruefe(ids.length > 0, `alter Stand ${VERGLEICH} liefert Fälle (${ids.length})`);
        pruefe(!fehlen.length, `alle Fälle aus ${VERGLEICH} gibt es auch im neuen Stand${fehlen.length ? ' – es fehlen: ' + fehlen.join(', ') : ''}`);
        console.log(`  ${ids.length} Fälle in ${VERGLEICH}, ${neuIds.length} im neuen Stand`);
        // die Uhr gilt je Browser-Kontext: jeder Arbeiter bekommt seinen eigenen
        const ablauf = async (kx, url) => {
            const pg = await oeffne(kx, url, konsole);
            await pg.evaluate(() => { showFourSModal(); closeFourSModal(); });
            for (const t of ['psa', 'entkleiden_oben', 'spo2_clip', 'ssl', 'okh', 'waerme', 'call_nef']) await tue(pg, t);
            await pg.clock.runFor(20000);
            const e = await beenden(pg);
            const extra = await pg.evaluate(() => ({ dx: RS_DIAGNOSES[p.activeCategory].length, log: document.getElementById('summary-content').innerText.replace(/\[\d\d:\d\d\]/g, '') }));
            await pg.close();
            return { events: e.events, scores: e.scores, ...extra };
        };
        let gleich = 0;
        const offen = ids.slice();
        const arbeiter = async () => {
            const kx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
            while (offen.length) {
                const id = offen.shift();
                const alt = await ablauf(kx, `${BASIS}/alt/einsatz/?fall=${id}`);
                const neu = await ablauf(kx, `${BASIS}/einsatz/?fall=${id}`);
                const ok = JSON.stringify(alt.events) === JSON.stringify(neu.events) && JSON.stringify(alt.scores) === JSON.stringify(neu.scores) && alt.dx === neu.dx && alt.log === neu.log;
                if (ok) gleich++;
                else pruefe(false, `${id}: Bewertung/Ablauf weicht ab\n    alt ${JSON.stringify(alt.scores)} ${JSON.stringify(alt.events)}\n    neu ${JSON.stringify(neu.scores)} ${JSON.stringify(neu.events)}${alt.log === neu.log ? '' : '\n    Protokoll unterschiedlich'}`);
            }
            await kx.close();
        };
        await Promise.all([arbeiter(), arbeiter(), arbeiter(), arbeiter()]);
        console.log(`  ${gleich}/${ids.length} Fälle gleich bewertet`);

        // =========================== 8. Figuren mit gelieferten Bildern ===========================
        console.log('Figuren mit den gelieferten Bilddateien');
        const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        for (const [id, bild, paed, bekleidet] of [['rs_copd_01', 'patient-frau.webp', false], ['rs_exsikkose_01', 'patient-seniorin.webp', false], ['rs_oedem_01', 'patient-senior.webp', false],
            ['rs_krupp_01', 'kind-kleinkind.webp', true], ['rs_sids_01', 'kind-saeugling.webp', true], ['rs_asthma_status_kind', 'kind-schulkind.webp', true],
            ['rs_hoden_01', 'patient-mann.webp', false, true], ['rs_c2_jugend_01', 'patient-frau.webp', false, true], ['rs_gyn_01', 'patient-schwangere.webp', false], ['rs_acs_hwi_01', 'patient-mann.webp', false], ['rs_sbb_01', 'patient-frau.webp', false]]) {
            const pg = await oeffne(ctx2, `${BASIS}/einsatz/?fall=${id}`, konsole);
            await pg.clock.runFor(1000);
            const geladen = await figurWarten(pg, bild);
            const f = await zustand(pg);
            pruefe(geladen && f.bild.endsWith(bild) && f.paed === paed, `${id}: Figur ${bild} geladen (${f.bild}, paed-mode ${f.paed})`);
            // Frauenfiguren tragen die Hose der Schwangeren, alle anderen die bisherige
            const hose = await pg.evaluate(() => document.getElementById('layer-hose').dataset.src);
            const frauenHose = /patient-(frau|seniorin|schwangere)\.webp$/.test(bild);
            if (!paed) pruefe(frauenHose ? hose === 'patient-schwangere-unten.webp' : hose === 'patient-hose.webp', `${id}: Hose ${hose}`);
            // eigene Ebenen je Figur (Blässe, Augen zu, Lippen, Frakturen); Hämatom nur bei Mann und Frau, sonst ausgeblendet
            if (!paed) {
                const k = bild.replace(/^patient-|\.webp$/g, '');
                // die Ebenen werden nach der Dateiprüfung gesetzt – kurz warten
                for (let i = 0; i < 50 && !(await pg.evaluate(k => document.getElementById('patient-augen-zu').dataset.src === `patient-augen-zu-${k}.webp`, k)); i++) await pg.waitForTimeout(100);
                const eb = await pg.evaluate(() => Object.fromEntries(['patient-blass', 'patient-augen-zu', 'patient-lips', 'patient-monokelheamatom', 'patient-fraktur-oberschenkel-rechts', 'patient-fraktur-unterarm-links', 'patient-fraktur-unterarm-rechts', 'patient-fraktur-unteschenkel-links']
                    .map(i => { const el = document.getElementById(i); return [i, { src: el.dataset.src, aus: el.style.visibility === 'hidden' }]; })));
                for (const [i, e] of Object.entries(eb)) {
                    if (i === 'patient-monokelheamatom' && !['mann', 'frau'].includes(k)) pruefe(e.aus, `${id}: Hämatom bei ${k} nicht ausgeblendet`);
                    else pruefe(!e.aus && e.src === `${i}-${k}.webp`, `${id}: Ebene ${i} = ${e.src}${e.aus ? ' (aus)' : ''} statt eigener Datei für ${k}`);
                }
                // die Dateien laden wirklich
                const fehlt = await pg.evaluate(async files => { const r = []; for (const d of files) { const ok = await new Promise(res => { const im = new Image(); im.onload = () => res(im.naturalWidth > 0); im.onerror = () => res(false); im.src = asset(d); }); if (!ok) r.push(d); } return r; }, Object.values(eb).map(e => e.src).filter(Boolean));
                pruefe(!fehlt.length, `${id}: Ebenen-Dateien fehlen ${fehlt.join(', ')}`);
            }
            if (id === 'rs_sbb_01') {
                await pg.evaluate(() => document.getElementById('patient-monokelheamatom').classList.remove('hidden'));
                await pg.waitForTimeout(200);
                pruefe(await pg.evaluate(() => /patient-monokelheamatom-frau\.webp$/.test(document.getElementById('patient-monokelheamatom').getAttribute('src') || '')), 'rs_sbb_01: Hämatom der Frau geladen');
            }
            if (bekleidet) {
                await tue(pg, 'entkleiden_oben');
                const sichtbar = await pg.evaluate(() => !document.getElementById('layer-pullover').classList.contains('hidden') && !p.isDressedUpper);
                pruefe(sichtbar, `${id}: Jugendliche bleiben im Bild bekleidet`);
            }
            if (id === 'rs_gyn_01') {
                const k = await pg.evaluate(() => [document.getElementById('layer-pullover').dataset.src, document.getElementById('layer-hose').dataset.src]);
                pruefe(k[0] === 'patient-schwangere-oben.webp' && k[1] === 'patient-schwangere-unten.webp', 'Schwangere: eigene Kleidung');
            }
            await pg.close();
        }
        await ctx2.close();
    } catch (e) {
        fehler++; console.log('ABBRUCH ' + (e && e.stack || e));
    } finally {
        pruefe(!konsole.fehler.length, 'keine Konsolenfehler ' + JSON.stringify(konsole.fehler.slice(0, 10)));
        pruefe(!konsole.erwartet404, `alle Figurenbilder vorhanden (${konsole.erwartet404} fehlen)`);
        console.log(`(${konsole.erwartet404} erwartete 404 für noch fehlende Figurenbilder, ${Math.round((Date.now() - t0) / 1000)} s)`);
        await browser.close();
        srv.close();
        console.log(fehler ? `${fehler} FEHLER` : 'ALLES OK');
        process.exit(fehler ? 1 : 0);
    }
})();
