// ==========================================================================================
// medicIQ – Reanimation: Oberfläche
// ==========================================================================================
// Ein Bildschirm, zwei Zustände: „Es wird gedrückt“ und „PAUSE“. Jeder Knopf ist eine Ansage.
// Rechnet nichts selbst: alles kommt aus rea-kern.js (Ablauf) und rea-daten.js (Texte).
//
//   const f = ReaFenster.oeffnen({
//     ziel: element, land: 'NRW', rolle: 'notsan' | 'rs', hilfe: true, fall: ReaDaten.SZENEN[0],
//     vorhanden: { pads: true, … }, bilder: 'bilder/', stumm: false, vorfuehrung: false,
//     onEnde(ergebnis) {}, onZurueck() {}
//   });
//   f.schliessen();
// ==========================================================================================
(function (global) {
'use strict';
const D = global.ReaDaten, K = global.ReaKern;
const BPM = 110;                                    // Takt der Hände und des Taktgebers
const ZUEGIG = 3, TEAM = 8;                         // Zeitraffer: jemand hat noch Hände frei · RS, wenn das Notarzt-Team arbeitet
const SPERRE = 0.45;                                // Sekunden Schutz gegen Doppeltipp, wenn die Knöpfe wechseln

// Trennstellen für lange Wörter auf schmalen Knöpfen
const TRENN = [['Spannungspneumothorax', 'Spannungspneumo\u00ADthorax'], ['Spannungspneu', 'Spannungs\u00ADpneu'], ['Herzbeuteltamponade', 'Herzbeutel\u00ADtamponade'], ['Thromboembolie', 'Thrombo\u00ADembolie'], ['Lungenembolie', 'Lungen\u00ADembolie'], ['Sauerstoffmangel', 'Sauerstoff\u00ADmangel'], ['Volumenmangel', 'Volumen\u00ADmangel'], ['Kammerflimmern', 'Kammer\u00ADflimmern'], ['Hyperkaliämie', 'Hyper\u00ADkaliämie'], ['Medikamente', 'Medika\u00ADmente'], ['Atemwegshilfe', 'Atemwegs\u00ADhilfe'], ['Stoffwechsel', 'Stoff\u00ADwechsel'], ['Unterkühlung', 'Unter\u00ADkühlung']];
const trenn = s => TRENN.reduce((t, [a, b]) => t.replace(a, b), s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uhr = K.uhr;
const ZEICHEN = {
    defi: '<path d="M12 20S3.8 15.2 3.8 9.3A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 8.2 2.1C20.2 15.2 12 20 12 20z"/><path d="m12.9 9-2.5 3.6h3.3L11.4 16"/>',
    atem: '<path d="M3 9h10.2a2.8 2.8 0 1 0-2.8-2.8M3 13h14.4a2.8 2.8 0 1 1-2.8 2.8M3 17h7"/>',
    med: '<g transform="rotate(45 12 12)"><rect x="9" y="6.5" width="6" height="11" rx="1"/><path d="M12 17.5V22M12 6.5V3M9.5 3h5M9 10.2h3M9 13.6h3"/></g>',
    ursache: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 5.3 5.3"/>',
    stopp: '<path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2z"/><path d="M9.3 9v6M14.7 9v6"/>',
    vor: '<path d="m5 6 6 6-6 6M13 6l6 6-6 6"/>',
    zu: '<path d="M6 6l12 12M18 6 6 18"/>',
    ok: '<path d="m5 12.6 4.6 4.6L19 7.4"/>',
    ton: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9.2a4.4 4.4 0 0 1 0 5.6M18.2 6.6a8 8 0 0 1 0 10.8"/>',
    stumm: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    funk: '<rect x="7" y="8" width="10" height="13" rx="2"/><path d="M9.5 8V2.8M10 12h4M10 15h4"/>',
    rufen: '<path d="M4 5h16v11h-9l-4.5 4v-4H4z"/>',
    auge: '<path d="M2.5 12S6 5.6 12 5.6 21.5 12 21.5 12 18 18.4 12 18.4 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    mund: '<path d="M3.2 11C5.8 7.9 8.9 6.3 10.2 6.3c.8 0 1.2.7 1.8.7s1-.7 1.8-.7c1.3 0 4.4 1.6 7 4.7-1.7 4.4-4.9 7-8.8 7s-7.1-2.6-8.8-7z"/><path d="M3.2 11c5.9 1.9 11.7 1.9 17.6 0"/>',
    absaugen: '<path d="M12 3.2s5.8 6.4 5.8 11a5.8 5.8 0 0 1-11.6 0c0-4.6 5.8-11 5.8-11z"/>',
    druck: '<path d="M12 3v9M8.4 8.6 12 12.2l3.6-3.6"/><path d="M4 16.5h16M6.5 20.5h11"/>',
    mehr: '<path d="m9 6 6 6-6 6"/>',
    blitz: '<path d="M13 2.5 5.5 13.5H11L10 21.5l8.5-11.5h-6z"/>',
    puls: '<path d="M2.5 12h5l2.5-6 4 12 2.5-6h5"/>',
    tausch: '<path d="M4 8h13.5L14 4.5M20 16H6.5l3.5 3.5"/>',
    zurueck: '<path d="M9 5 4 10l5 5"/><path d="M4.5 10H14a5.5 5.5 0 0 1 0 11h-3"/>',
    halt: '<path d="M12 3.6 21.5 20h-19z"/><path d="M12 10v4.4M12 17.2v.1"/>',
    warten: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>'
};
const ic = n => '<svg class="rea-i" viewBox="0 0 24 24" aria-hidden="true">' + ZEICHEN[n] + '</svg>';

// Welche Kurve gehört zu welchem Rhythmus?
function kurve(rh, fall) {
    if (rh === 'VF') return { rhythmus: 'kammerflimmern' };
    if (rh === 'PVT') return { rhythmus: 'vt', hf: 185 };
    if (rh === 'ASY') return { rhythmus: 'asystolie' };
    return Object.assign({ rhythmus: 'sinustachy', hf: 110 }, (fall || {}).ekg);
}
// Kleine Vergleichskurve als SVG
const kurvenSpeicher = {};
function kurvenbild(rh, fall, sek) {
    const k = kurve(rh, fall), id = JSON.stringify([k, sek]);
    if (kurvenSpeicher[id]) return kurvenSpeicher[id];
    const s = global.EKGSignal.strom(Object.assign({ seed: 11 }, k)), p = [], n = 150;
    s.wert(0);
    for (let i = 0; i <= n; i++) p.push((i * 120 / n).toFixed(1) + ',' + (22 - 15 * Math.max(-1.1, Math.min(1.3, s.wert(1 + i * (sek || 2.4) / n)))).toFixed(1));
    return kurvenSpeicher[id] = '<svg class="rea-kurve" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + p.join(' ') + '"/></svg>';
}
const KURZ = D.RHYTHMUS_NAME;

// ------------------------------------------------------------------ Töne (WebAudio, ohne Dateien)
// Am Handy darf Ton erst nach einem Tipp starten. Bis dahin wird nichts gesammelt, sonst käme später alles auf einmal.
function tonGeber() {
    let ctx = null, an = true;
    const still = p => { if (p && p.catch) p.catch(() => {}); };
    function wecken() {
        if (!an) return;
        try { ctx = ctx || new (global.AudioContext || global.webkitAudioContext)(); if (ctx.state !== 'running') still(ctx.resume()); } catch (e) { ctx = null; }
    }
    function pieps(f, dauer, laut, art, bis) {
        if (!an || !ctx || ctx.state !== 'running') return;
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
        o.type = art || 'sine'; o.frequency.setValueAtTime(f, t); if (bis) o.frequency.exponentialRampToValueAtTime(bis, t + dauer);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(laut, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dauer + 0.02);
    }
    return {
        stumm(x) { an = !x; wecken(); }, wecken, zu() { const c = ctx; ctx = null; an = false; if (c && c.close) try { still(c.close()); } catch (e) { /* schon zu */ } },
        takt() { pieps(620, 0.05, 0.035, 'triangle'); }, atem() { pieps(240, 0.5, 0.02, 'sine', 180); },
        laden() { pieps(320, 1.9, 0.045, 'sine', 1150); }, geladen() { pieps(1150, 0.16, 0.05); setTimeout(() => pieps(1150, 0.16, 0.05), 210); },
        schock() { pieps(150, 0.32, 0.22, 'square', 42); }, sekunde(eng) { pieps(eng ? 920 : 700, 0.07, eng ? 0.06 : 0.035); },
        gut() { pieps(660, 0.12, 0.04); setTimeout(() => pieps(880, 0.18, 0.04), 120); }, halt() { pieps(300, 0.2, 0.06, 'triangle', 220); }
    };
}

// ==========================================================================================
// Weitere Angaben: hilfeSelbst = Hilfe, wenn nach der Vorführung selbst geübt wird · neuerFall(hilfe) = Fall für „Noch einmal“
// einsatz: true = läuft im echten Simulator-Einsatz (andere Wörter) · figurBilder: { koerper, augenZu } = Bild aus dem Einsatz
function oeffnen(o) {
    o = Object.assign({}, o);
    const bilder = o.bilder || 'bilder/', vorherAktiv = document.activeElement;
    const wurzel = document.createElement('div');
    wurzel.className = 'rea'; wurzel.tabIndex = -1; wurzel.lang = 'de';
    wurzel.setAttribute('role', 'application'); wurzel.setAttribute('aria-label', o.einsatz ? 'Reanimation' : 'Reanimation üben');
    wurzel.innerHTML =
        '<header class="rea-kopf"></header>' +
        '<section class="rea-szene"></section>' +
        '<section class="rea-monitor"><canvas></canvas><div class="rea-werte"></div></section>' +
        '<section class="rea-buehne"><div class="rea-boden"></div><p class="rea-bildfehler" hidden>Das Bild lädt nicht. Die Übung läuft trotzdem.</p><div class="rea-figur"></div><svg class="rea-ring" aria-hidden="true"><path class="bahn"/><path class="lauf"/></svg><span class="rea-ki">Mit KI erstellt</span><div class="rea-frist"></div><div class="rea-team"></div></section>' +
        '<section class="rea-log" aria-hidden="true"></section>' +
        '<section class="rea-wort"></section>' +
        '<section class="rea-feld"></section>' +
        '<section class="rea-takt"></section>' +
        '<section class="rea-blatt" role="dialog" hidden></section>' +
        '<section class="rea-ende" hidden></section>' +
        '<div class="rea-ansage" aria-live="polite"></div>';
    o.ziel.appendChild(wurzel);
    // Solange das Fenster offen ist, sind die Knöpfe dahinter auch für Tastatur und Bildschirmleser weg
    const verdeckt = Array.from(document.body.children || []).filter(n => !n.contains(wurzel) && !n.inert); verdeckt.forEach(n => { n.inert = true; });
    const q = s => wurzel.querySelector(s);
    const el = { kopf: q('.rea-kopf'), monitor: q('.rea-monitor'), leinwand: q('canvas'), werte: q('.rea-werte'), buehne: q('.rea-buehne'), figur: q('.rea-figur'), ring: q('.rea-ring'), bahn: q('.bahn'), ringLauf: q('.lauf'), frist: q('.rea-frist'), szene: q('.rea-szene'), team: q('.rea-team'), log: q('.rea-log'), wort: q('.rea-wort'), feld: q('.rea-feld'), takt: q('.rea-takt'), blatt: q('.rea-blatt'), ende: q('.rea-ende'), ansage: q('.rea-ansage') };
    const ton = tonGeber(); ton.stumm(!!o.stumm);
    const sanft = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let r, z, ui, strom, kernO, lebt = true, zuletzt = null, echt = 0, gezeichnet = -1, gedrueckt = null, stumm = !!o.stumm, vorgemacht = false, laeufe = 0;
    const ebenen = {};

    // -------------------------------------------------------------- Start und Neustart
    const regel = D.LAENDER[o.land] || D.LAND_SONST;
    function kernOptionen() { return { land: o.land, rolle: o.rolle, hilfe: !!o.hilfe, geraet: o.geraet, fall: o.fall, vorhanden: o.vorhanden }; }
    function beginnen(kern, satz) {
        kernO = kernO || kernOptionen();
        laeufe++;                                                       // im Einsatz zählt nur der erste Lauf
        r = kern || K.neu(kernO); z = r.zustand; o.angehalten = false; if (o.vorfuehrung) vorgemacht = true;
        ui = { lauf: null, rat: null, blatt: null, blattGezeichnet: null, fokusBlatt: false, alleHinweise: false, uOffen: -1, uFrage: false, sperre: 0, art: '', spul: null, spulWarnung: -9, meldung: satz ? { text: satz, bis: echt + 5 } : null, antwort: null, fertig: false, roscSeit: null, uebergabe: null, schlag: 0, takt: 0, sekunde: -1, zeigen: null, zeigePause: 1.2, gelesen: '', ereignis: z.ereignisse.length };
        strom = null; puffer = null;
        el.ende.hidden = true; el.blatt.hidden = true; wurzel.dataset.rolle = r.rs ? 'rs' : 'notsan';
        ['kopf', 'werte', 'team', 'wort', 'feld', 'takt', 'blatt', 'log', 'ende', 'frist', 'szene'].forEach(n => { el[n]._h = null; });
        figurBauen(); zeichne(); wurzel.focus({ preventScroll: true });
    }
    function neuerLauf(hilfe) { o.vorfuehrung = false; vorgemacht = false; if (hilfe != null) o.hilfe = hilfe; if (o.neuerFall) o.fall = o.neuerFall(!!o.hilfe) || o.fall; kernO = null; beginnen(); }
    function figurBauen() {
        const f = r.fall.figur || 'mann', eigen = o.figurBilder;
        if (el.figur.dataset.f === f) return;
        el.figur.dataset.f = f; el.figur.innerHTML = '';
        const bild = (datei, name, pfad) => { const i = new Image(); i.alt = ''; i.draggable = false; if (!name) i.onerror = () => { i.hidden = true; if (datei === 'patient-' + f) q('.rea-bildfehler').hidden = false; }; i.src = pfad || bilder + datei + '.webp'; if (name) { i.hidden = true; ebenen[name] = i; } el.figur.appendChild(i); return i; };
        bild('patient-' + f, null, eigen && eigen.koerper); if (!eigen || eigen.augenZu) bild('patient-augen-zu-' + f, null, eigen && eigen.augenZu);
        ['pads', 'iv', 'io', 'sga', 'bvm', 'hdm'].forEach(n => bild('ebene-' + n, n));
    }

    // -------------------------------------------------------------- Tempo
    // Jeder Handgriff kostet auf der Einsatzuhr so viel Zeit wie in echt. Haben alle zu tun, läuft die Uhr von selbst vor,
    // bis der Nächste fertig ist. Am Bildschirm sind das 1 bis 3 Sekunden, auch wenn ein Zugang 90 Sekunden dauert.
    function vorlauf(ziel) {
        const rest = ziel - z.t;
        if (!ui.lauf || Math.abs(ui.lauf.ziel - ziel) > 0.3) ui.lauf = { ziel, f: Math.max(ZUEGIG, rest / (1.1 + Math.min(1.6, rest / 60))) };
        return ui.lauf.f;
    }
    function tempo() {
        if (ui.fertig || z.phase === 'rosc' || z.ende || o.angehalten) return 0;
        const lesen = r.hilfe ? 0 : 1;                                // mit Hilfe steht die Uhr, solange etwas zum Lesen offen ist
        if (ui.blatt === 'raus' || ui.blatt === 'halb') return lesen;
        if (z.stopp) return z.stopp.analyseBis != null ? 2 : 1;
        if (o.vorfuehrung && ui.zeigen) return 0;                     // die Vorführung zeigt gerade, was als Nächstes kommt
        if (z.schockWartet) return z.defi.geladen ? 1 : 2.5;
        if (z.phase === 'erkennen') { const h = r.naechsterHalt(); return h != null ? vorlauf(h) : r.aktionen.length || o.einsatz ? 1 : 0; }       // die Uhr startet mit dem ersten Tipp
        if (ui.spul) {
            const ziel = r.vorspulZiel();
            if (ziel != null && z.t < ui.spul.bis - 0.05) return ui.spul.f;
            ui.spul = null; const rz = r.rundeZeit();
            if (!r.hilfe && rz != null && Math.abs(rz - 60) < 0.6) melde('Halbzeit. Noch 1 Minute bis zur Kontrolle.');
        }
        if (ui.antwort) return ui.antwort.fest ? lesen : 1;
        if (z.offenerRhythmus) return 1;
        if (ui.blatt === 'uebergabe' || ui.blatt === 'protokoll') return lesen;
        if (!z.gespraech && !z.personen.some(p => p.aufgabe)) return ui.blatt ? lesen : 1;
        const rz = r.rundeZeit(), h = r.naechsterHalt();
        if (z.anweisung) return 1;
        if (rz != null && rz > K.LADEN_AB - 1) return 2;              // kurz vor der Kontrolle
        if (h == null) return 2;
        if (ui.blatt) return z.gespraech || h - z.t <= 20 ? vorlauf(h) : ZUEGIG;         // im Blatt bleibt Zeit, nebenbei zu fragen
        if (r.rs && z.nef.da != null) return TEAM;
        // Gibt es für freie Hände noch etwas zu tun, läuft die Uhr nur wenig schneller
        if (r.hilfe ? ui.rat && !['warten', 'vorspulen'].includes(ui.rat.aktion) : r.freie().length) return ZUEGIG;
        return vorlauf(h);
    }

    // -------------------------------------------------------------- Bild für Bild
    function bild(ts) {
        if (!lebt) return;
        global.requestAnimationFrame(bild);                           // zuerst: Ein Fehler in einem Bild hält die Übung nicht an
        const roh = zuletzt == null ? 0 : Math.min(0.1, (ts - zuletzt) / 1000), dt = o.angehalten ? 0 : roh; zuletzt = ts; echt += dt;
        const f = tempo();
        if (f) {
            const ziel = ui.spul ? ui.spul.bis : ui.lauf && f === ui.lauf.f ? ui.lauf.ziel : null;
            r.tick(ziel != null ? Math.min(dt * f, Math.max(0.05, ziel - z.t)) : dt * f);
            if (ziel == null || z.t >= ziel - 0.04) { if (ui.lauf) { ui.lauf = null; gezeichnet = -1000; } }      // da ist jemand fertig: sofort neu zeichnen
        }
        if (o.vorfuehrung && !o.angehalten) vorfuehren(dt);
        if (!ui.fertig) { monitorBild(dt); haende(dt); }
        if (ts - gezeichnet > 100) { gezeichnet = ts; zeichne(); }
    }

    // Hände, Zählung und Taktgeber: 30 Mal drücken, 2 Mal beatmen – oder ohne Pause
    function haende(dt) {
        const drueckt = !!z.drueckt, dreissig = z.beatmung === 'bvm';
        let hub = 0;
        if (drueckt) {
            ui.takt += dt;
            const zyklus = dreissig ? 30 * 60 / BPM + 2.6 : 1e9, t = ui.takt % zyklus, schlaege = t * BPM / 60, atmet = dreissig && schlaege >= 30;
            if (!atmet) { hub = Math.pow(Math.sin(Math.PI * (schlaege % 1)), 1.4); const n = Math.floor(ui.takt / zyklus) * 1000 + Math.floor(schlaege); if (n !== ui.schlag) { ui.schlag = n; ton.takt(); } }
            else if (!ui.atmet) ton.atem();
            ui.zahl = dreissig ? (atmet ? 'beatmen' : Math.floor(schlaege) + 1 + ' von 30') : 'ohne Pause'; ui.atmet = atmet;
            wurzel.classList.toggle('ist-atmet', atmet);
        } else { ui.takt = 0; ui.schlag = 0; ui.atmet = false; wurzel.classList.remove('ist-atmet'); }
        if (ebenen.hdm) ebenen.hdm.style.transform = sanft ? '' : 'scale(' + (1 - 0.07 * hub).toFixed(3) + ')';
        if (!sanft) el.figur.style.setProperty('--druck', (1 - 0.006 * hub).toFixed(4));
    }

    // -------------------------------------------------------------- Monitor
    let puffer = null;
    function monitorBild(dt) {
        const c = el.leinwand, b = c.clientWidth, h = c.clientHeight; if (!b || !h) return;
        const dpr = Math.min(2, global.devicePixelRatio || 1), breite = Math.round(b * dpr), hoehe = Math.round(h * dpr);
        if (c.width !== breite) puffer = null;                        // nur bei neuer Breite von vorn, sonst springt die Kurve bei jeder Textzeile
        if (c.width !== breite || c.height !== hoehe) { c.width = breite; c.height = hoehe; }
        const pause = !z.drueckt && z.phase !== 'erkennen';
        if (!puffer || puffer.pause !== pause) puffer = { pause, x: 0, ekg: new Array(b + 1).fill(null), co2: puffer && puffer.co2 && puffer.co2.length === b + 1 ? puffer.co2 : new Array(b + 1).fill(null) };
        const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, b, h);
        if (r.aed) return;
        const rh = z.kreislauf ? 'ROSC' : z.rhythmus, id = rh + (z.kreislauf ? 1 : 0);
        if (!strom) { strom = global.EKGSignal.strom(Object.assign({ seed: 21 + z.kontrollen }, kurve(rh, r.fall))); strom.id = id; }
        else if (strom.id !== id) { strom.setze(kurve(rh, r.fall), echt); strom.id = id; }
        const jeSekunde = Math.max(62, Math.min(120, b / 6)), ziel = puffer.x + dt * jeSekunde, wert = r.etco2(), co2An = wert != null, co2 = wert || 0;
        const zeitVor = echt - dt;
        for (let x = Math.ceil(puffer.x); x <= ziel; x++) {
            const t = zeitVor + (x - puffer.x) / jeSekunde, eigen = strom.wert(t);
            let v = eigen;
            if (z.drueckt) { const s = (ui.takt + (t - echt)) * BPM / 60; v = eigen * 0.3 + (ui.atmet ? 0.02 * Math.sin(t * 9) : 0.62 * Math.sin(2 * Math.PI * s) + 0.2 * Math.sin(4 * Math.PI * s + 0.8)); }
            const i = x % (b + 1); puffer.ekg[i] = v;
            const a = (t % (z.beatmung === 'sga' ? 6 : 3.2)) / (z.beatmung === 'sga' ? 6 : 3.2), atmet = z.beatmung === 'sga' || ui.atmet;
            puffer.co2[i] = co2An ? (atmet && a > 0.35 && a < 0.8 ? co2 * (0.86 + 0.14 * (a - 0.35) / 0.45) : 0) : null;
        }
        puffer.x = ziel; if (puffer.x > 1e6) puffer.x %= (b + 1);
        const kopf = Math.floor(ziel) % (b + 1), hEkg = co2An && !pause ? h * 0.62 : pause && co2An ? h * 0.78 : h, mitte = hEkg * 0.58, skala = pause ? Math.min(hEkg * 0.4, 130) : Math.min(hEkg * 0.36, 78);
        g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.055)'; g.beginPath();
        for (let x = 0; x < b; x += 24) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); } for (let y = 0; y < h; y += 24) { g.moveTo(0, y + 0.5); g.lineTo(b, y + 0.5); } g.stroke();
        if (z.pads == null) { g.setLineDash([5, 7]); g.strokeStyle = 'rgba(46,204,113,.45)'; g.beginPath(); g.moveTo(0, mitte); g.lineTo(b, mitte); g.stroke(); g.setLineDash([]); return; }
        const linie = (daten, farbe, dicke, y, bis) => {
            g.strokeStyle = farbe; g.lineWidth = dicke; g.lineJoin = 'round'; g.beginPath(); let an = false;
            for (let x = 0; x <= bis; x++) { const l = (x - kopf + b + 1) % (b + 1); if (daten[x] == null || (l > 0 && l < 16)) { an = false; continue; } const py = y(daten[x]); if (an) g.lineTo(x, py); else { g.moveTo(x, py); an = true; } }
            g.stroke();
        };
        linie(puffer.ekg, '#2ecc71', pause ? 2.6 : 2, v => mitte - Math.max(-1.35, Math.min(1.5, v)) * skala, b);
        if (co2An) linie(puffer.co2, '#f1c40f', 2, v => h - 8 - v / 50 * (h - hEkg - 14), b - 118);      // rechts steht die Zahl
    }

    // -------------------------------------------------------------- Zeichnen: nur, was sich geändert hat
    function setze(n, html) {
        if (n._h === html) return;
        if (gedrueckt && n.contains(gedrueckt)) return;
        const a = document.activeElement, k = a && n.contains(a) ? a.dataset.k : null;
        n.innerHTML = html; n._h = html;
        if (k != null) { const neu = Array.from(n.querySelectorAll('[data-k]')).find(x => x.dataset.k === k) || wurzel; neu.focus({ preventScroll: true }); }
    }
    const kn = (a, x, klasse, inhalt, mehr) => '<button type="button" class="' + klasse + '" data-a="' + a + '"' + (x != null ? ' data-x="' + esc(x) + '"' : '') + ' data-k="' + a + ':' + (x == null ? '' : esc(x)) + '"' + (mehr || '') + '>' + inhalt + '</button>';
    const pName = id => { const p = r.person(id); return p ? p.name : ''; };
    const verb = id => id === 'ich' ? 'Du drückst' : pName(id) + ' drückt';
    const ErSie = () => r.fall.w ? 'Sie' : 'Er';
    // „du klebst Pads“ oder „klebt Pads“ für das Schild und die Kachel
    const tunWort = (a, p) => { const s = a.typ === 'behandeln' ? r.saetze(a.typ, a.extra) : null; return (s && s.du ? s : D.AUFGABEN[a.typ])[p.id === 'ich' ? 'du' : 'er']; };

    function zeichne() {
        if (ui.fertig) return;
        if (z.phase === 'rosc' || z.ende) { if (ui.roscSeit == null) { ui.roscSeit = echt; ui.blatt = null; if (z.phase === 'rosc') ton.gut(); } if (echt - ui.roscSeit > (z.phase === 'rosc' ? 2.2 : 0.3)) return abschluss(); }
        const pause = !z.drueckt && z.phase === 'druecken' && !z.ende, lage = z.phase === 'erkennen' ? 'erkennen' : z.phase === 'rosc' ? 'rosc' : pause ? 'pause' : 'druecken';
        const p = z.pausen[z.pausen.length - 1], sek = pause && p ? r.pausenLaenge(p) : 0, misst = !!z.stopp && z.stopp.analyseBis != null, pulsda = !!z.stopp && z.stopp.puls === 'ja';
        const f = tempo(), kl = (n, an) => wurzel.classList.toggle(n, !!an), ruf = z.nef.gerufen == null && !r.laeuft('notruf') && z.phase === 'druecken';
        wurzel.dataset.lage = lage; kl('ist-puls', pulsda); kl('ist-lang', pause && sek >= 10 && !misst && !pulsda); kl('ist-aed', r.aed); kl('mit-hilfe', r.hilfe); kl('ist-schnell', f > 2.5); kl('ist-vorlauf', f > 8.5); kl('ist-gesperrt', echt < ui.sperre); kl('hat-ruf', ruf); kl('ist-vorfuehrung', o.vorfuehrung);
        if (pause && !misst && !pulsda && Math.floor(sek) !== ui.sekunde) { ui.sekunde = Math.floor(sek); if (sek >= 1) ton.sekunde(sek >= 8); } if (!pause) ui.sekunde = -1;
        ereignisse();
        if (z.uebergabe && z.uebergabe.offen && !ui.blatt && !z.stopp && !z.schockWartet && !z.offenerRhythmus && !ui.antwort) oeffneBlatt('uebergabe');
        if (ui.blatt && (lage === 'rosc' || (ui.blatt !== 'raus' && (z.stopp || z.schockWartet)))) ui.blatt = null;      // „Beenden?“ bleibt auch in der Pause offen
        const rat = ui.rat = r.hilfe ? r.rat() : null;

        // Kopf: der Zustand in einem Blick
        const titel = lage === 'pause' ? (misst ? 'AED misst' : pulsda ? (r.aed ? 'Atmet wieder' : 'Puls ist da') : 'PAUSE') : lage === 'rosc' ? 'Kreislauf ist da' : z.drueckt ? verb(z.drueckt) : 'Erkennen';
        setze(el.kopf, kn('raus', null, 'rea-rund', ic('zu'), ' aria-label="' + (o.einsatz ? 'Reanimation' : 'Übung') + ' beenden"') +
            '<div class="rea-lage"><strong>' + titel + '</strong><span data-l="lage"></span></div>' +
            (ruf ? kn('tu', 'notruf', 'rea-ruf' + (rat && rat.aktion === 'notruf' ? ' ist-dran' : ''), r.rs && !r.fall.selbstRtw ? 'Hilfe<br>rufen' : 'Notarzt<br>rufen', ' aria-label="' + (r.rs && !r.fall.selbstRtw ? 'RTW und Notarzt' : 'Notarzt') + ' nachfordern"') : '') +
            (o.vorfuehrung ? kn('selbst', null, 'rea-selbst', 'Selbst machen', ' aria-label="Vorführung beenden und ab hier selbst weitermachen"') : '') +
            '<div class="rea-uhr"><b data-l="uhr"></b><span data-l="raffer"></span></div>' + kn('ton', null, 'rea-rund', ic(stumm ? 'stumm' : 'ton'), ' aria-label="Ton ' + (stumm ? 'einschalten' : 'ausschalten') + '"'));
        live(el.kopf, 'lage', lage === 'pause' ? (misst ? 'Hände weg' : pulsda ? '' : Math.floor(sek) + (o.vorfuehrung ? ' Sekunden' : ' s, niemand drückt')) : z.drueckt ? ui.zahl || '' : lage === 'erkennen' ? (z.atemcheck && !z.atemurteil ? 'Atmung: ' + Math.floor(z.t - z.atemcheck.seit) + ' s' : r.fall.ort || '') : '');
        live(el.kopf, 'uhr', uhr(z.t)); live(el.kopf, 'raffer', f > 2.5 ? 'Zeitraffer' : !f && lage === 'druecken' ? 'Uhr steht' : o.einsatz ? 'Reanimation' : 'Einsatzzeit');

        werte(); buehne(lage); wort(rat, lage); feld(rat); takt(rat, lage); blatt(rat); protokoll();
        wurzel.querySelectorAll('[data-lauf]').forEach(n => { const a = n.dataset.lauf === 'defi' ? (z.defi.laedtBis != null ? 1 - (z.defi.laedtBis - z.t) / 5 : 1) : n.dataset.lauf === 'gespraech' ? (z.gespraech ? 1 - z.gespraech.rest / K.FRAGEZEIT : 1) : (() => { const x = r.person(n.dataset.lauf); return x && x.aufgabe ? 1 - x.aufgabe.rest / x.aufgabe.dauer : 0; })(); n.style.setProperty('--p', Math.max(0, Math.min(1, a)).toFixed(3)); });
        const adr = r.letzteAdr(); if (adr) wurzel.querySelectorAll('[data-adr]').forEach(n => { const t = uhr(z.t - adr.t); if (n.textContent !== t) n.textContent = t; });
        wurzel.querySelectorAll('[data-seit]').forEach(n => { const t = uhr(Math.max(0, z.t - z.druecktSeit)); if (n.textContent !== t) n.textContent = t; });
        if (document.activeElement === document.body && document.hasFocus()) wurzel.focus({ preventScroll: true });      // sonst gehen die Tasten ins Leere
    }
    function ruf_(name) { if (typeof o[name] !== 'function') return; try { o[name].apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { if (global.console) console.error('Reanimation, ' + name + ':', e); } }
    function live(n, id, text) { const x = n.querySelector('[data-l="' + id + '"]'); if (x && x.textContent !== text) x.textContent = text; }

    // Neue Ereignisse: Ton und Vorlesetext (mehrere auf einmal in einem Satz, sonst hört man nur den letzten)
    function ereignisse() {
        const neu = [];
        for (; ui.ereignis < z.ereignisse.length; ui.ereignis++) {
            const e = z.ereignisse[ui.ereignis];
            if (/Schock ist abgegeben/.test(e.text)) ton.schock();
            else if (/ich lade|lade, weiter/i.test(e.text)) ton.laden();
            else if (/ist geladen/.test(e.text)) ton.geladen();
            else if (/NEF ist da|CO₂ steigt|Puls ist da/.test(e.text)) ton.gut();
            neu.push(e.text);
        }
        if (neu.length) sage(neu.join(' '));
    }
    function sage(text) { el.ansage.textContent = ''; el.ansage.textContent = text; }

    function werte() {
        let h = '';
        if (r.aed) {
            const s = z.stopp, t = z.pads == null ? ['Pads fehlen', 'Der AED kann noch nicht messen.'] : z.phase === 'rosc' ? ['AED bleibt an', 'Die Pads bleiben kleben.'] : s && s.analyseBis != null ? ['Analyse läuft', 'Patienten nicht berühren.'] : s && s.analyse === 'schock' && !s.schock ? ['Schock empfohlen', 'Alle weg vom Patienten.'] : s && s.schock ? ['Schock abgegeben', 'Sofort weiterdrücken.'] : s && s.analyse === 'kein' ? ['Kein Schock empfohlen', 'Sofort weiterdrücken.'] : s ? ['AED wartet', 'Atmung prüfen.'] : ['AED bereit', z.kontrollen ? 'Nach 2 Minuten wieder messen lassen.' : 'Lass ihn jetzt messen.'];
            h = '<div class="rea-aed' + (s && s.analyse === 'schock' && !s.schock ? ' ist-schock' : '') + '">' + ic(s && s.analyse === 'schock' ? 'blitz' : 'defi') + '<div><b>' + t[0] + '</b><span>' + t[1] + '</span></div></div>';
        } else {
            const c = r.etco2();
            h = (z.pads == null ? '<span class="rea-leer">Noch kein EKG. Die Pads fehlen.</span>' : '<span class="rea-name">EKG' + (z.drueckt ? '<i>beim Drücken nicht lesbar</i>' : '') + '</span>') +
                (c != null ? '<span class="rea-co2"><i>CO₂</i><b>' + c + '</b><i>mmHg</i></span>' : '');
        }
        setze(el.werte, h);
    }

    function buehne(lage) {
        const zeig = (n, an) => { if (ebenen[n] && ebenen[n].hidden === !!an) ebenen[n].hidden = !an; };
        zeig('pads', z.pads != null); zeig('iv', z.zugang === 'iv'); zeig('io', z.zugang === 'io'); zeig('sga', z.beatmung === 'sga'); zeig('bvm', z.beatmung === 'bvm' && lage !== 'pause'); zeig('hdm', !!z.drueckt);
        el.buehne.dataset.ort = r.fall.boden || ({ Park: 'gras', Bushaltestelle: 'stein', Supermarkt: 'fliese' }[r.fall.ort] || 'holz');
        // Schnappatmung: ein kurzer Ruck, solange die Atmung geprüft wird
        const ta = z.atemcheck && !z.atemurteil ? z.t - z.atemcheck.seit : -1; wurzel.classList.toggle('ist-schnapp', !!r.fall.atmung && ta > 2 && ta < 3.1);
        wurzel.classList.toggle('ist-bewegt', r.zeichen().bewegung && lage !== 'erkennen');
        // Der Rahmen ist die 2-Minuten-Uhr
        const rz = r.rundeZeit(), laeuft = lage === 'druecken' && rz != null, anteil = laeuft ? Math.min(1, rz / K.RUNDE) : 0;
        el.ringLauf.style.strokeDashoffset = (1 - anteil).toFixed(4); el.ring.classList.toggle('ist-voll', anteil >= K.STOPP_AB / K.RUNDE); el.ring.style.display = laeuft ? '' : 'none';
        setze(el.frist, lage !== 'druecken' || z.pads == null ? '' : rz == null ? (z.kontrollen ? '' : r.aed ? '<b>AED hat noch nicht gemessen</b>' : '<b>Rhythmus noch nicht geprüft</b>') : rz >= K.STOPP_AB ? '<b>Zeit für die Kontrolle</b>' : '<span>Nächste Kontrolle in</span> <b data-l="frist"></b>');
        if (rz != null) live(el.frist, 'frist', uhr(Math.max(0, K.RUNDE - rz)));
        setze(el.szene, lage !== 'erkennen' ? '' : ta >= 0 ? '<h2>Atmet ' + ErSie().toLowerCase() + ' normal?</h2><p>' + esc(r.fall.atmung && ta > 2 ? r.fall.atmung : ta > 2 ? 'Der Brustkorb bewegt sich nicht.' : 'Schau auf den Brustkorb.') + '</p>' : '<h2>' + esc(r.fall.wer || r.fall.titel || '') + '</h2><p>' + esc(r.fall.lage || '') + '</p>');
        // Schilder: Wer macht gerade was?
        const schild = x => {
            const a = x.aufgabe, dr = z.drueckt === x.id, ich = x.id === 'ich';
            const was = dr ? (ich ? 'du drückst' : 'drückt') : a ? (z.stopp && D.AUFGABEN[a.typ].patient ? (ich ? 'wartest kurz' : 'wartet kurz') : a.typ === 'sga' ? 'Atemweg' : tunWort(a, x)) : ich && z.atemcheck && !z.atemurteil ? 'du prüfst' : z.stopp || lage === 'erkennen' ? 'bereit' : 'frei';
            return '<div class="rea-schild' + (dr ? ' ist-drueckt' : a ? ' ist-tut' : '') + '"' + (a ? ' data-lauf="' + x.id + '"' : '') + '><i>' + esc(x.name.charAt(0)) + '</i><span><b>' + esc(x.name) + '</b><em>' + (ich ? was.replace(/^du /, '') : was) + (dr ? ' <u data-seit></u>' : '') + '</em></span></div>';
        };
        setze(el.team, z.personen.map(schild).join('')); el.team.dataset.n = z.personen.length;
    }

    // Sprechzeile: der nächste Schritt (nur mit Hilfe) und die letzte Ansage. Ein Tipp öffnet den ganzen Verlauf.
    const verlaufGeht = () => z.phase === 'druecken' && !z.stopp && !z.schockWartet;
    // Nur in der Vorführung: Zwischenzeilen blitzen nicht auf, und jede Ansage steht lange genug zum Lesen
    function vorZeile(rat, zeile) {
        const v = ui.vz;
        if (!v || v.text === zeile || rat && rat.aktion !== 'warten') { if (!v || v.text !== zeile) ui.vz = { text: zeile, seit: echt }; else v.ab = null; return zeile; }
        if (v.neu !== zeile || v.ab == null) { v.neu = zeile; v.ab = echt; }
        if (echt - v.ab < 0.8 || echt - v.seit < 0.6 + v.text.length / 18) return v.text;
        ui.vz = { text: zeile, seit: echt }; return zeile;
    }
    function vorAnsage(lage) {
        const l = z.ereignisse, i = l.length - 1, v = ui.va;
        if (!v || lage !== 'druecken' || v.i > i || i - v.i > 3) { if (!v || v.i !== i) ui.va = { i, seit: echt }; return l[i]; }
        if (v.i < i && echt - v.seit > Math.min(2.6, 0.5 + l[v.i].text.length / 20)) { v.i++; v.seit = echt; }
        return l[v.i];
    }
    function wort(rat, lage) {
        const m = ui.meldung && ui.meldung.bis > echt ? ui.meldung.text : null, e = o.vorfuehrung && z.ereignisse.length ? vorAnsage(lage) : z.ereignisse[z.ereignisse.length - 1];
        const halt = !m && !!(e && e.einwand), warn = !m && !halt && !!e && e.art === 'warn' && e.t > z.t - 6;
        const text = m || (e ? e.text : pName('kollege') + ' (Rettungssanitäter) packt mit an. ' + (o.einsatz ? 'Du führst das Team.' : 'Die Uhr startet mit deinem ersten Tipp.'));
        if (halt && ui.halt !== e.nr) { ui.halt = e.nr; ton.halt(); }
        const neue = lage === 'rosc' ? '' : rat ? rat.text : o.vorfuehrung ? 'Alle arbeiten. Gleich geht es weiter.' : '', zeile = o.vorfuehrung && lage === 'druecken' ? vorZeile(rat, neue) : neue;
        setze(el.wort, (r.hilfe ? '<p class="rea-rat' + (zeile ? '' : ' ist-leer') + '">' + '<span>' + (zeile ? '<b>' + (o.vorfuehrung ? 'Vorführung' : 'Jetzt dran') + '</b> ' + esc(zeile) : '') + '</span>' + (o.vorfuehrung && lage !== 'rosc' ? kn('halten', null, 'rea-halten', o.angehalten ? 'Weiter' : 'Anhalten') : '') + '</p>' : '') +
            '<button type="button" class="rea-satz' + (halt ? ' ist-halt' : warn ? ' ist-warn' : '') + '" data-a="protokoll" data-k="protokoll:"' + (verlaufGeht() ? '' : ' tabindex="-1"') + '><span>' + esc(text) + '</span>' + (verlaufGeht() ? '<i>Verlauf</i>' : '') + '</button>');
    }

    // -------------------------------------------------------------- Kacheln
    // So lange dauert es auf der Einsatzuhr
    const zeit = (typ, x) => { const d = r.dauer(typ, x); return d < 60 ? d + '\u00A0s' : uhr(d) + '\u00A0min'; };
    const nenn = p => p.id === 'na' ? 'die Notärztin' : p.name;
    const wer = (typ, x) => { const w = r.wer(typ, x); return !w.p ? '' : (w.warten ? 'vormerken' : w.abloesen ? (w.durch.id === 'ich' ? 'du drückst so lange' : nenn(w.durch) + ' löst dich ab') : w.p.id === 'ich' ? 'machst du' : 'macht ' + nenn(w.p)) + ', ' + zeit(typ, x); };
    const macht = typen => z.personen.find(p => p.aufgabe && typen.includes(p.aufgabe.typ));
    const wartet = typen => z.warteschlange.some(a => typen.includes(a.typ));
    const mitZeit = t => esc(t).replace('{adr}', '<u data-adr></u>');
    const FRAGE = { davor: 'Was war davor?', krank: 'Krankheiten?', mittel: 'Medikamente?' };
    const VORGEMERKT = 'kommt gleich dran', kurzName = typ => D.AUFGABEN[typ].kurz || D.AUFGABEN[typ].name;

    function kacheln(rat) {
        const ra = rat ? rat.aktion : '', K4 = [];
        // Defi
        {
            const pv = macht(['vektor']), wv = wartet(['vektor']), pp = macht(['pads']), wp = wartet(['pads']);
            if (z.pads == null) K4.push({ id: 'defi', titel: r.aed ? 'AED' : 'Defi', text: 'Pads kleben', status: pp ? tunWort(pp.aufgabe, pp) : wp ? VORGEMERKT : wer('pads'), lauf: pp, a: pp || wp ? null : 'pads', art: pp || wp ? 'laeuft' : ra === 'pads' ? 'dran' : 'offen' });
            else if (r.aed) K4.push({ id: 'defi', titel: 'AED', text: 'AED ist bereit', status: 'er lädt von selbst', art: 'fertig' });
            else if (z.defi.geladen) K4.push({ id: 'defi', titel: 'Defi', text: 'Defi ist geladen', status: 'schockbereit', art: 'scharf' });
            else if (z.defi.laedtBis != null) K4.push({ id: 'defi', titel: 'Defi', text: 'Defi lädt', status: 'weiterdrücken', art: 'laeuft', lauf: { id: 'defi' } });
            else if (pv || wv) K4.push({ id: 'defi', titel: 'Defi', text: 'Neue Pads', status: pv ? tunWort(pv.aufgabe, pv) : VORGEMERKT, lauf: pv, art: 'laeuft' });
            else if (ra === 'vektor') K4.push({ id: 'defi', titel: 'Defi', text: 'Pads vorne und hinten', status: wer('vektor'), a: 'vektor', art: 'dran', mehr: 'defi' });
            else K4.push({ id: 'defi', titel: 'Defi', text: 'Defi laden', status: z.kontrollen ? 'vor der Kontrolle' : 'die Pads kleben', a: 'laden', art: ra === 'laden' ? 'dran' : z.kontrollen ? 'offen' : 'ruhe', mehr: r.moeglich('vektor').ok ? 'defi' : null });
        }
        // Atemweg
        {
            const typen = ['mund', 'absaugen', 'bvm', 'sga', 'tubus', 'kapno'], p = macht(typen), w = wartet(typen), n = typen.includes(ra) ? ra : !z.beatmung ? (z.mundT != null && r.mundVoll() ? 'absaugen' : 'bvm') : r.rs ? null : z.beatmung !== 'sga' && !regel.atemwegBeiBedarf ? 'sga' : z.kapno == null ? 'kapno' : null;
            const arzt = !r.rs && r.moeglich('tubus').ok;             // die Notärztin könnte intubieren: steht nur im Blatt
            if (p || w) { const a = p ? p.aufgabe : z.warteschlange.find(x => typen.includes(x.typ)); K4.push({ id: 'atem', titel: 'Atemweg', text: kurzName(a.typ), status: p ? tunWort(a, p) : VORGEMERKT, lauf: p, art: 'laeuft' }); }
            else if (z.beutel && !z.beatmung && !typen.includes(ra)) K4.push({ id: 'atem', titel: 'Atemweg', text: 'Brustkorb hebt sich nicht', status: 'keine Luft', blatt: 'atem', art: 'warnt' });
            else if (!n) K4.push({ id: 'atem', titel: 'Atemweg', text: r.rs || z.beatmung !== 'sga' ? 'Beatmung läuft' : z.tubus != null ? 'Tubus liegt' : 'Atemweg gesichert', status: z.beatmung !== 'sga' ? '30 zu 2' : '10 Mal pro Minute', art: 'fertig', mehr: arzt || !r.rs && z.beatmung !== 'sga' ? 'atem' : null });
            else K4.push({ id: 'atem', titel: 'Atemweg', text: kurzName(n), status: wer(n), a: n, art: ra === n ? 'dran' : 'offen', mehr: !z.beatmung || !r.rs && (z.beatmung !== 'sga' && z.kapno == null || arzt) ? 'atem' : null });
        }
        // Zugang und Medikamente
        {
            const typen = ['iv', 'io', 'adrAuf', 'adrGeben', 'amioAuf', 'amioGeben', 'vorbereiten'], p = macht(typen), w = z.warteschlange.find(a => typen.includes(a.typ)), t = z.zugang ? 'Medikamente' : 'Zugang', letzte = !!r.letzteAdr();
            const mittel = { adrAuf: ['Adrenalin 1 mg', 'aufziehen'], adrGeben: ['Adrenalin 1 mg', 'geben'], amioAuf: ['Amiodaron {x} mg', 'aufziehen'], amioGeben: ['Amiodaron {x} mg', 'geben'] };
            const name = (typ, x) => mittel[typ] ? mittel[typ][0].replace('{x}', x) : kurzName(typ), tun = (typ, x) => { const w = r.wer(typ, x); return !mittel[typ] ? wer(typ, x) : !w.p || w.warten ? mittel[typ][1] + ', vormerken' : (w.p.id === 'ich' ? '' : w.p.name + ' ') + tunWort({ typ, extra: x }, w.p) + ', ' + zeit(typ, x); };
            if (p || w) { const a = p ? p.aufgabe : w; K4.push({ id: 'med', titel: t, text: name(a.typ, a.extra), status: p ? (p.id === 'ich' ? '' : p.name + ' ') + tunWort(a, p) : VORGEMERKT, lauf: p, art: 'laeuft', mehr: r.rs ? null : 'med' }); }
            else if (r.rs) {
                const auf = r.moeglich('adrAuf').ok, vor = r.moeglich('vorbereiten').ok;
                K4.push(auf ? { id: 'med', titel: 'Auf Ansage', text: 'Adrenalin 1 mg', status: tun('adrAuf'), a: 'adrAuf', art: ra === 'adrAuf' ? 'dran' : 'offen' } : vor ? { id: 'med', titel: 'Zugang', text: 'Zugang vorbereiten', status: wer('vorbereiten'), a: 'vorbereiten', art: ra === 'vorbereiten' ? 'dran' : 'offen' } : { id: 'med', titel: 'Zugang', text: z.zugang ? (letzte ? 'Adrenalin' : 'Zugang liegt') : 'Zugang vorbereitet', status: z.zugang ? (letzte ? 'letztes vor {adr} min' : 'Notarzt-Team übernimmt') : 'für das Notarzt-Team', art: 'fertig' });
            } else if (r.hilfe && typen.includes(ra)) K4.push({ id: 'med', titel: t, text: name(ra, rat.extra), status: tun(ra, rat.extra), a: ra, x: rat.extra, art: 'dran', mehr: 'med' });
            else {
                const adr = z.auf.adr, amio = z.auf.amio300 + z.auf.amio150, n = adr + amio, vor = letzte ? 'letztes vor {adr} min' : '';
                K4.push(!z.zugang ? { id: 'med', titel: t, text: 'Zugang legen', status: n > 1 ? n + ' Mittel bereit' : adr ? 'Adrenalin liegt bereit' : 'Vene oder Knochen', blatt: 'med', art: 'offen' }
                    : n > 1 ? { id: 'med', titel: t, text: n + ' Mittel bereit', status: letzte ? 'Adrenalin vor {adr} min' : 'noch nichts gegeben', blatt: 'med', art: 'offen' }
                    : amio ? { id: 'med', titel: t, text: 'Amiodaron bereit', status: letzte ? 'Adrenalin vor {adr} min' : 'noch nicht gegeben', blatt: 'med', art: 'offen' }
                    : adr || letzte ? { id: 'med', titel: t, text: adr ? 'Adrenalin bereit' : 'Adrenalin', status: vor || 'noch nicht gegeben', blatt: 'med', art: 'offen' }
                    : { id: 'med', titel: 'Zugang liegt', text: 'Medikamente', status: 'noch nichts gegeben', blatt: 'med', art: 'offen' });
            }
        }
        // Ursache
        {
            const p = macht(['sehen', 'behandeln']), v = z.verdacht, u = v ? r.ursache(v.id) : null, beh = v ? z.behandelt.find(b => b.id === v.id) : null, n = Object.keys(z.befunde).length;
            const dran = ['fragen', 'sehen', 'vermuten', 'behandeln'].includes(ra);
            if (p) { const a = p.aufgabe; K4.push({ id: 'ursache', titel: 'Ursache', text: a.typ === 'sehen' ? K.sehen(a.extra).name : r.ursache(a.extra).kurz || r.ursache(a.extra).knopf, status: tunWort(a, p), lauf: p, art: 'laeuft', mehr: 'ursache' }); }
            else if (z.gespraech) K4.push({ id: 'ursache', titel: 'Ursache', text: FRAGE[z.gespraech.x], status: 'Antwort kommt', lauf: { id: 'gespraech' }, art: 'laeuft', mehr: 'ursache' });
            else if (u && !beh && !(r.hilfe && ra === 'vermuten')) { const m = r.moeglich('behandeln', u.id), nie = r.rs && u.nur; K4.push(nie ? { id: 'ursache', titel: 'Verdacht', text: u.name, status: 'behandelt der Notarzt', blatt: 'ursache', art: 'offen' } : { id: 'ursache', verdacht: true, titel: u.name, text: u.kurz || u.knopf, status: m.ok ? wer('behandeln', u.id) : u.zugang && !z.zugang ? 'erst der Zugang' : m.grund, a: 'behandeln', x: u.id, art: ra === 'behandeln' ? 'dran' : 'offen', mehr: 'ursache' }); }
            else if (beh && (beh.ok || !u.vorOrt)) K4.push({ id: 'ursache', titel: 'Ursache', text: u.name, status: u.vorOrt ? 'behandelt' : 'gemeldet', blatt: 'ursache', art: dran ? 'dran' : 'fertig' });
            else K4.push({ id: 'ursache', titel: 'Ursache', text: beh ? 'Weiter suchen' : 'Ursache suchen', status: beh ? 'keine Besserung' : n ? n + (n === 1 ? ' Hinweis' : ' Hinweise') : '4 H und HITS', blatt: 'ursache', art: dran ? 'dran' : 'offen' });
        }
        return K4.map(k => {
            const kern = ic(k.art === 'fertig' ? 'ok' : k.id) + '<span class="rea-ktext">' + (k.titel === k.text ? '' : '<small>' + (k.verdacht ? '<i>Verdacht: </i>' : '') + esc(k.titel) + '</small>') + '<b>' + trenn(esc(k.text)) + '</b><em>' + mitZeit(k.status || '') + '</em></span>' + (k.blatt ? '<i class="rea-pfeil">' + ic('mehr') + '</i>' : '');
            const klasse = 'rea-kachel ist-' + k.art + (k.mehr ? ' hat-mehr' : k.blatt ? ' hat-pfeil' : ''), da = k.lauf ? ' data-lauf="' + k.lauf.id + '"' : '';
            const haupt = k.a ? kn('tu', k.a + (k.x != null ? '|' + k.x : ''), 'rea-kknopf', kern) : k.blatt ? kn('blatt', k.blatt, 'rea-kknopf', kern) : '<div class="rea-kknopf">' + kern + '</div>';
            return '<div class="' + klasse + '" data-kachel="' + k.id + '"' + da + '>' + haupt + (k.mehr ? kn('blatt', k.mehr, 'rea-kmehr', ic('mehr'), ' aria-label="Alle Möglichkeiten anzeigen"') : '') + '</div>';
        }).join('');
    }

    // -------------------------------------------------------------- Handlungsfeld
    const gross = (a, x, klasse, zeichen, text, unter, bildchen) => kn(a, x, 'rea-gross ' + klasse, ic(zeichen) + '<span><b>' + esc(text) + '</b>' + (unter ? '<em>' + esc(unter) + '</em>' : '') + '</span>' + (bildchen || ''));
    const karte = (zeichen, titel, text, lauf) => '<div class="rea-karte"' + (lauf ? ' data-lauf="' + lauf + '"' : '') + '>' + ic(zeichen) + '<div><b>' + esc(titel) + '</b><span>' + esc(text) + '</span></div></div>';
    // Ein kurzer Satz je Rhythmus, passend zur Lektion
    const MERKE = { VF: 'zittert ungeordnet, keine Zacke gleicht der anderen', PVT: 'breite Zacken, schnell und gleichmäßig', ASY: 'fast eine gerade Linie', PEA: 'geordnete Zacken, aber kein Puls' };

    function feldInhalt(rat) {
        const ra = rat ? rat.aktion : '', s = z.stopp, dran = (a, sonst) => ra === a ? 'ist-dran' : sonst || '';
        if (z.phase === 'erkennen') {
            if (z.atemcheck && !z.atemurteil) return { art: 'atem', voll: true, html:
                gross('atemdruck', 'kollege', 'ist-wahl', 'druck', 'Nein: ' + pName('kollege') + ' drückt', 'Kreislaufstillstand') +
                gross('atemdruck', 'ich', 'ist-wahl', 'druck', 'Nein: Ich drücke', 'Kreislaufstillstand') +
                gross('tu', 'atemurteil|normal', 'ist-wahl', 'auge', 'Ja, normale Atmung', 'nicht drücken') };
            if (z.atemurteil) return { art: 'druck', voll: true, html: gross('tu', 'druecken|kollege', dran('druecken'), 'druck', pName('kollege') + ', drück!', 'Mitte der Brust, 5 bis 6 cm tief, 100 bis 120 Mal pro Minute') + gross('tu', 'druecken|ich', '', 'druck', 'Ich drücke', pName('kollege') + ' hilft mit') };
            const k = (id, zeichen, text, unter, fertig, laeuft) => fertig || laeuft ? '<div class="rea-kachel ' + (laeuft ? 'ist-laeuft" data-lauf="' + laeuft : 'ist-fertig') + '"><div class="rea-kknopf">' + ic(fertig ? 'ok' : zeichen) + '<span class="rea-ktext"><b>' + esc(text) + '</b><em>' + esc(laeuft ? 'läuft' : 'erledigt') + '</em></span></div></div>' : '<div class="rea-kachel ist-' + (ra === id ? 'dran' : 'offen') + '">' + kn('tu', id, 'rea-kknopf', ic(zeichen) + '<span class="rea-ktext"><b>' + esc(text) + '</b><em>' + esc(unter) + '</em></span>') + '</div>';
            const p = macht(['notruf']), m = macht(['mund', 'absaugen']), voll = z.mundT != null && r.mundVoll();
            const mund = voll ? k('absaugen', 'absaugen', 'Mund absaugen', wer('absaugen'), false, m ? m.id : null) : k('mund', 'mund', z.mundFrei != null ? 'Mund ist frei' : 'Mundraum ansehen', wer('mund'), z.mundFrei != null, m ? m.id : null);
            return { art: 'erkennen', html: k('ansprechen', 'rufen', 'Ansprechen', 'laut, dabei rütteln', z.angesprochen != null) + k('notruf', 'funk', r.saetze('notruf').name, wer('notruf'), z.nef.gerufen != null, p ? p.id : null) + mund + k('atmung', 'auge', 'Atmung prüfen', 'höchstens 10 s', false) };
        }
        if (z.phase === 'rosc') return { art: 'rosc', voll: true, html: karte('puls', 'Der Kreislauf ist da', r.aed ? 'Nicht mehr drücken, Atmung überwachen.' : 'Nicht mehr drücken, weiter beatmen.') };
        const weg = z.beatmung === 'bvm' ? 'laut rufen, hinsehen, Beutel und Maske 1 Meter weg' : z.beatmung === 'sga' ? 'laut rufen und hinsehen, der Beutel bleibt dran' : 'laut rufen und hinsehen';
        if (z.schockWartet) return z.defi.geladen
            ? { art: 'laden2', voll: true, html: gross('tu', 'ansagen', dran('ansagen', 'ist-schock') + ' ist-allein', 'rufen', 'Alle weg vom Patienten!', weg) }
            : { art: 'laden1', voll: true, html: karte('blitz', 'Der Defi lädt', 'So lange wird weitergedrückt.' + (regel.energieFest ? ' Energie: ' + regel.energieFest + '.' : z.schocks >= 3 ? ' Energie steigern, wenn das Gerät es kann.' : ' Energie nach Angabe des Herstellers.'), 'defi') };
        if (s) {
            if (s.analyseBis != null) return { art: 'analyse', voll: true, html: karte('warten', 'Hände weg', 'Überleg schon: Wer drückt gleich?') };
            if (s.pulsBis != null) return { art: 'puls', voll: true, html: karte('puls', r.aed ? 'Atmung prüfen' : 'Puls tasten', r.aed ? 'Kopf überstrecken, auf den Brustkorb schauen.' : 'Zwei Finger seitlich am Hals. Höchstens 10 Sekunden.') };
            if (s.puls === 'ja') return { art: 'pulsda', voll: true, html: gross('tu', 'rosc', dran('rosc', 'ist-wahl'), 'puls', r.aed ? 'Nicht mehr drücken, Sauerstoff geben' : 'Nicht mehr drücken, weiter beatmen', r.aed ? 'Die Atmung ist wieder normal' : 'Der Puls ist da') + gross('weiter', 'kollege', 'ist-wahl', 'druck', 'Weiterdrücken', '') };
            if (!s.entscheid) {
                if (r.aed) return { art: 'aedwahl', voll: true, html: gross('entscheide', 'puls', 'ist-wahl', 'auge', 'Atmung prüfen', 'höchstens 10 Sekunden') + gross('entscheide', 'kein', 'ist-wahl', 'druck', 'Weiterdrücken', '') };
                const h = r.hilfe;
                return { art: 'wahl', voll: true, html:
                    gross('entscheide', 'schock', 'ist-wahl', 'blitz', 'Schockbar!', z.defi.geladen ? 'Alle weg vom Patienten' : 'weiterdrücken, Defi laden', h ? '<i class="rea-kurven">' + kurvenbild('VF') + kurvenbild('PVT') + '</i>' : '') +
                    gross('entscheide', 'kein', 'ist-wahl', 'druck', 'Nicht schockbar', 'sofort weiterdrücken', h ? '<i class="rea-kurven">' + kurvenbild('ASY') + '</i>' : '') +
                    gross('entscheide', 'puls', 'ist-wahl', 'puls', 'Geordneter Rhythmus', 'Puls tasten', h ? '<i class="rea-kurven">' + kurvenbild('ROSC', { ekg: { rhythmus: 'sinus', hf: 80 } }) + '</i>' : '') };
            }
            if (s.entscheid === 'schock' && !s.schock) return z.angesagt
                ? { art: 'schock', voll: true, html: gross('tu', 'schock', 'ist-schock ist-allein', 'blitz', 'Schock auslösen', 'Alle sind weg vom Patienten') }
                : { art: 'weg', voll: true, html: gross('tu', 'ansagen', dran('ansagen', 'ist-schock') + ' ist-allein', 'rufen', 'Alle weg vom Patienten!', weg) };
            const letzter = z.letzterDruecker, soll = r.empfohlen(), andere = soll !== letzter ? soll : r.anderePerson();
            const eins = (id, wechsel) => gross('weiter', id, r.hilfe && soll === id ? 'ist-dran' : 'ist-wahl', wechsel ? 'tausch' : 'druck', wechsel ? (id === 'ich' ? 'Wechsel: Ich drücke' : 'Wechsel: ' + pName(id) + ', drück!') : (id === 'ich' ? 'Ich drücke weiter' : pName(id) + ', weiterdrücken!'), id === letzter ? 'drückt seit ' + uhr(Math.max(0, z.letzterStopp - z.druecktSeit)) : r.muede(id) ? 'hat eben gedrückt' : 'ausgeruht');
            return { art: 'weiter' + (s.schock ? 1 : 2), voll: true, html: eins(letzter, false) + eins(andere, true) + (s.schock && !r.aed ? gross('tu', 'puls', 'ist-wahl', 'puls', 'Erst den Puls tasten', '') : '') };
        }
        if (ui.antwort && ui.antwort.fest) {
            // Falsch oder „Weiß ich nicht“: beide Kurven zeigen und in Ruhe lesen lassen
            const a = ui.antwort, zeig = (x, kopf) => '<div class="rea-vergleich">' + kurvenbild(x, r.fall, 2.4) + '<span><b>' + kopf + KURZ[x] + '</b><em>' + MERKE[x] + '</em></span></div>';
            return { art: 'erklaert', voll: true, html: '<div class="rea-erklaert">' + zeig(a.soll, 'Es war: ') + (a.gewaehlt !== 'unklar' ? zeig(a.gewaehlt, 'Du hast getippt: ') : '') + '</div>' + gross('antwortzu', null, 'ist-dran', 'ok', 'Weiter', 'es wird weitergedrückt') };
        }
        if (z.offenerRhythmus || ui.antwort) {
            const a = ui.antwort, name = x => kn('nennen', x, 'rea-nenn' + (a ? (x === a.soll ? ' ist-richtig' : ' ist-blass') : ''), '<span><b>' + trenn(KURZ[x]) + '</b>' + (x === 'PEA' ? '<em>geordnet, aber kein Puls</em>' : '') + '</span>' + (a && x === a.soll ? ic('ok') : ''), a ? ' disabled' : '');
            return { art: 'nennen' + (a ? 1 : 0), voll: true, html: '<div class="rea-frage"><p>' + (a ? 'Richtig.' : 'Welcher Rhythmus war das eben?') + '</p>' + (a ? '' : kn('nennen', 'unklar', 'rea-weissnicht', 'Weiß ich nicht')) + '</div>' + ['VF', 'PVT', 'ASY', 'PEA'].map(name).join('') };
        }
        return { art: 'kacheln', html: kacheln(rat) };
    }
    function feld(rat) {
        if (ui.antwort && !ui.antwort.fest && echt > ui.antwort.bis) ui.antwort = null;
        const f = feldInhalt(rat);
        if (f.art !== ui.art) { ui.art = f.art; ui.sperre = Math.max(ui.sperre, echt + SPERRE); }
        wurzel.classList.toggle('ist-voll', !!f.voll); el.feld.dataset.art = f.art;
        setze(el.feld, f.html);
    }

    function takt(rat, lage) {
        if (lage !== 'druecken' || z.schockWartet) return setze(el.takt, lage === 'erkennen' && !wurzel.classList.contains('ist-voll') ? kn('tu', 'druecken', 'rea-sofort', ic('druck') + '<span><b>Sofort drücken</b> <em>ohne zu prüfen</em></span>') : '');
        const rz = r.rundeZeit(), m = r.moeglich('stopp'), jetzt = r.zeichen().bewegung || (rz == null ? m.ok : rz >= K.STOPP_AB), ziel = r.vorspulZiel();
        setze(el.takt, kn('tu', 'stopp', 'rea-stopp' + (!m.ok ? ' ist-aus' : jetzt ? ' ist-jetzt' : '') + (rat && rat.aktion === 'stopp' ? ' ist-dran' : ''), ic('stopp') + '<span><b>Stopp</b><em data-l="stopp"></em></span>') +
            kn('vorspulen', null, 'rea-vor' + (ziel == null ? ' ist-aus' : '') + (rat && rat.aktion === 'vorspulen' ? ' ist-dran' : ''), ic('vor') + '<span>Vorspulen</span>'));
        const was = r.aed ? (r.zeichen().bewegung ? 'Atmung prüfen' : 'AED messen') : 'Rhythmus prüfen';
        live(el.takt, 'stopp', !m.ok ? 'erst die Pads kleben' : jetzt ? was + ', jetzt' : was + ' in ' + uhr(Math.max(0, K.RUNDE - rz)));
    }

    function protokoll() { setze(el.log, '<h3>Verlauf</h3><ol>' + z.ereignisse.slice(-9).reverse().map(e => '<li class="ist-' + (e.art || 'info') + '"><time>' + uhr(e.t) + '</time><span>' + esc(e.text) + '</span></li>').join('') + '</ol><p class="rea-tasten">Tasten: 1 bis 4 Knöpfe, S Stopp, V Vorspulen, Esc zurück</p>'); }

    // -------------------------------------------------------------- Blätter: Ursache, Medikamente, Atemweg, Defi, Übergabe, Verlauf, Beenden
    function oeffneBlatt(n) { ui.blatt = n; ui.sperre = echt + (n === 'uebergabe' ? 1.2 : 0.3); ui.fokusBlatt = true; ui.uFrage = false; el.blatt._h = null; if (n === 'uebergabe') uebergabeStart(); }
    function uebergabeStart() {                                    // Schon gewählte Antworten bleiben, auch wenn eine Kontrolle dazwischenkam
        const alt = ui.uebergabe ? ui.uebergabe.saetze : []; let h = 7; const misch = t => { for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973; return h % 2; };
        ui.uebergabe = { fertig: null, saetze: r.uebergabeSaetze().map(x => {
            const v = alt.find(y => y.id === x.id), wahl = (v ? v.vorn : misch(x.richtig)) ? [x.richtig, x.falsch] : [x.falsch, x.richtig];
            return { id: x.id, titel: x.titel, richtig: x.richtig, wahl, vorn: wahl[0] === x.richtig, gewaehlt: v && v.gewaehlt != null && v.wahl[v.gewaehlt] === wahl[v.gewaehlt] ? v.gewaehlt : null };
        }) };
        ui.uOffen = -1;
    }
    const uRichtig = u => u.saetze.filter(s => s.gewaehlt != null && s.wahl[s.gewaehlt] === s.richtig).length;

    function blatt(rat) {
        const n = ui.blatt; el.blatt.hidden = !n; el.blatt.dataset.blatt = n || ''; wurzel.classList.toggle('mit-blatt', !!n); if (!n) { ui.blattGezeichnet = null; return; }
        const ra = rat ? rat.aktion : '', rz = r.rundeZeit(), frist = ['ursache', 'med', 'atem', 'defi'].includes(n) && rz != null && z.drueckt ? '<p class="rea-bfrist">Kontrolle in <b data-l="bfrist"></b></p>' : '';
        const kopf = (t, u, mehr) => { el.blatt.setAttribute('aria-label', t); return '<div class="rea-bkopf"><h2 tabindex="-1" data-k="titel">' + t + '</h2>' + (u ? '<p>' + u + '</p>' : '') + frist + (mehr || '') + (n === 'uebergabe' ? '' : kn('zu', null, 'rea-rund', ic('zu'), ' aria-label="Schließen"')) + '</div>'; };
        const zeile = (a, x, text, m, fertig) => kn('tu', a + (x != null ? '|' + x : ''), 'rea-bknopf' + (fertig ? ' ist-fertig' : !m.ok ? ' ist-aus' : ra === a && (x == null || String(rat.extra) === String(x)) ? ' ist-dran' : ''), '<b>' + esc(text) + '</b><em>' + esc(fertig ? fertig : m.ok ? wer(a, x) : m.grund) + '</em>');
        // Was der nächste Schritt ist, steht auch im Blatt. Liegt er außerhalb, führt ein Knopf zurück.
        const hier = { ursache: ['fragen', 'sehen', 'vermuten'], med: ['iv', 'io', 'adrAuf', 'adrGeben', 'amioAuf', 'amioGeben'], atem: ['mund', 'absaugen', 'bvm', 'kapno', 'sga', 'tubus'], defi: ['laden', 'vektor'] }[n] || [];
        const jetzt = !rat || ['warten', 'vorspulen'].includes(ra) || !frist && ra === 'stopp' && n !== 'ursache' ? '' : '<div class="rea-bdran"><span><b>Jetzt dran</b> ' + esc(rat.text) + '</span>' + (hier.includes(ra) ? '' : kn('zu', null, 'rea-bzu', 'Schließen')) + '</div>';
        let h = '';
        if (n === 'ursache') {
            const da = Object.keys(z.befunde).sort((a, b) => z.befunde[b].t - z.befunde[a].t), alle = ui.alleHinweise || da.length <= 3 || ra === 'vermuten';
            const nam = id => (D.FRAGEN.find(f => f.id === id) ? { davor: 'Davor', krank: 'Krankheiten', mittel: 'Medikamente' }[id] : K.sehen(id).name);
            const hin = (a, x, text) => { const fertig = !!z.befunde[x], l = r.laeuft(a, x), p = a === 'fragen' ? (l ? { id: 'gespraech' } : null) : z.personen.find(q2 => q2.aufgabe && q2.aufgabe.typ === 'sehen' && q2.aufgabe.extra === x); return kn('tu', a + '|' + x, 'rea-hin' + (fertig ? ' ist-fertig' : l ? ' ist-laeuft' : ra === a && rat.extra === x ? ' ist-dran' : ''), esc(text) + (fertig ? ic('ok') : ''), (p ? ' data-lauf="' + p.id + '"' : '')); };
            const gruppe = g => '<div class="rea-ug"><i>' + g + '</i>' + D.URSACHEN.filter(y => y.gruppe === g).map(u => kn('vermute', u.id, 'rea-ursache' + (z.verdacht && z.verdacht.id === u.id ? ' ist-gewaehlt' : ''), '<b>' + trenn(u.name) + '</b><em>' + trenn(u.fach) + '</em>')).join('') + '</div>';
            h = kopf('Ursache suchen', '') + jetzt + '<div class="rea-binhalt">' +
                '<div class="rea-wissen">' + (da.length ? (alle ? da : da.slice(0, 2)).map(id => '<p><b>' + nam(id) + '</b> ' + esc(z.befunde[id].text) + '</p>').join('') + (alle ? '' : kn('hinweise', null, 'rea-mehrhin', 'Alle ' + da.length + ' Hinweise zeigen')) : '<p class="leer">Noch keine Hinweise. Frag zuerst, was passiert ist.</p>') + '</div>' +
                '<h3>Fragen <small>geht auch beim Drücken</small></h3><div class="rea-hinweise ist-fragen">' + hin('fragen', 'davor', 'Was war davor?') + hin('fragen', 'krank', 'Krankheiten?') + hin('fragen', 'mittel', 'Medikamente?') + '</div>' +
                '<h3>Nachsehen <small>braucht freie Hände</small></h3><div class="rea-hinweise">' + D.SEHEN.map(s => hin('sehen', s.id, s.name)).join('') + '</div>' +
                '<h3 class="rea-denk">Woran denkst du?</h3><div class="rea-ursachen' + (ra === 'vermuten' ? ' ist-dran' : '') + '">' + gruppe('4 H') + gruppe('HITS') + '</div></div>';
        } else if (n === 'med') {
            const a = r.letzteAdr();
            h = kopf('Zugang und Medikamente', '') + jetzt + '<div class="rea-binhalt">' + (z.zugang ? '<p class="rea-bstand">' + ic('ok') + 'Zugang ' + (z.zugang === 'iv' ? 'in der Vene' : 'im Knochen') + ' liegt.</p>' : '<h3>Zugang</h3><div class="rea-paar">' + zeile('iv', null, 'In die Vene', r.moeglich('iv')) + zeile('io', null, 'In den Knochen', r.moeglich('io')) + '</div>') +
                '<h3>Adrenalin 1 mg <small>' + (a ? 'letztes vor <u data-adr></u> Minuten' : 'noch nicht gegeben') + '</small></h3><div class="rea-paar">' + zeile('adrAuf', null, 'Aufziehen', r.moeglich('adrAuf'), z.auf.adr ? 'liegt bereit' : '') + zeile('adrGeben', null, 'Geben', r.moeglich('adrGeben')) + '</div>' +
                [300, 150].map(m => '<h3>Amiodaron ' + m + ' mg <small>' + (r.gegeben('amio').some(g => g.mg === m) ? 'gegeben' : '') + '</small></h3><div class="rea-paar">' + zeile('amioAuf', m, 'Aufziehen', r.moeglich('amioAuf', m), z.auf['amio' + m] ? 'liegt bereit' : '') + zeile('amioGeben', m, 'Geben', r.moeglich('amioGeben', m)) + '</div>').join('') + '</div>';
        } else if (n === 'atem') {
            const voll = r.mundVoll(), gesehen = z.mundT != null;
            h = kopf('Atemweg', '') + jetzt + '<div class="rea-binhalt">' + (z.beutel && !z.beatmung ? '<p class="rea-bstand ist-warn">' + ic('halt') + 'Der Brustkorb hebt sich nicht. Es kommt keine Luft an.</p>' : '') +
                (z.beatmung === 'sga' ? '' : '<h3>Mund <small>' + (!gesehen ? 'noch nicht angesehen' : voll ? esc(r.fall.mund) : 'ist frei') + '</small></h3><div class="rea-paar">' + zeile('mund', null, 'Mundraum ansehen', r.moeglich('mund'), gesehen ? 'erledigt' : '') + zeile('absaugen', null, 'Absaugen', r.moeglich('absaugen'), gesehen && r.fall.mund && !voll ? 'erledigt' : '') + '</div>') +
                '<h3>Beatmen <small>' + (z.beatmung === 'bvm' ? '30 zu 2' : z.beatmung === 'sga' ? '10 Mal pro Minute' : '') + '</small></h3><div class="' + (r.rs ? 'rea-eins' : 'rea-paar') + '">' + zeile('bvm', null, 'Beutel und Maske', r.moeglich('bvm'), z.beatmung ? 'läuft' : '') + (r.rs ? '' : zeile('kapno', null, 'CO₂ messen (Kapnographie)', r.moeglich('kapno'), z.kapno != null ? 'misst' : '')) + '</div>' +
                (r.rs ? '' : '<h3>Atemweg sichern</h3><div class="rea-paar">' + zeile('sga', null, 'Atemwegshilfe (SGA)', r.moeglich('sga'), z.beatmung === 'sga' && z.tubus == null ? 'sitzt' : '') + zeile('tubus', null, 'Intubieren', r.moeglich('tubus'), z.tubus != null ? 'Tubus liegt' : '') + '</div>') + '</div>';
        }
        else if (n === 'defi') h = kopf('Defi', '') + jetzt + '<div class="rea-binhalt"><div class="rea-paar">' + kn('tu', 'laden', 'rea-bknopf' + (!r.moeglich('laden').ok ? ' ist-aus' : ra === 'laden' ? ' ist-dran' : ''), '<b>Defi laden</b><em>' + esc(r.moeglich('laden').ok ? 'kurz vor der Kontrolle' : r.moeglich('laden').grund) + '</em>') + zeile('vektor', null, 'Neue Pads: vorne und hinten', r.moeglich('vektor')) + '</div><p class="rea-bhinweis">Bleibt das Kammerflimmern nach 3 Schocks: Pads vorne und hinten kleben' + (regel.energieFest ? '' : ' und die Energie steigern') + '. Geklebt wird bei der nächsten Kontrolle.</p></div>';
        else if (n === 'uebergabe') {
            const u = ui.uebergabe, offen = u.saetze.findIndex(s => s.gewaehlt == null), fehlt = u.saetze.filter(s => s.gewaehlt == null).map(s => s.titel);
            if (ui.uFrage) h = kopf('Ohne Übergabe weiter?', 'Die Notärztin weiß dann nicht, was ihr schon getan habt.') + '<div class="rea-binhalt">' + gross('uzurueck', null, 'ist-dran', 'zurueck', 'Zurück zur Übergabe', '') + gross('uspaeter', null, 'ist-wahl', 'mehr', 'Ohne Übergabe weiter', 'Das steht am Ende in der Auswertung.') + '</div>';
            else h = kopf('Übergabe an die Notärztin', u.fertig ? 'Richtig: ' + uRichtig(u) + ' von ' + u.saetze.length + '.' : fehlt.length === u.saetze.length ? 'Notärztin: „Was habt ihr?“ Tippe an, was stimmt.' : 'Noch ' + (fehlt.length === 1 ? '1 Punkt fehlt: ' : fehlt.length + ' Punkte fehlen: ') + fehlt.join(', ') + '.', u.fertig ? '' : kn('ufrage', null, 'rea-ueber', 'Überspringen')) +
                '<div class="rea-binhalt">' + u.saetze.map((s, i) => '<div class="rea-usatz' + (i === offen ? ' ist-offen' : '') + '"><i>' + s.titel + '</i>' + s.wahl.map((w, j) => { const gut = w === s.richtig, ich = s.gewaehlt === j; return kn('usatz', i + '|' + j, 'rea-uwahl' + (u.fertig ? (gut ? ' ist-richtig' : ich ? ' ist-falsch' : ' ist-blass') : ich ? ' ist-gewaehlt' : ''), (u.fertig && gut ? ic('ok') : u.fertig && ich ? ic('zu') : '') + '<span>' + esc(w) + (u.fertig && ich && !gut ? ' <em>(stimmt nicht)</em>' : '') + '</span>', u.fertig ? ' disabled' : ''); }).join('') + '</div>').join('') + '</div>' +
                (u.fertig ? '<div class="rea-bfuss">' + kn('zu', null, 'rea-weg ist-dran', 'Weiter') + '</div>' : '');
        } else if (n === 'protokoll') h = kopf('Verlauf', '') + '<div class="rea-binhalt"><ol class="rea-plan">' + z.ereignisse.slice().reverse().map(e => '<li class="ist-' + (e.art || 'info') + '"><time>' + uhr(e.t) + '</time><span>' + esc(e.text) + '</span></li>').join('') + '</ol></div>';
        else if (n === 'raus') {
            const zaehlt = o.einsatz && laeufe === 1, nochmal = o.einsatz && !zaehlt;
            h = kopf(zaehlt ? 'Reanimation beenden?' : 'Übung beenden?', zaehlt ? 'Das Ergebnis zählt für deinen Einsatz. Vorzeitig beenden kostet viele Punkte.' : nochmal ? 'Dieser Lauf zählt nicht. Für deinen Einsatz gilt der erste.' : '') + '<div class="rea-binhalt">' + (z.ersteKompression != null || zaehlt ? gross('auswerten', null, 'ist-dran', 'ok', 'Beenden und auswerten', '') : '') + (zaehlt ? '' : gross('zurueck', null, 'ist-wahl', 'zurueck', nochmal ? 'Zurück zum Einsatz' : 'Ohne Auswertung zurück', '')) + gross('zu', null, 'ist-wahl', 'druck', zaehlt ? 'Weiter reanimieren' : 'Weiter üben', '') + '</div>';
        }
        else if (n === 'halb') h = kopf('Ab jetzt wiederholt sich der Ablauf', r.aed ? 'Alle 2 Minuten misst der AED. Dazwischen bereitest du den nächsten Schritt vor.' : 'Alle 2 Minuten kurz nachsehen, dazwischen den nächsten Schritt vorbereiten.') + '<div class="rea-binhalt">' + gross('selbst', null, 'ist-dran', 'druck', 'Ab hier selbst machen', o.hilfeSelbst === false ? '' : 'Die Hilfe bleibt an.') + gross('zu', null, 'ist-wahl', 'vor', 'Weiter zusehen', 'Geht gleich von selbst weiter.') + '</div>';
        // Den Rollstand nur behalten, wenn dasselbe Blatt neu gezeichnet wird
        const gleich = ui.blattGezeichnet === n, oben = el.blatt.querySelector('.rea-binhalt'), scroll = gleich && oben ? oben.scrollTop : 0, vorher = el.blatt._h;
        setze(el.blatt, h); ui.blattGezeichnet = n;
        if (rz != null) live(el.blatt, 'bfrist', uhr(Math.max(0, K.RUNDE - rz)));
        const inhalt = el.blatt.querySelector('.rea-binhalt');
        if (inhalt && el.blatt._h !== vorher) {
            inhalt.scrollTop = scroll;
            const u = ui.uebergabe, offen = n === 'uebergabe' && !ui.uFrage ? (u.fertig ? 0 : u.saetze.findIndex(s => s.gewaehlt == null)) : -1;
            if (offen >= 0 && (offen !== ui.uOffen || u.fertig)) { ui.uOffen = offen; const s = inhalt.children[offen]; if (s) s.scrollIntoView({ block: 'nearest' }); }
            if (n === 'ursache' && ra === 'vermuten' && ui.zuDenk !== true) { ui.zuDenk = true; const d = inhalt.querySelector('.rea-denk'); if (d) d.scrollIntoView({ block: 'nearest' }); const l = inhalt.querySelector('.rea-ug:last-child .rea-ursache:last-child'); if (l) l.scrollIntoView({ block: 'nearest' }); }
        }
        if (ra !== 'vermuten') ui.zuDenk = false;
        if (ui.fokusBlatt) { ui.fokusBlatt = false; const t = el.blatt.querySelector('h2'); if (t) t.focus({ preventScroll: true }); }
    }

    // -------------------------------------------------------------- Bedienung
    function melde(t, dauer) { ui.meldung = { text: t, bis: echt + (dauer || 3.5) }; sage(t); }
    function mache(a, x, w) {
        const zahl = x != null && /^\d+$/.test(x) ? +x : x, e = r.tu(a, zahl === undefined ? undefined : zahl, w);
        ui.spul = null; ui.meldung = null;
        if (!e.ok && !e.einwand && e.grund) melde(e.grund);
        return e;
    }
    // Warum geht Vorspulen gerade nicht?
    function vorspulGrund() {
        const rz = r.rundeZeit();
        if (z.uebergabe && z.uebergabe.offen) return 'Zuerst die Übergabe.';
        if (z.offenerRhythmus || ui.antwort) return 'Beantworte erst die Frage.';
        if (z.anweisung) return 'Die Notärztin wartet auf dich: Adrenalin aufziehen.';
        if (r.zeichen().bewegung) return 'Jetzt gibt es etwas zu tun.';
        if (z.pads == null) return 'Vorspulen geht, sobald die Pads kleben.';
        if (rz == null) return r.aed ? 'Lass erst den AED messen.' : 'Sieh dir erst den Rhythmus an.';
        if (rz != null && rz >= K.LADEN_AB - 1) return 'Gleich ist Kontrolle.';
        return 'Einen Moment, das läuft noch.';
    }
    function klick(a, x) {
        ton.wecken();
        const [b, c] = (x || '').split('|');
        switch (a) {
            case 'tu': {
                const e = mache(b, c); if ((e.ok || e.einwand) && ['med', 'atem', 'defi'].includes(ui.blatt)) ui.blatt = null;       // sonst verdeckt das Blatt, was Alex sagt
                if (e.einwand && ui.blatt === 'ursache') ui.blatt = null;
                break;
            }
            case 'atemdruck': if (mache('atemurteil', 'nicht').ok) mache('druecken', x); break;
            case 'entscheide': mache('entscheiden', x, x === 'kein' ? r.empfohlen() : undefined); break;
            case 'weiter': mache('weiter', undefined, x); break;
            case 'nennen': { const e = r.tu('nennen', x); if (e.ok) { ui.antwort = { richtig: e.richtig, soll: e.soll, gewaehlt: x, fest: !e.richtig, bis: echt + 0.9 }; if (e.richtig) ton.gut(); } break; }
            case 'antwortzu': ui.antwort = null; break;
            case 'vermute': { const e = mache('vermuten', x); if (e.ok) ui.blatt = null; break; }
            case 'hinweise': ui.alleHinweise = true; break;
            case 'blatt': oeffneBlatt(x); break;
            case 'protokoll': if (verlaufGeht()) oeffneBlatt('protokoll'); break;
            case 'raus': o.angehalten = false; oeffneBlatt('raus'); break;
            case 'zu': ui.blatt = null; break;
            case 'vorspulen': {
                const ziel = r.vorspulZiel(), rat = r.hilfe ? r.rat() : null;
                if (ziel == null) melde(vorspulGrund());
                else if (rat && !['vorspulen', 'warten'].includes(rat.aktion) && echt - ui.spulWarnung > 5) { ui.spulWarnung = echt; melde('Erst noch: ' + rat.text + ' Noch einmal tippen spult trotzdem vor.', 5); }
                else { ui.spul = { bis: ziel, f: Math.max(16, (ziel - z.t) / 1.3) }; ui.meldung = null; }
                break;
            }
            case 'usatz': { const u = ui.uebergabe; if (u.fertig) break; u.saetze[+b].gewaehlt = +c; if (u.saetze.every(s => s.gewaehlt != null)) { u.fertig = true; mache('uebergabe', u.saetze.map(s => s.wahl[s.gewaehlt] === s.richtig)); ui.sperre = echt + SPERRE; } break; }
            case 'ufrage': ui.uFrage = true; ui.sperre = echt + SPERRE; break;
            case 'uzurueck': ui.uFrage = false; ui.sperre = echt + SPERRE; break;
            case 'uspaeter': r.tu('uebergabe', null); ui.blatt = null; break;
            case 'halten': o.angehalten = !o.angehalten; break;
            case 'selbst': {
                o.vorfuehrung = false; o.angehalten = false; ui.zeigen = null; ui.spul = null; if (ui.blatt !== 'uebergabe') ui.blatt = null; wurzel.querySelectorAll('.ist-gezeigt').forEach(n => n.classList.remove('ist-gezeigt'));
                if (o.hilfeSelbst === false) {              // ab hier ohne Hilfe: gleicher Stand, neuer Kern
                    const n = z.n; o.hilfe = false; kernO = Object.assign({}, kernO, { hilfe: false }); r = K.nachspielen(kernO, r.aktionen, r.aktionen.length); r.bisSchritt(n); z = r.zustand; ui.ereignis = z.ereignisse.length;
                }
                melde('Ab hier machst du weiter.', 4); break;
            }
            case 'ton': stumm = !stumm; ton.stumm(stumm); ruf_('onTon', stumm); break;
            case 'auswerten': r.beenden('abbruch'); ui.blatt = null; break;
            case 'zurueck': schliessen(); ruf_('onZurueck'); return;
            case 'nochmal': neuerLauf(); return;
            case 'selbstneu': neuerLauf(o.hilfeSelbst !== false); return;
            case 'ohnehilfe': neuerLauf(false); return;
            case 'ab': { const i = +x, akt = r.aktionen; o.vorfuehrung = false; beginnen(K.nachspielen(kernO, akt, i), 'Zurück bei ' + uhr(akt[i].n * 0.05) + '. Versuch es noch einmal.'); return; }
        }
        zeichne();
    }
    function aufKlick(ev) {
        const b = ev.target.closest('button[data-a]'); if (!b || !wurzel.contains(b) || b.disabled) return;
        if (o.vorfuehrung && !ui.fertig && !(['raus', 'zurueck', 'auswerten', 'ton', 'selbst', 'halten'].includes(b.dataset.a) || b.dataset.a === 'zu' && ['raus', 'halb'].includes(ui.blatt))) return;
        if (echt < ui.sperre && !ui.fertig && (el.feld.contains(b) || el.takt.contains(b) || el.blatt.contains(b))) return;
        klick(b.dataset.a, b.dataset.x);
    }
    function aufTaste(ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ui.fertig) return;
        if (ev.key === 'Escape') { if (ui.blatt && ui.blatt !== 'uebergabe') { ui.blatt = null; zeichne(); } else if (!ui.blatt) klick('raus'); ev.preventDefault(); return; }
        const ziel = ev.key === '5' && ui.art === 'erkennen' && !ui.blatt ? el.takt.querySelector('.rea-sofort') : /^[1-4]$/.test(ev.key) ? (ui.blatt ? el.blatt.querySelectorAll('.rea-binhalt button')[ev.key - 1] : wurzel.classList.contains('ist-voll') || ui.art.startsWith('nennen') ? el.feld.querySelectorAll('.rea-gross, .rea-nenn')[ev.key - 1] : (el.feld.children[ev.key - 1] || el.feld).querySelector('button')) : (ev.key === ' ' && ev.target === wurzel) || ev.key.toLowerCase() === 's' ? el.takt.querySelector('.rea-stopp') : ev.key.toLowerCase() === 'v' ? el.takt.querySelector('.rea-vor') : null;
        if (ziel) { ev.preventDefault(); ziel.click(); }
    }
    const runter = ev => { gedrueckt = ev.target.closest && ev.target.closest('button'); }, hoch = () => { setTimeout(() => { gedrueckt = null; }, 30); };
    wurzel.addEventListener('click', aufKlick); wurzel.addEventListener('keydown', aufTaste);
    wurzel.addEventListener('pointerdown', runter); global.addEventListener('pointerup', hoch); global.addEventListener('pointercancel', hoch);

    // -------------------------------------------------------------- Vorführung: zeigt den Knopf, dann tippt sie
    // Die Einsatzuhr steht, solange der nächste Knopf gezeigt wird. So bleibt Zeit zum Lesen, nur in der Pause geht es zügig.
    function vorfuehren(dt) {
        if (ui.fertig || z.phase === 'rosc' || z.ende || ui.blatt === 'raus') return;
        const finde = k => { const alle = Array.from(wurzel.querySelectorAll('button[data-k]')).filter(b => b.dataset.k === k && b.offsetParent); return alle.find(b => b.classList.contains('rea-bzu')) || alle[0]; }, eilig = !!z.stopp;
        if (ui.zeigen) {
            const n = finde(ui.zeigen.k); ui.zeigen.rest -= dt;
            if (!n) { ui.zeigen = null; ui.zeigePause = 0.3; } else if (ui.zeigen.rest > 0) n.classList.add('ist-gezeigt');
            else { ui.zeigen = null; n.classList.remove('ist-gezeigt'); klick(n.dataset.a, n.dataset.x); ui.zeigePause = z.stopp ? 0.5 : 1.5; }
            return;
        }
        ui.zeigePause -= dt; if (ui.zeigePause > 0 || echt < ui.sperre || ui.spul) return;
        if (z.kontrollen === 2 && !ui.halb && z.drueckt && !z.stopp && !z.offenerRhythmus && !ui.antwort && !ui.blatt) { ui.halb = { bis: echt + 12 }; oeffneBlatt('halb'); return; }
        if (ui.blatt === 'halb') { if (echt > ui.halb.bis) klick('zu'); return; }
        const rat = r.rat();
        let k = null;
        if (z.offenerRhythmus) k = 'nennen:' + z.offenerRhythmus.rhythmus;
        else if (ui.antwort) return;
        else if (ui.blatt === 'uebergabe') { const i = ui.uebergabe.saetze.findIndex(s => s.gewaehlt == null); k = i < 0 ? 'zu:' : 'usatz:' + i + '|' + ui.uebergabe.saetze[i].wahl.indexOf(ui.uebergabe.saetze[i].richtig); }
        else if (!rat || rat.aktion === 'warten') { if (!ui.blatt) return; k = 'zu:'; }
        else if (rat.aktion === 'atemurteil') { if (z.t - z.atemcheck.seit < 4) return; k = 'atemdruck:kollege'; }
        else if (rat.aktion === 'entscheiden') { if (z.t - z.stopp.seit < 2) return; k = 'entscheide:' + r.loesung(); }
        else if (rat.aktion === 'weiter') k = 'weiter:' + rat.extra;
        else if (['fragen', 'sehen'].includes(rat.aktion)) { k = ui.blatt === 'ursache' ? 'tu:' + rat.aktion + '|' + rat.extra : 'blatt:ursache'; if (!ui.blatt) ui.vor = [rat.aktion, rat.extra]; }
        else if (rat.aktion === 'vermuten') k = ui.blatt === 'ursache' ? 'vermute:' + r.ursachen[0] : 'blatt:ursache';
        else if (ui.blatt === 'ursache' && ui.vor && !z.befunde[ui.vor[1]] && r.moeglich(ui.vor[0], ui.vor[1]).ok && !z.warteschlange.length) k = 'tu:' + ui.vor.join('|');
        else if (ui.blatt) k = 'zu:';
        else if (rat.aktion === 'vorspulen') { if (r.vorspulZiel() == null) return; k = 'vorspulen:'; }
        else k = 'tu:' + rat.aktion + (rat.aktion === 'druecken' ? '|kollege' : rat.extra != null ? '|' + rat.extra : '');
        const n = finde(k); if (!n) { ui.zeigePause = 0.3; return; }
        const text = rat ? rat.text : '', neu = text !== ui.gelesen && !eilig && k !== 'zu:'; ui.gelesen = text;
        n.scrollIntoView({ block: 'nearest' }); n.classList.add('ist-gezeigt'); ui.zeigen = { k, rest: eilig ? 0.95 : neu ? Math.min(6, 1 + text.length / 18) : 1 };
    }

    // -------------------------------------------------------------- Auswertung
    // Was nach dem Kreislauf kommt. Notfallsanitäter: SAA/BPR 2025 und ERC 2025, Rettungssanitäter: Lektion 15.4
    const DANACH = {
        notsan: ['Sauerstoff zuerst 100 %, dann so viel, dass die Sättigung bei 94 bis 98 % liegt.', 'Beatmen, etwa 12 Mal pro Minute. Ziel: CO₂ 35 bis 45 mmHg.', '12-Kanal-EKG so früh wie möglich.', 'Blutdruck systolisch über 100 mmHg halten, Blutzucker 70 bis 180 mg/dl.', 'Temperatur messen, Fieber verhindern. Oberkörper 30 Grad hoch, wenn der Blutdruck reicht.', 'Klinik mit Herzkatheter anmelden.'],
        rs: ['Bewusstsein, Atmung und Blutdruck prüfen. Reicht die eigene Atmung nicht, weiter beatmen.', 'Puls, Blutdruck, Atmung und Sättigung ständig überwachen.', 'Blutzucker messen, 12-Kanal-EKG schreiben, Temperatur messen.', 'Klinik früh anmelden und alles dokumentieren.']
    };
    function abschluss() {
        ui.fertig = true; ui.blatt = null; el.blatt.hidden = true;
        if (!z.ende) r.beenden(z.phase === 'rosc' ? 'rosc' : 'zeit');
        const a = r.auswertung(), rosc = a.rosc != null, akt = r.aktionen, ganz = a.regulaer; a.vorgemacht = vorgemacht;
        const stopps = akt.map((x, i) => x.a === 'stopp' ? { i, t: x.n * 0.05 } : null).filter(Boolean), benutzt = {};
        const sprung = t => { if (t == null) return ''; const s = stopps.filter(x => x.t <= t + 1).pop(); if (!s || benutzt[s.i]) return ''; benutzt[s.i] = true; return kn('ab', s.i, 'rea-ab', ic('zurueck') + 'Noch einmal ab ' + uhr(s.t)); };
        const pr = t => Math.max(0, Math.min(100, t / Math.max(60, a.band.ende) * 100)).toFixed(2) + '%', br = (v, b) => 'left:' + pr(v) + ';width:max(2px,' + ((b - v) / Math.max(60, a.band.ende) * 100).toFixed(2) + '%)';
        const minuten = []; for (let m = 0; m * 60 <= a.band.ende; m += a.band.ende > 420 ? 2 : 1) minuten.push('<i style="left:' + pr(m * 60) + '">' + m + '</i>');
        const adr = a.band.gaben.some(g => g.mittel === 'adr'), amio = a.band.gaben.some(g => g.mittel !== 'adr'), lang = a.band.pausen.some(p => !p.rosc && p.dauer != null && r.pausenLaenge(p) > 10.5);
        const band = '<div class="rea-band"><div class="spur oben">' + a.band.schocks.map((t, i) => '<i class="schock" style="left:' + pr(t) + '" title="' + (i + 1) + '. Schock ' + uhr(t) + '">' + ic('blitz') + '</i>').join('') + '</div><div class="spur mitte">' +
            a.band.druck.map(d => '<i class="druck" style="' + br(d.von, d.bis == null ? a.band.ende : d.bis) + '"></i>').join('') + a.band.pausen.filter(p => !p.rosc && p.dauer != null).map(p => '<i class="pause' + (r.pausenLaenge(p) > 10.5 ? ' lang' : '') + '" style="' + br(p.von, p.bis) + '"></i>').join('') + '</div><div class="spur unten"' + (a.band.gaben.length || a.band.nef ? '' : ' hidden') + '>' +
            a.band.gaben.map(g => '<i class="gabe' + (g.mittel === 'adr' ? '' : ' zwei') + '" style="left:' + pr(g.t) + '" title="' + (g.mittel === 'adr' ? 'Adrenalin ' : 'Amiodaron ') + uhr(g.t) + '">' + (g.mittel === 'adr' ? 'A' : 'Am') + '</i>').join('') + (a.band.nef ? '<i class="gabe zwei nef" style="left:' + pr(a.band.nef) + '">NEF</i>' : '') + '</div><div class="spur zeit">' + minuten.join('') + '</div></div>' +
            '<p class="rea-legende"><span class="l-druck">gedrückt</span><span class="l-pause">Pause</span>' + (lang ? '<span class="l-lang">über 10 Sekunden</span>' : '') + (a.schocks ? '<span class="l-schock">' + ic('blitz') + 'Schock</span>' : '') + (adr || amio ? '<span class="l-gabe">' + [adr ? 'A Adrenalin' : '', amio ? 'Am Amiodaron' : ''].filter(Boolean).join(', ') + '</span>' : '') + '<span class="l-gabe">Zahlen: Minuten</span></p>';
        const was = { schock: 'Schock', kein: 'weitergedrückt', puls: r.aed ? 'Atmung geprüft' : 'Puls getastet', keine: 'nicht entschieden', vergessen: 'Schock nicht ausgelöst' };
        const kontrollen = a.kontrollen.length ? '<h3>Deine Kontrollen</h3><div class="rea-kontrollen">' + a.kontrollen.map(k => '<div class="' + (k.richtig && (k.pause == null || k.pause <= 10) ? '' : 'ist-mittel') + '">' + (r.aed ? '' : kurvenbild(k.rhythmus, r.fall, 2.4)) + '<b>' + (r.aed ? (k.was[0] === 'schock' || k.was[0] === 'vergessen' ? 'AED: Schock empfohlen' : k.was[0] === 'kein' ? 'AED: kein Schock' : 'Atmung geprüft') : KURZ[k.rhythmus]) + '</b><span>' + uhr(k.t) + (r.aed && k.was[0] !== 'vergessen' ? '' : ', ' + (k.was.length ? k.was.map(w => was[w]).join(', ') : 'nicht entschieden')) + (k.pause != null ? ', ' + k.pause + ' s Pause' : '') + '</span></div>').join('') + '</div>' : '';
        const kopf = z.ersteKompression == null ? 'Es wurde nicht gedrückt.' : rosc ? 'Der Kreislauf ist zurück.' : !ganz ? (o.einsatz ? 'Du hast die Reanimation beendet.' : 'Abgebrochen nach ' + uhr(a.dauer) + ' Minuten.') : a.band.nef ? 'Die Notärztin übernimmt.' : 'Die Übung endet hier.';
        const stufe = { gut: 'gut', mittel: 'geht besser', schlecht: 'üben', offen: 'noch offen' };
        const oben = a.mitnehmen.map(m => m.text), ohne = t => { oben.forEach(s => { t = t.replace(s, ''); }); return t.replace(/\s+/g, ' ').trim(); };       // nichts doppelt schreiben
        const zeile = x => { const t = ohne(x.text); return '<li class="ist-' + x.stufe + '"><i>' + stufe[x.stufe] + '</i><div><b>' + esc(x.titel) + '</b><span>' + esc(t || 'Siehe oben: „Das nimmst du mit“.') + '</span>' + (x.quelle ? '<small>Regel: ' + esc(x.quelle) + '</small>' : '') + '</div></li>'; };
        const wege = o.einsatz ? kn('zurueck', null, 'rea-weg ist-dran', 'Zurück zum Einsatz') + kn('nochmal', null, 'rea-weg', 'Noch einmal üben (zählt nicht)')
            : (vorgemacht ? kn('selbstneu', null, 'rea-weg ist-dran', 'Jetzt selbst üben') : r.hilfe && a.geschafft ? kn('ohnehilfe', null, 'rea-weg ist-dran', 'Jetzt wie in der Prüfung') + kn('nochmal', null, 'rea-weg', 'Noch einmal') : kn('nochmal', null, 'rea-weg ist-dran', 'Noch einmal')) + kn('zurueck', null, 'rea-weg', 'Andere Szene');
        el.ende._h = null;
        setze(el.ende, '<div class="rea-einnen"><div class="rea-eoben"><p class="rea-ekopf"><b class="' + (rosc ? 'ist-gut' : '') + '">' + kopf + '</b><span>' + (vorgemacht ? 'Vorführung, ' : r.hilfe ? 'Mit Hilfe, ' : 'Wie in der Prüfung, ') + uhr(a.dauer) + ' Minuten' + (a.schocks ? ', ' + a.schocks + (a.schocks === 1 ? ' Schock' : ' Schocks') : '') + '</span></p>' + (o.einsatz ? '' : vorgemacht ? kn('selbstneu', null, 'rea-ekurz', 'Selbst üben') : kn('nochmal', null, 'rea-ekurz', 'Noch einmal')) + '</div><p class="rea-warum">' + esc(a.warum) + '</p>' + band +
            '<div class="rea-zwei"><div class="rea-stark"><h3>' + (ganz ? 'Das lief gut' : 'Bis hierher gut') + '</h3>' + (a.stark.length ? '<ul>' + a.stark.map(t => '<li>' + ic('ok') + '<span>' + esc(t) + '</span></li>').join('') + '</ul>' : '<p>Noch nichts. Fang beim nächsten Mal mit den ersten Schritten an.</p>') + '</div>' +
            '<div class="rea-mit"><h3>Das nimmst du mit</h3>' + (a.mitnehmen.length ? '<ol>' + a.mitnehmen.map(m => '<li><span>' + esc(m.text) + '</span>' + sprung(m.t) + '</li>').join('') + '</ol>' : '<p>' + esc(ganz ? a.gelernt : 'Spiel den Einsatz einmal bis zum Ende. Dann siehst du, was du mitnehmen kannst.') + '</p>') + '</div></div>' +
            (rosc ? '<div class="rea-danach"><h3>So geht es weiter</h3><ul>' + DANACH[r.rs ? 'rs' : 'notsan'].map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></div>' : '') +
            '<h3>Schritt für Schritt</h3><ul class="rea-zeilen">' + a.zeilen.map(zeile).join('') + '</ul>' + kontrollen +
            (a.mitnehmen.length && a.gelernt ? '<p class="rea-gelernt"><b>Merksatz</b> ' + esc(a.gelernt) + '</p>' : '') +
            '<p class="rea-klein">In dieser Übung hängt der Verlauf von deiner Arbeit ab. Im echten Einsatz ist das nicht immer so. Hier übst du Reihenfolge, Entscheidungen und Takt. Kräftig drücken lernst du nur an der Übungspuppe.</p>' +
            '<div class="rea-ewege">' + wege + '</div></div>');
        el.ende.hidden = false; el.ende.scrollTop = 0; wurzel.dataset.lage = 'ende';
        const h = el.ende.querySelector('.rea-ekopf'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
        ruf_('onEnde', a, r);
    }

    // -------------------------------------------------------------- Größen
    function masse() {
        const b = el.buehne.clientWidth, h = el.buehne.clientHeight; if (!b || !h) return;
        el.buehne.style.setProperty('--h', h + 'px'); el.buehne.style.setProperty('--b', b + 'px');
        const g = Math.min(Math.max(h * 2.95, Math.min(b * 1.02, h * 3.9)), b / 0.34); // zuletzt: Ist das Bild höher als breit, bleibt der Brustkorb mit den Händen trotzdem zu sehen
        el.figur.style.setProperty('--g', g.toFixed(0) + 'px'); el.figur.style.setProperty('--x', (g * 1.0 <= b ? (b - g) / 2 : -g * 0.03).toFixed(0) + 'px');
        // KI-Schild oben links: eine Zeile, zwei Zeilen oder ganz flach am Rand, je nachdem, wo Kopf und Beatmungsbeutel liegen (der Beutel reicht
        // auf niedrigen Bühnen bis an den oberen Rand). Auf schmalen Bühnen (unter 345) nie flach neben der Uhr: Dort stieße es an ihren längsten Text
        const kopfOben = h / 2 - g * 0.056, kopfLinks = (g <= b ? (b - g) / 2 : -g * 0.03) + g * 0.05, eine = b >= 345 && (h >= 270 || kopfLinks >= 97);
        const zwei = !eine && !(b >= 345 && h < 150 && kopfLinks < 53) && (kopfOben >= 37 || kopfLinks >= 53);
        el.buehne.classList.toggle('ki-zwei', zwei); el.buehne.classList.toggle('ki-flach', !eine && !zwei);
        const s = 4, R = 15, d = 'M' + b / 2 + ',' + s + ' H' + (b - s - R) + ' A' + R + ',' + R + ' 0 0 1 ' + (b - s) + ',' + (s + R) + ' V' + (h - s - R) + ' A' + R + ',' + R + ' 0 0 1 ' + (b - s - R) + ',' + (h - s) + ' H' + (s + R) + ' A' + R + ',' + R + ' 0 0 1 ' + s + ',' + (h - s - R) + ' V' + (s + R) + ' A' + R + ',' + R + ' 0 0 1 ' + (s + R) + ',' + s + ' Z';
        el.ring.setAttribute('viewBox', '0 0 ' + b + ' ' + h); [el.bahn, el.ringLauf].forEach(p => { p.setAttribute('d', d); p.setAttribute('pathLength', '1'); });
    }
    const beobachter = global.ResizeObserver ? new ResizeObserver(() => { if (lebt) masse(); }) : null; if (beobachter) beobachter.observe(el.buehne);

    function schliessen() {
        if (!lebt) return; lebt = false; ton.zu(); if (beobachter) beobachter.disconnect(); global.removeEventListener('pointerup', hoch); global.removeEventListener('pointercancel', hoch); verdeckt.forEach(n => { n.inert = false; }); wurzel.remove();
        if (vorherAktiv && vorherAktiv.isConnected && vorherAktiv.focus) vorherAktiv.focus({ preventScroll: true });
    }

    beginnen(); masse(); global.requestAnimationFrame(bild);
    return { schliessen, wurzel, optionen: o, get kern() { return r; }, get ui() { return ui; }, klick, zeichne, neu: () => klick('nochmal') };
}

global.ReaFenster = { oeffnen, kurvenbild };
})(window);
