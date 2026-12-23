// ==========================================================================================
// medicIQ – Geburtsfenster (gemeinsam für den NotSan- und den RS-Einsatz-Simulator)
// ==========================================================================================
// Öffnet sich bei „Geburt begleiten“ und spielt die Notgeburt im Zeitraffer durch:
//   1 Lage beurteilen · 2 Vorbereiten · 3 Geburt im Wehentakt · 4 Neugeborenes · 5 Nachgeburt
//
// Bewertet wird nach der Vorgabe des gewählten Bundeslands (NotSan) bzw. nach RS-Lektion 27 und
// BPR (RS-Simulator, dort gibt es keine Länderwahl). Was ein anderes Land ausdrücklich vorsieht,
// gilt als harmlose Alternative: Hinweis ohne Abzug. Abzug gibt es nur, wo Mutter oder Kind
// Schaden nehmen können oder die Landesvorgabe es ausdrücklich anders verlangt.
//
// Die Datei ist in beiden Repos gleich (medicIQ-notsan-engine/js und
// mediciq-chat/public/einsatz/js) – Änderungen immer in beiden übernehmen.
//
// Aufruf:  GeburtFenster.oeffnen({ land, rolle: 'notsan'|'rs', sitzung, fall, erledigt: {...},
//          toene: { wehe, presswehe, schrei }, stumm: () => bool, spaet: bool,
//          onPause: () => {}, onEnde: ergebnis => {} })
// Ergebnis: { schritte: [...], fehler: [{ text, w, l }], hinweise: [...], protokoll: [...],
//             regel: { name, quelle }, variante, kind: {...}, mutter: {...} }
// Tests:   window.GEBURT_TEST = { variante: {...}, tempo: 10 } macht den Ablauf vorhersehbar.
// ==========================================================================================
(function () {
'use strict';

// ------------------------------------------------------------------ Quellen und Landesregeln
const Q = {
    bpr6: 'SAA/BPR 2025 der 6 Länder (BW, BB, MV, NRW, SN, ST): BPR Geburtsbegleitung (S. 127–128) und Erstversorgung Neugeborener (S. 89–90)',
    berlin: 'SOP Berlin: SOP V 37 Einsetzende Geburt und SOP A 16 Geburtshilfliche Maßnahmen (Freigabe ÄLRD 24.10.2025)',
    sh: 'Algorithmen Schleswig-Holstein 10.0 (Stand 15.07.2025): Algorithmus 35 Einsetzende Geburt – Geburt vor Ort',
    bremen: 'Bremer Fibel 2024: Einsetzende Geburt',
    th: 'Verfahrensanweisungen für den Thüringer Rettungsdienst 2026/27: Neugeborenenversorgung (Nr. 42, S. 60)',
    rlp: 'Ausbildungs- und Behandlungsalgorithmen NotSan Rheinland-Pfalz 2026.1: Algorithmus G2 Geburt',
    rs: 'RS-Lektion 27.6/27.7 und SAA/BPR 2025 (BPR Geburtsbegleitung)'
};

// Grundregel: BPR der 6 Länder
const BPR6 = {
    quelle: Q.bpr6,
    lage: ['steinschnitt'], lageText: 'Steinschnittlage („Platz für die Geburt schaffen“)',
    kopf: 'dammschutz', kopfText: 'Dammschutz = Kopfbremse',
    nabelPruefen: false,
    schulter: 'senken', schulterText: 'Kopf seitlich mit flachen Händen fassen und ohne Zug senken (vordere Schulter), dann heben (hintere Schulter)',
    abnabelCm: ['1520'], klemmen: [5],
    abnabelText: 'nach etwa 1 Minute, 2 sterile Klemmen 15–20 cm vom Nabel, 5 cm Abstand',
    iv: true, fritsch: true, oxytocin: true
};
// SpO₂ am rechten Arm nach der Geburt. BPR S. 89, ebenso Berlin (SOP V 03), Bremen (S. 45), Schleswig-Holstein (S. 56); eigene Werte: Feld spo2
const SPO2_BPR = 'Zielwerte: 2 min 60 %, 5 min 85 %, 10 min 90 %.';
function nachBpr(name, extra, notiz) { return Object.assign({}, BPR6, { name, notiz: notiz || '' }, extra || {}); }

const LAENDER = {
    'Baden-Württemberg': nachBpr('Baden-Württemberg'),
    'Brandenburg': nachBpr('Brandenburg'),
    'Mecklenburg-Vorpommern': nachBpr('Mecklenburg-Vorpommern'),
    'NRW': nachBpr('Nordrhein-Westfalen'),
    'Sachsen': nachBpr('Sachsen'),
    'Sachsen-Anhalt': nachBpr('Sachsen-Anhalt'),
    'Bayern': nachBpr('Bayern', null, 'Für Bayern gibt es keinen eigenen Geburts-Algorithmus – Maßstab sind die BPR der 6 Länder.'),
    'Niedersachsen': nachBpr('Niedersachsen', null, 'Für Niedersachsen gibt es keinen eigenen Geburts-Algorithmus – Maßstab sind die BPR der 6 Länder.'),
    'Saarland': nachBpr('Saarland', null, 'Für das Saarland gibt es keinen eigenen Geburts-Algorithmus – Maßstab sind die BPR der 6 Länder.'),
    'Hessen': nachBpr('Hessen', { spo2: 'Akzeptable Werte in Hessen: 2 min 65 %, 5 min 85 %, 10 min 90 %. Vor der Klinik haben sie laut Hessen keine Bedeutung.' }, 'Hessen regelt nur die Neugeborenenversorgung („Trocknen – wenn möglich verzögertes Abnabeln“) – für die Geburt selbst gelten die BPR der 6 Länder.'),
    'Berlin': {
        name: 'Berlin', quelle: Q.berlin,
        lage: ['bequem', 'links'], lageText: 'bequeme Position nach Wunsch der Gebärenden, Linksseitenlage (SOP V 37)',
        kopf: 'dammschutz', kopfText: 'Dammschutz mit der 1. Hand, Kopf mit der 2. Hand vorsichtig bremsen',
        nabelPruefen: true,
        schulter: 'abwarten', schulterText: 'warten, bis die vordere Schulter bis zur Oberarmmitte geboren ist, dann den Kopf ohne Zug steil nach oben anheben (hintere Schulter)',
        abnabelCm: ['1520'], klemmen: [3],
        abnabelText: 'bei vitalen Kindern frühestens nach 1 Minute, ca. 20 cm vom Kind zwei Klemmen mit ca. 3 cm Abstand',
        iv: false, fritsch: true, oxytocin: false
    },
    'Schleswig-Holstein': {
        name: 'Schleswig-Holstein', quelle: Q.sh,
        lage: ['bequem', 'links'], lageText: 'bequeme Lagerung, Linksseitenlage anstreben',
        kopf: 'dammschutz', kopfText: 'Dammschutz und Führung des Kopfes',
        nabelPruefen: true,
        schulter: 'senken', schulterText: 'vordere Schulter unter Senkung des Kopfes bis zur Oberarmmitte, dann den Kopf ohne Zug anheben',
        abnabelCm: ['1520'], klemmen: [3],
        abnabelText: 'frühestens nach 1 Minute, ca. 20 cm vom Kind, Klemmen ca. 3 cm auseinander',
        iv: false, fritsch: false, oxytocin: false
    },
    'Bremen': {
        name: 'Bremen', quelle: Q.bremen,
        lage: ['halbsitzend', 'links'], lageText: 'halbsitzend oder erhöhte Linksseitenlage',
        kopf: 'fuehrung', kopfText: 'kein Dammschutz, nur Führung bei der Geburt des Kopfes',
        nabelPruefen: false,
        schulter: 'beides', schulterText: 'nicht am Kind ziehen, begleitend entgegennehmen: zuerst die vordere, dann die hintere Schulter',
        abnabelCm: ['1520'], klemmen: [3],
        abnabelText: 'frühestens nach 1 Minute (besser nach dem Auspulsieren), ca. 20 cm vom Kind, Klemmen ca. 3 cm auseinander',
        iv: true, fritsch: false, oxytocin: false
    },
    'Thüringen': nachBpr('Thüringen', {
        quelle: Q.th + '; zur Geburt selbst: ' + Q.bpr6,
        lage: ['bequem', 'links'], lageText: 'bequeme, situationsgerechte Lagerung (Vena-cava-Kompression beachten)',
        abnabelCm: ['10'], klemmen: null,
        abnabelText: 'bei ausreichender Atmung frühestens nach 1 Minute abklemmen, ca. 10 cm vom Kind',
        iv: true, fritsch: false, // TH S. 41: i.V.-Zugang und Infusion bei bevorstehender Geburt
        spo2: 'Zielwerte in Thüringen: 3 min 70–75 %, 5 min 80–85 %, 10 min 85–95 %.' // S. 67
    }, 'Thüringen regelt die Neugeborenenversorgung selbst – für die Geburt des Kindes gelten die BPR der 6 Länder.'),
    'Rheinland-Pfalz': {
        name: 'Rheinland-Pfalz', quelle: Q.rlp,
        lage: ['bequem'], lageText: 'bequeme Lagerung auf steriler Unterlage',
        kopf: 'dammschutz', kopfText: 'Dammschutz bei Kopfdurchtritt',
        nabelPruefen: true,
        schulter: 'senken', schulterText: 'vordere Schulter durch Absenken des Kopfes (ohne Zug, bis Mitte Oberarm), hintere Schulter durch Anheben (ohne Zug)',
        abnabelCm: ['1520'], klemmen: [3],
        abnabelText: 'möglichst erst nach 1 Minute, Klemmen 20 cm vom Kind, 3 cm Abstand',
        iv: true, fritsch: false, oxytocin: false,
        spo2: 'Akzeptable Werte in Rheinland-Pfalz: 2 min 65 %, 5 min 85 %, 9 min 90 %.' // Algorithmus G 3, S. 87
    }
};
// RS-Simulator ohne Länderwahl: RS-Lektion + BPR; was ein Land ausdrücklich vorsieht, ist ebenfalls richtig.
const RS_REGEL = {
    name: 'RS-Lektion', quelle: Q.rs, notiz: '',
    lage: ['steinschnitt', 'halbsitzend', 'links', 'bequem'], lageText: 'Platz für die Geburt schaffen, nie flach auf den Rücken',
    kopf: 'beides', kopfText: 'Kopf beim Durchtritt mit der Hand bremsen bzw. führen',
    nabelPruefen: false,
    schulter: 'senken', schulterText: 'Drehung abwarten, Kopf zuerst leicht absenken (vordere Schulter), dann leicht anheben (hintere Schulter)',
    abnabelCm: ['1520'], klemmen: [5], abnabelText: 'bei vitalen Kindern nach etwa 1 Minute, 15–20 cm vom Nabel, 2 Klemmen etwa 5 cm auseinander',
    iv: false, fritsch: false, oxytocin: false
};

function regelFuer(land, rolle) {
    if (rolle === 'rs') return RS_REGEL;
    return LAENDER[land] || nachBpr(land || 'unbekanntes Land', null, 'Für dieses Land ist keine eigene Geburtsvorgabe hinterlegt – Maßstab sind die BPR der 6 Länder.');
}

const LAGEN = [
    { id: 'steinschnitt', label: 'Steinschnittlage (Rücken, Beine angewinkelt und gespreizt)' },
    { id: 'halbsitzend', label: 'Halbsitzend, Kissen im Rücken' },
    { id: 'links', label: 'Erhöhte Linksseitenlage' },
    { id: 'bequem', label: 'Position nach Wunsch der Gebärenden' },
    { id: 'flach', label: 'Flach auf den Rücken, Beine gestreckt' }
];
const LAGE_NAME = { steinschnitt: 'Steinschnittlage', halbsitzend: 'halbsitzend', links: 'erhöhte Linksseitenlage', bequem: 'Position nach Wunsch', flach: 'flache Rückenlage' };

// APGAR: Reihenfolge wie in der Lektion (Aussehen, Puls, Grimassieren, Aktivität, Respiration)
const APGAR_ZEILEN = [
    { id: 'haut', label: 'Aussehen (Hautfarbe)', text: ['Der ganze Körper ist blass bzw. blau.', 'Der Körper ist rosig, Hände und Füße sind noch bläulich.', 'Das Kind ist am ganzen Körper rosig.'] },
    { id: 'puls', label: 'Puls (Herzfrequenz)', text: ['Mit dem Stethoskop ist kein Herzschlag zu hören.', 'Herzfrequenz etwa 80/min.', 'Herzfrequenz etwa 140/min.'] },
    { id: 'grim', label: 'Grimassieren (Reflexe)', text: ['Beim Reiben der Fußsohle keine Reaktion.', 'Beim Reiben der Fußsohle verzieht es nur das Gesicht.', 'Beim Reiben der Fußsohle schreit es kräftig.'] },
    { id: 'akt', label: 'Aktivität (Muskeltonus)', text: ['Arme und Beine hängen schlaff.', 'Arme und Beine sind nur leicht gebeugt, es bewegt sich wenig.', 'Es bewegt Arme und Beine kräftig.'] },
    { id: 'atm', label: 'Respiration (Atmung)', text: ['Es atmet nicht.', 'Es atmet langsam und unregelmäßig, wimmert nur.', 'Es atmet regelmäßig und schreit kräftig.'] }
];
const APGAR_FENSTER = { 1: [50, 150], 5: [280, 420], 10: [580, 780] };

// Zeitraffer: Fenster-Sekunden je Wehe/Pause; nach der Geburt läuft die Kinder-Uhr dreifach.
const WEHE_S = 6, PAUSE_S = 4, NB_RAFFER = 3;
const KRONE = 60;                 // ab hier „schneidet der Kopf durch“
const SCHRITT_S = 3;              // Dauer einer Vorbereitung

// ------------------------------------------------------------------ Zustand
let z = null, opt = null, regel = null, takt = null, tonAktiv = null;

function zufallsVariante() {
    return { umschlingung: Math.random() < 0.35, reize: Math.random() < 0.3, atonie: Math.random() < 0.25, plazenta: Math.random() < 0.3 };
}

function neuerZustand(o) {
    const test = window.GEBURT_TEST || {};
    const variante = Object.assign(zufallsVariante(), o.variante || {}, test.variante || {});
    const er = o.erledigt || {};
    return {
        sitzung: o.sitzung, fertig: false, offen: false,
        tempo: test.tempo || o.tempo || 1,
        var: variante,
        phase: 1, t: 0, zyklus: WEHE_S + PAUSE_S - 2, weheNr: 0, kurve: [],
        fortschritt: 30, kopfGeboren: false, gedreht: false, vorne: false, kindGeboren: false,
        drehWehe: 0, wartet: false,
        halten: null, zeitKontrolle: 0, zeitUngebremst: 0, zeitDamm: 0, zeitFuehr: 0,
        pressDieseWehe: false, pressAnleitungen: 0, pressInPause: 0,
        nabelGeprueft: false, nabelGefunden: false, nabelGeloest: false,
        prep: { iv: !!er.iv }, lage: null, laeuft: null,
        geborenT: 0, vorspul: 0, uhrzeit: null,
        nb: { trocken: null, warm: null, schreitAb: variante.reize ? null : 0, kalt: false, abgenabelt: null, apgar: {}, spo2Ab: null, angelegt: null, abgesaugt: false },
        m: { fundus: false, blutungGesehen: false, atonieAb: null, behandelt: null, plazentaGeboren: false, plazenta: false, oxytocin: false, fritsch: false, blutHinweis: false },
        schritte: new Set(Object.keys(er).filter(k => er[k] && k !== 'iv')),
        fehler: [], fehlerKeys: {}, hinweise: [], hinweisKeys: {}, protokoll: [],
        form: null, frage: null, geschlecht: o.geschlecht || 'Junge'
    };
}

// ------------------------------------------------------------------ Hilfen
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = s => { s = Math.max(0, Math.floor(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const L = (ns, rs) => (opt && opt.rolle === 'rs' ? (rs || ns) : ns);
const inWehe = () => z.zyklus < WEHE_S;
const nbSek = () => (z.kindGeboren ? (z.t - z.geborenT) * NB_RAFFER + z.vorspul : 0);
const istRs = () => opt && opt.rolle === 'rs';

function log(text, art) {
    const zeit = z.kindGeboren ? `Kind ${mmss(nbSek())}` : mmss(z.t);
    z.protokoll.push({ zeit, text, art: art || '' });
    zeichneProtokoll();
}
function fehler(key, text, w, l) {
    if (z.fehlerKeys[key]) return;
    z.fehlerKeys[key] = 1;
    z.fehler.push({ key, text, w, l });
}
function hinweis(key, text) {
    if (z.hinweisKeys[key]) return;
    z.hinweisKeys[key] = 1;
    z.hinweise.push(text);
}
function schritt(k) { z.schritte.add(k); }

function ton(name) {
    if (!opt.toene || !opt.toene[name]) return;
    if (opt.stumm && opt.stumm()) return;
    try {
        if (tonAktiv) tonAktiv.pause();
        tonAktiv = window.simAudio ? window.simAudio('geburt', opt.toene[name]) : new Audio(opt.toene[name]);   // C5: iPhone, siehe js/ton.js
        tonAktiv.volume = 0.85;
        const pr = tonAktiv.play();
        if (pr && pr.catch) pr.catch(() => {});
    } catch (e) { /* ohne Ton weiter */ }
}

// ------------------------------------------------------------------ Darstellung
const STIL = `
#gf-overlay{position:fixed;inset:0;z-index:10050;background:rgba(5,10,14,.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;font-family:inherit}
#gf-overlay.gf-weg{display:none}
.gf-panel{width:min(1100px,100%);max-height:100%;overflow:auto;background:var(--surface-1,#1a202c);color:var(--text-main,#e2e8f0);border:1px solid var(--glass-border,rgba(226,232,240,.15));border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.5);display:flex;flex-direction:column}
.gf-kopf{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--line-soft,#333)}
.gf-kopf h2{margin:0;font-size:1.25rem}
.gf-quelle{font-size:.78rem;color:var(--text-muted,#94a3b8);margin-top:3px;max-width:640px}
.gf-schritte{display:flex;gap:6px;list-style:none;margin:0;padding:0;flex-wrap:wrap}
.gf-schritte li{font-size:.78rem;padding:5px 9px;border-radius:999px;border:1px solid var(--line-soft,#333);color:var(--text-muted,#94a3b8)}
.gf-schritte li.gf-an{border-color:var(--accent,#179299);color:var(--text-strong,#fff);background:rgba(23,146,153,.22)}
.gf-schritte li.gf-ok{color:var(--ekg-green,#2ecc71)}
.gf-inhalt{display:grid;grid-template-columns:minmax(260px,5fr) 7fr;gap:14px;padding:14px 18px}
.gf-karte{background:var(--surface-2,#0c0e12);border:1px solid var(--line-soft,#333);border-radius:10px;padding:12px}
.gf-karte h3{margin:0 0 8px;font-size:.95rem}
.gf-zeile{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:.85rem;color:var(--text-muted,#94a3b8)}
.gf-wehe{font-weight:700;font-size:.9rem}
.gf-wehe.gf-ja{color:var(--af-orange,#f39c12)}
.gf-kurve{width:100%;height:70px;display:block;margin:6px 0}
.gf-balken{height:12px;border-radius:6px;background:var(--surface-3b,#333);overflow:hidden;position:relative;margin:4px 0 2px}
.gf-balken i{position:absolute;left:0;top:0;bottom:0;background:var(--accent,#179299);transition:width .2s}
.gf-balken b{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--af-orange,#f39c12)}
.gf-sehen{margin-top:10px;font-size:.92rem;line-height:1.45}
.gf-uhr{font-size:1.6rem;font-weight:700;font-variant-numeric:tabular-nums}
.gf-werte{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:.85rem;margin-top:6px}
.gf-aktionen{display:flex;flex-direction:column;gap:12px}
.gf-gruppe h4{margin:0 0 6px;font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted,#94a3b8)}
.gf-knoepfe{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.gf-btn{min-height:44px;padding:9px 12px;border-radius:9px;border:1px solid var(--line,#555);background:var(--surface-3,#2c3e50);color:var(--text-strong,#fff);font:inherit;font-size:.9rem;text-align:left;cursor:pointer;line-height:1.3;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.gf-btn:hover:not(:disabled){border-color:var(--accent,#179299)}
.gf-btn:disabled{opacity:.45;cursor:default}
.gf-btn.gf-erledigt{border-color:var(--ekg-green,#2ecc71);background:rgba(46,204,113,.12)}
.gf-btn.gf-gewaehlt{border-color:var(--accent,#179299);background:rgba(23,146,153,.55);font-weight:700;box-shadow:0 0 0 2px rgba(23,146,153,.35) inset}
.gf-btn.gf-halten{border-style:dashed}
/* C5: Halten mit dem Finger – sonst bricht der Browser beim kleinsten Verrutschen ab (Wischen, Lupe, Textauswahl) */
.gf-btn.gf-halten{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.gf-btn.gf-gedrueckt{background:rgba(23,146,153,.45);border-color:var(--accent,#179299);border-style:solid}
.gf-btn.gf-haupt{background:var(--accent,#179299);border-color:var(--accent,#179299);color:#000;font-weight:700;text-align:center}
.gf-btn.gf-leise{background:transparent}
.gf-btn small{display:block;color:var(--text-muted,#94a3b8);font-size:.75rem;margin-top:2px}
.gf-spalten{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.gf-form{background:var(--surface-2,#0c0e12);border:1px solid var(--accent,#179299);border-radius:10px;padding:12px}
.gf-form p{margin:0 0 8px;font-size:.9rem;line-height:1.45}
.gf-apgar{display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center;margin:8px 0}
.gf-apgar span{font-size:.85rem}
.gf-punkte{display:flex;gap:4px}
.gf-punkte .gf-btn{min-height:36px;min-width:42px;text-align:center;padding:4px 8px}
.gf-protokoll{border-top:1px solid var(--line-soft,#333);padding:10px 18px 14px;max-height:170px;overflow:auto;font-size:.85rem}
.gf-protokoll div{padding:3px 0;border-bottom:1px solid var(--log-line,rgba(255,255,255,.05))}
.gf-protokoll time{color:var(--text-muted,#94a3b8);font-variant-numeric:tabular-nums;margin-right:8px}
.gf-p-ok{color:var(--ekg-green,#2ecc71)}
.gf-p-warn{color:var(--af-orange,#f39c12)}
.gf-p-fehler{color:var(--accent-red,#e74c3c)}
.gf-p-info{color:var(--spo2-blue,#3498db)}
.gf-notiz{font-size:.8rem;color:var(--text-muted,#94a3b8);margin-top:6px}
.gf-fuss{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
@media (max-width:780px){.gf-inhalt{grid-template-columns:1fr}.gf-spalten{grid-template-columns:1fr}.gf-panel{border-radius:10px}}
`;

function aufbauen() {
    if (!document.getElementById('gf-stil')) {
        const st = document.createElement('style');
        st.id = 'gf-stil';
        st.textContent = STIL;
        document.head.appendChild(st);
    }
    let ov = document.getElementById('gf-overlay');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = 'gf-overlay';
    ov.innerHTML = `
      <div class="gf-panel" role="dialog" aria-modal="true" aria-labelledby="gf-titel">
        <header class="gf-kopf">
          <div>
            <h2 id="gf-titel">🤰 Geburt begleiten</h2>
            <div class="gf-quelle" id="gf-quelle"></div>
          </div>
          <ol class="gf-schritte" id="gf-schritte"></ol>
        </header>
        <div class="gf-inhalt">
          <div id="gf-lage"></div>
          <div class="gf-aktionen" id="gf-aktionen"></div>
        </div>
        <div class="gf-protokoll" id="gf-protokoll" aria-live="polite"></div>
      </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('pointerdown', haltenStart);
    ['pointerup', 'pointercancel'].forEach(e => ov.addEventListener(e, haltenEnde, true));
    ov.addEventListener('pointerleave', ev => { if (ev.target.dataset && ev.target.dataset.halten) haltenEnde(); }, true);
    ov.addEventListener('keydown', ev => { if ((ev.key === ' ' || ev.key === 'Enter') && ev.target.dataset && ev.target.dataset.halten) { ev.preventDefault(); if (!ev.repeat) setzeHalten(ev.target.dataset.halten); } });
    ov.addEventListener('keyup', ev => { if ((ev.key === ' ' || ev.key === 'Enter') && ev.target.dataset && ev.target.dataset.halten) setzeHalten(null); });
    ov.addEventListener('click', klick);
    ov.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('[data-halten]')) ev.preventDefault(); });   // langes Drücken am Handy
    document.getElementById('gf-quelle').textContent = `Maßstab: ${regel.quelle}` + (regel.notiz ? ` – ${regel.notiz}` : '') + ' · Zeitraffer: Eine Wehe im Fenster steht für etwa 1–2 Minuten.';
}

function zeichneSchritte() {
    const namen = ['Lage', 'Vorbereiten', 'Geburt', 'Neugeborenes', 'Nachgeburt'];
    const aktiv = z.phase >= 4 ? [4, 5] : [z.phase];
    document.getElementById('gf-schritte').innerHTML = namen.map((n, i) => {
        const nr = i + 1;
        const cls = aktiv.includes(nr) ? 'gf-an' : nr < z.phase ? 'gf-ok' : '';
        return `<li class="${cls}">${nr < z.phase && !aktiv.includes(nr) ? '✓' : nr} ${n}</li>`;
    }).join('');
}

function zeichneProtokoll() {
    const el = document.getElementById('gf-protokoll');
    if (!el) return;
    el.innerHTML = z.protokoll.slice().reverse().map(e => `<div class="${e.art ? 'gf-p-' + e.art : ''}"><time>${esc(e.zeit)}</time>${e.text}</div>`).join('');
}

function kurveSvg() {
    const pts = z.kurve;
    if (!pts.length) return '';
    const t1 = z.t, t0 = t1 - 30;
    const pfad = pts.filter(p => p.t >= t0).map(p => `${(((p.t - t0) / 30) * 300).toFixed(1)},${(66 - p.v * 58).toFixed(1)}`).join(' ');
    return `<svg class="gf-kurve" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="66" x2="300" y2="66" stroke="currentColor" stroke-opacity=".2"/>
        <polyline points="${pfad}" fill="none" stroke="var(--af-orange,#f39c12)" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}

function sehenText() {
    if (z.phase <= 3 && !z.kopfGeboren) {
        if (z.fortschritt < KRONE) return inWehe()
            ? 'Wehe: Die Frau stöhnt und presst. In der Scheidenöffnung ist der Kopf des Kindes zu sehen.'
            : 'Wehenpause: Die Frau atmet durch. Der Kopf ist wieder etwas zurückgerutscht.';
        return inWehe()
            ? '<strong>Der Kopf schneidet durch</strong> – der Damm ist stark gespannt. Jetzt den Durchtritt kontrollieren!'
            : 'Wehenpause: Der Kopf bleibt jetzt in der Scheidenöffnung stehen.';
    }
    if (!z.kindGeboren) {
        if (!z.gedreht) return 'Der Kopf ist geboren, das Gesicht zeigt nach hinten zum Damm. Mit der nächsten Wehe dreht er sich zur Seite.';
        if (!z.vorne) return 'Der Kopf hat sich zur Seite gedreht. Die Schultern stehen noch im Becken.';
        return 'Die vordere Schulter ist geboren (bis zur Oberarmmitte).';
    }
    return '';
}

function zeichneLage() {
    const el = document.getElementById('gf-lage');
    if (!el) return;
    if (!z.kindGeboren) {
        const zyk = inWehe() ? `Wehe · noch ${Math.ceil(WEHE_S - z.zyklus)} s` : `Pause · nächste Wehe in ${Math.ceil(WEHE_S + PAUSE_S - z.zyklus)} s`;
        const fort = Math.min(100, z.fortschritt);
        el.innerHTML = `<div class="gf-karte">
            <h3>Wehen und Geburtsfortschritt</h3>
            <div class="gf-zeile"><span class="gf-wehe ${inWehe() ? 'gf-ja' : ''}">${zyk}</span><span>Wehe ${z.weheNr}</span></div>
            ${kurveSvg()}
            <div class="gf-zeile"><span>${z.kopfGeboren ? 'Kopf geboren' : 'Kopf tritt tiefer'}</span><span>${z.kopfGeboren ? '100' : Math.round(fort)} %</span></div>
            <div class="gf-balken"><i style="width:${z.kopfGeboren ? 100 : fort}%"></i><b style="left:${KRONE}%"></b></div>
            <div class="gf-notiz">Orange Linie: ab hier schneidet der Kopf durch.</div>
            <div class="gf-sehen" id="gf-sehen">${sehenText()}</div>
          </div>`;
        return;
    }
    const s = nbSek();
    const k = kindStatus(s), m = mutterStatus(s);
    el.innerHTML = `<div class="gf-karte">
        <div class="gf-zeile"><span>Zeit seit der Geburt</span><span>${z.uhrzeit ? 'Geburtszeit ' + z.uhrzeit + ' Uhr' : 'Geburtszeit nicht notiert'}</span></div>
        <div class="gf-uhr">${mmss(s)}</div>
        <div class="gf-notiz">Zeitraffer: Die Uhr läuft dreimal so schnell.</div>
      </div>
      <div class="gf-karte" style="margin-top:10px">
        <h3>👶 Kind</h3>
        <div class="gf-sehen" style="margin-top:0">${k.text}</div>
        <div class="gf-werte">${k.werte}</div>
      </div>
      <div class="gf-karte" style="margin-top:10px">
        <h3>🤱 Mutter</h3>
        <div class="gf-sehen" style="margin-top:0">${m}</div>
      </div>`;
}

function kindStatus(s) {
    const n = z.nb;
    const schreit = n.schreitAb !== null && s >= n.schreitAb;
    let text = schreit ? 'Atmet regelmäßig und schreit kräftig.' : 'Schlaff, atmet nur unregelmäßig, schreit nicht.';
    text += n.trocken === null ? ' Noch nass von Fruchtwasser.' : n.warm === null ? ' Abgetrocknet, liegt aber noch ohne warmes Tuch.' : ' Abgetrocknet, warm eingewickelt, Mütze auf.';
    if (n.kalt && n.warm === null) text += ' <span class="gf-p-warn">Die Haut fühlt sich kühl an.</span>';
    text += n.angelegt !== null ? ' Liegt Haut an Haut bei der Mutter.' : '';
    text += n.abgenabelt ? ' Abgenabelt.' : ' Noch nicht abgenabelt.';
    let werte = '';
    if (n.spo2Ab !== null) werte += `<span>SpO₂ rechte Hand</span><span>${spo2Wert(s)}</span><span>Herzfrequenz</span><span>${schreit ? 140 : 110}/min</span>`;
    return { text, werte };
}
function spo2Wert(s) {
    if (s - z.nb.spo2Ab < 30 || s < 60) return 'Messung baut sich auf …';
    const pkt = [[60, 62], [120, 70], [300, 88], [600, 94], [900, 96]];
    let v = 96;
    for (let i = 0; i < pkt.length - 1; i++) {
        const [a, va] = pkt[i], [b, vb] = pkt[i + 1];
        if (s >= a && s <= b) { v = va + (vb - va) * (s - a) / (b - a); break; }
    }
    return `${Math.round(v)} %`;
}
function blutMl(s) {
    let ml = 150 + Math.min(150, s * 0.4);
    const m = z.m;
    if (m.atonieAb !== null && s > m.atonieAb) {
        const bis = m.behandelt !== null ? Math.min(s, m.behandelt + 30) : s;
        ml += Math.max(0, bis - m.atonieAb) * 2.5;
    }
    return Math.round(ml / 50) * 50;
}
function atonieAktiv(s) { return z.m.atonieAb !== null && s >= z.m.atonieAb && z.m.behandelt === null; }
function mutterStatus(s) {
    const m = z.m;
    let t = 'Erschöpft, aber erleichtert.';
    if (atonieAktiv(s) && s > m.atonieAb + 30) t = '<span class="gf-p-warn">Auf der Unterlage breitet sich Blut aus. Die Frau wird blass.</span>';
    if (m.behandelt !== null) t += ' Gebärmutter wird von außen gehalten.';
    if (m.plazentaGeboren) t += m.plazenta ? ' Plazenta im Beutel gesichert.' : ' Die Plazenta ist geboren und liegt auf der Unterlage.';
    return t;
}

// ------------------------------------------------------------------ Knöpfe je Phase
function knopf(id, label, o = {}) {
    const cls = ['gf-btn'];
    if (o.erledigt) cls.push('gf-erledigt');
    if (o.gewaehlt) cls.push('gf-gewaehlt');
    if (o.haupt) cls.push('gf-haupt');
    if (o.leise) cls.push('gf-leise');
    if (o.halten) cls.push('gf-halten');
    if (o.halten && z.halten === o.halten) cls.push('gf-gedrueckt');
    const attr = o.halten ? `data-halten="${o.halten}"` : `data-a="${id}"`;
    const laeuft = z.laeuft && z.laeuft.id === id;
    const dis = (o.aus || (z.laeuft && !o.halten && !laeuft)) ? 'disabled' : '';
    return `<button type="button" class="${cls.join(' ')}" ${attr} ${dis}>${o.erledigt ? '✓ ' : ''}${label}${laeuft ? ' …' : ''}${o.klein ? `<small>${o.klein}</small>` : ''}</button>`;
}
function gruppe(titel, knoepfe) { return `<div class="gf-gruppe">${titel ? `<h4>${titel}</h4>` : ''}<div class="gf-knoepfe">${knoepfe.join('')}</div></div>`; }

function zeichneAktionen() {
    const el = document.getElementById('gf-aktionen');
    if (!el) return;
    if (z.frage) { el.innerHTML = z.frage; return; }
    if (z.form === 'apgar') { el.innerHTML = apgarForm(); return; }
    if (z.form === 'abnabeln') { el.innerHTML = abnabelForm(); return; }
    let h = '';
    if (z.phase === 1) {
        h += gruppe('Lage beurteilen', [
            knopf('ansehen', 'Von außen nachsehen', { erledigt: z.schritte.has('kopf_angesehen'), klein: 'am besten in der Wehe' }),
            knopf('wehen', 'Wehen beobachten (Abstand, Dauer)', { erledigt: z.schritte.has('wehen') }),
            knopf('mutterpass', 'Mutterpass ansehen', { erledigt: z.schritte.has('mutterpass') }),
            knopf('tasten', 'Vaginal tasten, wie weit der Muttermund ist')
        ]);
        h += gruppe('Entscheidung', [
            knopf('vorOrt', 'Die Geburt findet hier statt – vorbereiten', { haupt: true }),
            knopf('transport', 'Sofort in die Klinik fahren')
        ]);
        h += `<div class="gf-fuss">${knopf('parken', 'Zurück zum Einsatz (z. B. nachfordern)', { leise: true, klein: 'Die Wehen gehen weiter.' })}</div>`;
    } else if (z.phase === 2) {
        const p = z.prep;
        const liste = [
            knopf('raum', 'Raum warm machen: Fenster zu, Heizung hoch', { erledigt: p.raum, klein: 'Ziel etwa 25 °C, keine Zugluft' }),
            knopf('ruhe', 'Ruhe, Licht und Intimsphäre schaffen', { erledigt: p.ruhe, klein: 'Angehörige einbinden' }),
            knopf('unterlage', 'Saubere Unterlage unter das Becken', { erledigt: p.unterlage }),
            knopf('tuecher', 'Tücher anwärmen und bereitlegen, Mütze', { erledigt: p.tuecher }),
            knopf('besteck', 'Abnabelungsbesteck bereitlegen', { erledigt: p.besteck, klein: '2 sterile Klemmen, sterile Schere' }),
            knopf('nbmat', 'Material für das Neugeborene bereitlegen', { erledigt: p.nbmat, klein: 'Beatmungsbeutel mit Maske, Stethoskop' })
        ];
        if (!istRs()) liste.push(knopf('iv', 'i.v.-Zugang bei der Mutter legen', { erledigt: p.iv }));
        h += gruppe('Vorbereiten (die Wehen laufen weiter)', liste);
        h += gruppe('Lagerung der Gebärenden', LAGEN.map(l => knopf('lage_' + l.id, l.label, { gewaehlt: z.lage === l.id })));
        h += `<div class="gf-fuss">${knopf('parken', 'Zurück zum Einsatz', { leise: true, klein: 'Die Wehen gehen weiter.' })}${knopf('bereit', 'Bereit – Geburt begleiten', { haupt: true })}</div>`;
    } else if (z.phase === 3) {
        if (!z.kopfGeboren) {
            h += gruppe('Mutter anleiten', [
                knopf('pressen', 'Zum Pressen anleiten', { klein: 'Kinn auf die Brust, Beine heranziehen' }),
                knopf('atmen', 'Ruhig atmen lassen', { klein: 'in der Wehenpause' })
            ]);
            h += gruppe('Durchtritt des Kopfes (gedrückt halten, solange die Wehe läuft)', [
                knopf(null, '✋ Dammschutz: Hand mit Kompresse an den Damm, Kopf bremsen', { halten: 'damm' }),
                knopf(null, '✋ Kopf nur führen, ohne Dammschutz', { halten: 'fuehr' })
            ]);
            h += gruppe('', [knopf('ziehen', 'Am Kopf des Kindes ziehen')]);
        } else {
            h += gruppe('Nach der Geburt des Kopfes', [
                knopf('nabel', 'Hals auf Nabelschnur abtasten', { erledigt: z.nabelGeprueft }),
                knopf('nabel_loesen', 'Nabelschnur über den Kopf streifen', { erledigt: z.nabelGeloest, aus: !z.nabelGefunden || z.nabelGeloest })
            ]);
            h += gruppe('Schultern entwickeln (mit der Wehe)', [
                knopf('senken', 'Kopf ohne Zug senken', { klein: 'vordere Schulter', erledigt: z.vorne && z.vorneWie === 'senken' }),
                knopf('abwarten', 'Abwarten, bis die vordere Schulter kommt', { klein: 'bis zur Oberarmmitte', erledigt: z.vorne && z.vorneWie === 'abwarten', gewaehlt: z.wartet && !z.vorne }),
                knopf('heben', 'Kopf ohne Zug anheben', { klein: 'hintere Schulter' }),
                knopf('ziehen', 'Am Kopf des Kindes ziehen')
            ]);
        }
    } else {
        const s = nbSek();
        const n = z.nb, m = z.m;
        const kind = [
            knopf('uhrzeit', 'Geburtszeit notieren', { erledigt: !!z.uhrzeit }),
            knopf('trocknen', 'Abtrocknen und stimulieren', { erledigt: n.trocken !== null, klein: 'Rücken und Fußsohlen reiben' }),
            knopf('einwickeln', 'In warme Tücher wickeln, Mütze auf', { erledigt: n.warm !== null }),
            knopf('beurteilen', 'Atmung, Herzfrequenz, Muskeltonus prüfen'),
            knopf('apgar', 'APGAR erheben', { erledigt: !!n.apgar[1], klein: ['1', '5', '10'].filter(x => n.apgar[x]).map(x => x + ' min ✓').join(' · ') || 'nach 1, 5 und 10 Minuten' }),
            knopf('abnabeln', 'Abnabeln', { erledigt: !!n.abgenabelt }),
            knopf('anlegen', 'Kind der Mutter auf die Brust legen', { erledigt: n.angelegt !== null, klein: 'Haut an Haut' }),
            knopf('absaugen', 'Mund und Nase absaugen')
        ];
        if (!istRs()) {
            kind.splice(4, 0, knopf('spo2', 'SpO₂-Sensor an die rechte Hand', { erledigt: n.spo2Ab !== null }));
            kind.splice(5, 0, knopf('spo2_fuss', 'SpO₂-Sensor an einen Fuß'));
        }
        const mutter = [
            knopf('fundus', 'Gebärmutter von außen tasten', { erledigt: m.fundus }),
            knopf('blutung', 'Blutung ansehen (Unterlage)', { erledigt: m.blutungGesehen }),
            knopf('anreiben', 'Gebärmutter halten und anreiben', { erledigt: m.behandelt !== null }),
            knopf('oxytocin', istRs() ? 'Notarzt über die Blutung informieren' : 'Oxytocin veranlassen', { erledigt: m.oxytocin }),
            knopf('fritsch', 'Vorlage, Beine übereinander (Fritsch)', { erledigt: m.fritsch }),
            knopf('plazenta', m.plazentaGeboren ? 'Plazenta in einem Beutel sichern' : 'Nachgeburt nicht abwarten, Transport vorbereiten', { erledigt: m.plazenta }),
            knopf('plazenta_zug', 'Plazenta durch Zug an der Nabelschnur holen')
        ];
        h += `<div class="gf-spalten">${gruppe('Neugeborenes', kind)}${gruppe('Mutter', mutter)}</div>`;
        const ziel = [300, 600].find(x => x > s + 20);
        const fuss = [];
        if (ziel && s >= 70 && n.abgenabelt) fuss.push(knopf('vorspulen', `⏩ Zeitsprung zur ${ziel / 60}. Minute`, { leise: true }));
        fuss.push(knopf('abschliessen', 'Geburt abschließen – zurück zum Einsatz', { haupt: true }));
        h += `<div class="gf-fuss">${fuss.join('')}</div>`;
    }
    el.innerHTML = h;
}

function apgarForm() {
    const m = z.formMinute;
    const soll = apgarSoll(m);
    const beob = APGAR_ZEILEN.map((r, i) => r.text[soll[i]]).join(' ');
    const e = z.formWerte || {};
    const zeilen = APGAR_ZEILEN.map(r => `<span>${r.label}</span><div class="gf-punkte">${[0, 1, 2].map(v =>
        `<button type="button" class="gf-btn ${e[r.id] === v ? 'gf-gewaehlt' : ''}" data-a="ap_${r.id}_${v}">${v}</button>`).join('')}</div>`).join('');
    const voll = APGAR_ZEILEN.every(r => e[r.id] !== undefined);
    return `<div class="gf-form">
        <h3 style="margin:0 0 8px">APGAR nach ${m} Minute${m > 1 ? 'n' : ''}</h3>
        <p>${beob}</p>
        <div class="gf-apgar">${zeilen}</div>
        <div class="gf-fuss"><button type="button" class="gf-btn gf-leise" data-a="form_zu">Abbrechen</button>
        <button type="button" class="gf-btn gf-haupt" data-a="apgar_ok" ${voll ? '' : 'disabled'}>Eintragen</button></div></div>`;
}
function abnabelForm() {
    const e = z.formWerte || {};
    const cm = [['10', 'ca. 10 cm vom Nabel'], ['1520', 'ca. 15–20 cm vom Nabel'], ['30', 'ca. 30 cm vom Nabel']];
    const kl = [['3', 'ca. 3 cm'], ['5', 'ca. 5 cm']];
    return `<div class="gf-form">
        <h3 style="margin:0 0 8px">Abnabeln</h3>
        <p>Zwei sterile Klemmen setzen und dazwischen mit der sterilen Schere durchtrennen. Das Kind ist jetzt ${mmss(nbSek())} alt.</p>
        <div class="gf-gruppe"><h4>Erste Klemme</h4><div class="gf-knoepfe">${cm.map(([v, l]) => `<button type="button" class="gf-btn ${e.cm === v ? 'gf-gewaehlt' : ''}" data-a="ab_cm_${v}">${l}</button>`).join('')}</div></div>
        <div class="gf-gruppe" style="margin-top:8px"><h4>Abstand der zweiten Klemme</h4><div class="gf-knoepfe">${kl.map(([v, l]) => `<button type="button" class="gf-btn ${e.kl === v ? 'gf-gewaehlt' : ''}" data-a="ab_kl_${v}">${l}</button>`).join('')}</div></div>
        <div class="gf-fuss" style="margin-top:10px"><button type="button" class="gf-btn gf-leise" data-a="form_zu">Abbrechen</button>
        <button type="button" class="gf-btn gf-haupt" data-a="abnabeln_ok" ${e.cm && e.kl ? '' : 'disabled'}>Klemmen setzen und durchtrennen</button></div></div>`;
}

function zeichneAlles() { zeichneSchritte(); zeichneLage(); zeichneAktionen(); zeichneProtokoll(); }

// ------------------------------------------------------------------ Halten (Dammschutz/Führung)
function haltenStart(ev) {
    const b = ev.target.closest && ev.target.closest('[data-halten]');
    if (!b || b.disabled) return;
    ev.preventDefault();
    try { b.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
    setzeHalten(b.dataset.halten);
}
function haltenEnde() { if (z && z.halten) setzeHalten(null); }
function setzeHalten(was) {
    if (!z || z.phase !== 3 || z.kopfGeboren) { if (z) z.halten = null; return; }
    if (z.halten === was) return;
    z.halten = was;
    if (was && z.fortschritt < KRONE - 15 && !z.haltenFrueh && (z.haltenFrueh = true)) log(was === 'damm' ? 'Hand am Damm – der Kopf schneidet aber noch nicht durch.' : 'Hand am Kopf – der Kopf schneidet aber noch nicht durch.', 'info');
    document.querySelectorAll('#gf-overlay [data-halten]').forEach(b => b.classList.toggle('gf-gedrueckt', b.dataset.halten === z.halten));
}

// ------------------------------------------------------------------ Klicks
function klick(ev) {
    const b = ev.target.closest && ev.target.closest('[data-a]');
    if (!b || b.disabled || !z) return;
    aktion(b.dataset.a);
}

const PREP_TEXT = {
    raum: 'Fenster geschlossen, Heizung hochgedreht – der Raum wird warm.',
    ruhe: 'Licht an, Fernseher aus, der Partner hält die Hand der Frau. Ihr sprecht ruhig.',
    unterlage: 'Saubere Unterlage unter das Becken gelegt.',
    tuecher: 'Tücher liegen auf der Heizung, Mütze bereit.',
    besteck: 'Abnabelungsbesteck liegt bereit: 2 sterile Nabelklemmen, sterile Schere.',
    nbmat: 'Beatmungsbeutel mit Neugeborenen-Maske und Stethoskop liegen bereit.',
    iv: 'i.v.-Zugang am Unterarm gelegt.'
};

function aktion(a) {
    const s = nbSek();
    // ---------- Formulare
    if (a === 'form_zu') { z.form = null; z.formWerte = null; zeichneAktionen(); return; }
    if (a.startsWith('ap_')) { const [, id, v] = a.split('_'); z.formWerte[id] = +v; zeichneAktionen(); return; }
    if (a === 'apgar_ok') return apgarEintragen();
    if (a.startsWith('ab_cm_')) { z.formWerte.cm = a.slice(6); zeichneAktionen(); return; }
    if (a.startsWith('ab_kl_')) { z.formWerte.kl = a.slice(6); zeichneAktionen(); return; }
    if (a === 'abnabeln_ok') return abnabelnEintragen();
    if (a === 'frage_zu') { z.frage = null; zeichneAktionen(); return; }
    if (a === 'frage_ende') { z.frage = null; return beenden(); }
    if (a === 'parken') return parken();

    // ---------- Phase 1
    if (a === 'ansehen') {
        if (inWehe() || z.fortschritt >= KRONE) {
            schritt('kopf_angesehen');
            log('In der Wehe ist der Kopf des Kindes in der Scheidenöffnung zu sehen, der After klafft. Fruchtwasser klar, keine auffällige Blutung.', 'ok');
        } else log('In der Wehenpause ist in der Scheidenöffnung nichts zu sehen. In der nächsten Wehe noch einmal nachsehen.', 'info');
    } else if (a === 'wehen') {
        schritt('wehen');
        log('Presswehen etwa alle 2 Minuten, jede knapp eine Minute lang, mit starkem Pressdrang.', 'info');
    } else if (a === 'mutterpass') {
        schritt('mutterpass');
        log(esc(opt.mutterpass || 'Mutterpass: Schädellage, Schwangerschaft ohne Risiken, keine Placenta praevia.'), 'info');
    } else if (a === 'tasten') {
        schritt('vaginal');
        log('⛔ Keine vaginale Untersuchung durch den Rettungsdienst: „Die Notfallgeburt wird gesehen und nicht getastet“ (BPR). Sie kann eine schwere Blutung auslösen.', 'fehler');
    } else if (a === 'vorOrt' || a === 'transport') {
        if (!z.schritte.has('kopf_angesehen')) { log('Erst nachsehen, ob der Kopf des Kindes schon sichtbar ist – davon hängt die Entscheidung ab.', 'warn'); }
        else if (a === 'vorOrt') { log('Entscheidung: Die Geburt findet hier statt (Kopf sichtbar, Presswehen).', 'ok'); zuPhase(2); return; }
        else {
            fehler('transport', 'SZENE-Fehler: Mit sichtbarem Kopf zum Transport aufgebrochen – die Geburt findet dann vor Ort statt, möglichst in der Wohnung.', 20, 'SZENE');
            log('Auf dem Weg zur Trage kommt die nächste Presswehe – die Frau kann nicht mehr gehen. Die Geburt findet jetzt hier statt, mit wenig Zeit zur Vorbereitung.', 'fehler');
            z.fortschritt = Math.max(z.fortschritt, 52);
            zuPhase(2); return;
        }
    }
    // ---------- Phase 2
    else if (PREP_TEXT[a] && z.phase === 2) {
        if (z.prep[a]) return;
        z.laeuft = { id: a, bis: z.t + SCHRITT_S };
    } else if (a.startsWith('lage_')) {
        lagerungWaehlen(a.slice(5));
    } else if (a === 'bereit') {
        const fehlt = vorbereitungFehlt();
        log(fehlt.length ? `Ihr geht in Position. Noch nicht vorbereitet: ${fehlt.join(', ')}.` : 'Alles liegt bereit. Ihr geht in Position.', fehlt.length ? 'warn' : 'ok');
        zuPhase(3); return;
    }
    // ---------- Phase 3
    else if (a === 'pressen') {
        if (inWehe()) {
            if (!z.pressDieseWehe) { z.pressDieseWehe = true; z.pressAnleitungen++; schritt('mitpressen'); ton('presswehe'); }
            log('„Kinn auf die Brust, Beine heranziehen – und pressen!“ Die Frau presst kräftig mit.', 'ok');
        } else {
            z.pressInPause++;
            log('Wehenpause: Jetzt nicht pressen lassen – das kostet nur Kraft. Ruhig durchatmen lassen, mit der nächsten Wehe wieder pressen.', 'warn');
        }
    } else if (a === 'atmen') {
        log(inWehe() ? 'In der Wehe lieber aktiv mitpressen lassen.' : 'Ruhig ein- und ausatmen – die Frau sammelt Kraft für die nächste Wehe.', inWehe() ? 'info' : 'ok');
    } else if (a === 'ziehen') {
        schritt('gezogen');
        log('🛑 Niemals am Kind ziehen – Gefahr schwerer Verletzungen von Halswirbelsäule und Nerven des Neugeborenen. Kopf nur führen, ohne Zug.', 'fehler');
    } else if (a === 'nabel') {
        if (z.vorne) { log('Die Schultern sind schon geboren – für die Prüfung auf eine Umschlingung ist es zu spät.', 'warn'); }
        else {
            z.nabelGeprueft = true; schritt('nabel');
            if (z.var.umschlingung) { z.nabelGefunden = true; log('Du tastest eine Nabelschnur, die locker um den Hals liegt.', 'warn'); }
            else log('Keine Nabelschnur um den Hals.', 'ok');
        }
    } else if (a === 'nabel_loesen') {
        z.nabelGeloest = true;
        log('Die Schlinge vorsichtig über den Kopf gestreift – der Hals ist frei.', 'ok');
    } else if (a === 'senken' || a === 'abwarten' || a === 'heben') {
        schulter(a);
    }
    // ---------- Phase 4/5
    else if (a === 'uhrzeit') {
        const d = new Date();
        z.uhrzeit = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        schritt('uhrzeit');
        log(`Geburtszeit notiert: ${z.uhrzeit} Uhr.`, 'ok');
    } else if (a === 'trocknen') {
        if (z.nb.trocken !== null) return;
        z.nb.trocken = s;
        if (z.nb.schreitAb === null) {
            z.nb.schreitAb = s + 8;
            if (s > 45) fehler('reize', 'B-Fehler: Das Kind atmete zunächst nur unregelmäßig – Abtrocknen und Stimulieren kamen zu spät.', 10, 'B');
        }
        log('Abgetrocknet (Käseschmiere belassen), nasse Tücher weg, Rücken und Fußsohlen gerieben.', 'ok');
    } else if (a === 'einwickeln') {
        if (z.nb.trocken === null) { log('Erst abtrocknen – nasse Haut kühlt auch unter einem Tuch aus.', 'warn'); return; }
        if (z.nb.warm !== null) return;
        z.nb.warm = s;
        if (s > 90) fehler('kalt', 'E-Fehler: Neugeborenes zu spät warm eingewickelt (Auskühlung).', 15, 'E');
        log('In warme Tücher gewickelt, Mütze auf – über den Kopf geht die meiste Wärme verloren.', 'ok');
    } else if (a === 'beurteilen') {
        const k = kindStatus(s);
        const schreit = z.nb.schreitAb !== null && s >= z.nb.schreitAb;
        log(schreit ? 'Atmet regelmäßig, schreit kräftig, Herzfrequenz etwa 140/min, bewegt Arme und Beine.' : 'Atmet nur unregelmäßig, schreit nicht, Herzfrequenz etwa 110/min, Arme und Beine schlaff. Abtrocknen und stimulieren!', schreit ? 'info' : 'warn');
        void k;
    } else if (a === 'spo2') {
        if (z.nb.spo2Ab !== null) return;
        z.nb.spo2Ab = s; schritt('spo2');
        log('SpO₂-Sensor an der rechten Hand (präduktal). ' + (regel.spo2 || SPO2_BPR), 'ok');
    } else if (a === 'spo2_fuss') {
        hinweis('spo2_fuss', 'SpO₂ beim Neugeborenen an der rechten Hand messen (präduktal) – nicht am Fuß.');
        log('Am Fuß misst du hinter dem Ductus arteriosus – die Werte sind dort zu niedrig. Beim Neugeborenen an der rechten Hand messen.', 'warn');
    } else if (a === 'apgar') {
        apgarOeffnen(s);
    } else if (a === 'abnabeln') {
        if (z.nb.abgenabelt) { log('Bereits abgenabelt.', 'info'); return; }
        z.form = 'abnabeln'; z.formWerte = {};
    } else if (a === 'anlegen') {
        if (z.nb.angelegt !== null) return;
        z.nb.angelegt = s; schritt('angelegt');
        log('Kind Haut an Haut auf die Brust der Mutter gelegt und zugedeckt. Das Anlegen fördert die Kontraktion der Gebärmutter.', 'ok');
    } else if (a === 'absaugen') {
        z.nb.abgesaugt = true; schritt('abgesaugt');
        fehler('absaugen', 'A-Fehler: Neugeborenes routinemäßig abgesaugt – nicht empfohlen (Vagusreiz, die Herzfrequenz kann sinken).', 10, 'A');
        log('Routinemäßiges Absaugen ist nicht nötig und kann über einen Vagusreiz die Herzfrequenz senken. Erst abtrocknen und stimulieren.', 'fehler');
    } else if (a === 'fundus') {
        z.m.fundus = true; schritt('fundus');
        log(atonieAktiv(s) ? 'Die Gebärmutter ist weich und schlecht abgrenzbar, sie steht über dem Nabel.' : 'Die Gebärmutter ist fest, der Oberrand steht etwa in Nabelhöhe.', atonieAktiv(s) ? 'warn' : 'ok');
    } else if (a === 'blutung') {
        z.m.blutungGesehen = true; schritt('blutung');
        const ml = blutMl(s);
        const viel = ml >= 500 || (atonieAktiv(s) && ml >= 300);
        log(`Blutverlust bisher etwa ${ml} ml${viel ? ' – verstärkte Blutung nach der Geburt!' : ' – im normalen Rahmen (bis etwa 500 ml).'}`, viel ? 'warn' : 'info');
    } else if (a === 'anreiben') {
        if (atonieAktiv(s)) {
            z.m.behandelt = s;
            log('Gebärmutter von außen umfasst, gehalten und angerieben – sie wird unter der Hand wieder fester, die Blutung lässt nach.', 'ok');
        } else log('Die Gebärmutter ist fest – Anreiben ist im Moment nicht nötig. Weiter regelmäßig tasten.', 'info');
    } else if (a === 'oxytocin') {
        z.m.oxytocin = true;
        log(istRs() ? 'Du informierst den Notarzt über die Blutung – Medikamente gibt der Notarzt.'
            : opt.land === 'Bayern' ? 'In Bayern darf der Notfallsanitäter Oxytocin 3 IE i.v. bei kritischer postpartaler Blutung geben – über die Medikamente; sonst gibt es der Notarzt.'
            : opt.land === 'Berlin' ? 'In Berlin gibt Oxytocin 5 IE i.v. bei schwerer postpartaler Blutung der Notarzt (SOP V 37). Notfallsanitäter: Tranexamsäure 1.000 mg als Kurzinfusion (SOP V 18) – über die Medikamente.'
            : 'Oxytocin 3–5 IE i.v. gibt der Notarzt (BPR: aktive Leitung der Nachgeburtsperiode).', 'info');
    } else if (a === 'fritsch') {
        z.m.fritsch = true;
        log('Vorlage zwischen die Beine gelegt, Beine übereinandergeschlagen (Fritsch-Lagerung) – so lässt sich die Blutung abschätzen.', 'ok');
    } else if (a === 'plazenta') {
        z.m.plazenta = true; schritt('plazenta');
        log(z.m.plazentaGeboren ? 'Plazenta in einem Beutel gesichert – sie kommt mit in die Klinik und wird dort auf Vollständigkeit geprüft.'
            : 'Die Nachgeburt wird nicht abgewartet. Kommt sie unterwegs, wird sie in einem Beutel mit in die Klinik genommen.', 'ok');
    } else if (a === 'plazenta_zug') {
        fehler('nabelschnurzug', 'C-Fehler: An der Nabelschnur gezogen, um die Plazenta zu holen – nicht an der Nabelschnur ziehen, die Nachgeburt wird nicht abgewartet.', 15, 'C');
        log('🛑 Nicht an der Nabelschnur ziehen – sie kann abreißen, und es kann stark bluten. Die Nachgeburt wird nicht abgewartet.', 'fehler');
    } else if (a === 'vorspulen') {
        const ziel = [300, 600].find(x => x > s + 20);
        if (ziel) { z.vorspul += ziel - 5 - s; log(`⏩ Zeitsprung: Das Kind ist jetzt ${mmss(ziel - 5)} alt.`, 'info'); takt1(0); }
    } else if (a === 'abschliessen') {
        const offen = offeneSchritte();
        if (offen.length) {
            z.frage = `<div class="gf-form"><h3 style="margin:0 0 8px">Geburt wirklich abschließen?</h3>
              <p>Noch offen: ${offen.join(', ')}.</p>
              <div class="gf-fuss"><button type="button" class="gf-btn gf-leise" data-a="frage_ende">Trotzdem abschließen</button>
              <button type="button" class="gf-btn gf-haupt" data-a="frage_zu">Weiter versorgen</button></div></div>`;
        } else return beenden();
    }
    zeichneAlles();
}

function vorbereitungFehlt() {
    const n = { raum: 'warmer Raum', tuecher: 'warme Tücher', besteck: 'Abnabelungsbesteck' };
    return Object.keys(n).filter(k => !z.prep[k]).map(k => n[k]);
}

function lagerungWaehlen(id) {
    z.lage = id;
    if (id === 'flach') {
        fehler('flach', 'C-Fehler: Gebärende flach auf den Rücken gelegt – kein Platz für die Geburt, und die Gebärmutter drückt auf die untere Hohlvene.', 10, 'C');
        log('⛔ Flach auf dem Rücken mit gestreckten Beinen ist kein Platz für die Geburt, und die Gebärmutter drückt auf die untere Hohlvene.', 'fehler');
        return;
    }
    if (regel.lage.includes(id)) log(`Lagerung: ${LAGE_NAME[id]} – passt (${esc(regel.name)}: ${esc(regel.lageText)}).`, 'ok');
    else {
        hinweis('lage', `Lagerung: ${regel.name} nennt „${regel.lageText}“ (du hast ${LAGE_NAME[id]} gewählt).`);
        log(`Lagerung: ${LAGE_NAME[id]}. ${esc(regel.name)} nennt dafür: ${esc(regel.lageText)}.`, 'info');
    }
}

function schulter(a) {
    if (!z.kopfGeboren || z.kindGeboren) return;
    if (!z.gedreht && a === 'abwarten') {
        z.wartet = true;
        log('Du wartest ab – mit der nächsten Wehe dreht sich der Kopf zur Seite.', 'info');
        return;
    }
    if (!z.gedreht) {
        hinweis('drehung', 'Nach der Geburt des Kopfes erst die spontane Drehung abwarten, dann die Schultern entwickeln.');
        log('Erst die Drehung des Kopfes abwarten – sie kommt mit der nächsten Wehe.', 'warn');
        return;
    }
    if (a === 'abwarten') {
        if (z.vorne) { log('Die vordere Schulter ist schon da – jetzt die hintere entwickeln.', 'info'); return; }
        z.wartet = true;
        log('Du hältst die Hände am Kopf und wartest mit der nächsten Wehe ab.', 'info');
        return;
    }
    if (!inWehe()) { log('Wehenpause – mit der nächsten Wehe weitermachen.', 'info'); return; }
    if (a === 'senken') {
        if (z.vorne) { log('Die vordere Schulter ist schon geboren – jetzt den Kopf anheben.', 'info'); return; }
        vordereSchulter('senken');
    } else {
        if (!z.vorne) {
            fehler('reihenfolge', 'Therapie-Fehler: Kopf angehoben, bevor die vordere Schulter geboren war – erst die vordere, dann die hintere Schulter.', 5, L('THERAPIE', 'E'));
            log('Erst die vordere Schulter: Der Kopf lässt sich nicht anheben, die vordere Schulter hängt noch hinter dem Schambein.', 'fehler');
            return;
        }
        kindGeboren('heben');
    }
}

function nabelBeiSchulter() {
    if (!z.var.umschlingung || z.nabelGeloest) return;
    if (z.nabelGefunden) {
        fehler('nabel_offen', 'Therapie-Fehler: Nabelschnur um den Hals ertastet, aber nicht über den Kopf gestreift, bevor die Schultern kamen.', 10, L('THERAPIE', 'E'));
        log('Die Schultern kommen, die Nabelschnur liegt noch um den Hals – sie spannt sich.', 'fehler');
    } else if (regel.nabelPruefen) {
        fehler('nabel', `Therapie-Fehler: Hals nicht auf eine Nabelschnur geprüft – sie lag locker um den Hals (${regel.name}: Umschlingung nach der Geburt des Kopfes ausschließen).`, 10, L('THERAPIE', 'E'));
        log('Beim Durchtritt der Schultern zeigt sich: Die Nabelschnur lag locker um den Hals.', 'fehler');
    } else {
        hinweis('nabel', 'Nach der Geburt des Kopfes den Hals auf eine Nabelschnur abtasten und eine lockere Schlinge über den Kopf streifen (Lektion; Berlin, Schleswig-Holstein, Rheinland-Pfalz).');
        log('Beim Durchtritt der Schultern zeigt sich: Die Nabelschnur lag locker um den Hals. Abtasten hätte das vorher gezeigt.', 'warn');
    }
    z.nabelGeloest = true;
}

function vordereSchulter(wie) {
    nabelBeiSchulter();
    z.vorne = true; z.vorneWie = wie; z.wartet = false; z.drehWehe = z.weheNr;
    if (wie === 'senken') {
        if (regel.schulter === 'abwarten') hinweis('schulter', `${regel.name}: ${regel.schulterText}.`);
        log('Kopf ohne Zug gesenkt – die vordere Schulter tritt unter dem Schambein hervor.', 'ok');
    } else {
        if (regel.schulter === 'senken') hinweis('schulter', `${regel.name}: ${regel.schulterText}.`);
        log('Mit der Wehe tritt die vordere Schulter von selbst bis zur Oberarmmitte hervor.', 'ok');
    }
}

function kindGeboren(wie) {
    if (wie === 'heben') log('Kopf ohne Zug angehoben – die hintere Schulter wird geboren, der Körper folgt.', 'ok');
    else {
        hinweis('schulter_spontan', `Die Schultern kamen von selbst. ${regel.name}: ${regel.schulterText}.`);
        log('Mit der nächsten Wehe wird das Kind von selbst geboren.', 'info');
    }
    z.kindGeboren = true; z.geborenT = z.t; z.halten = null;
    const schreit = !z.var.reize;
    log(`👶 Das Kind ist geboren – ein ${esc(z.geschlecht)}. ${schreit ? 'Es schreit kräftig.' : 'Es ist schlaff, atmet nur unregelmäßig und schreit nicht.'}`, 'ok');
    if (schreit) ton('schrei');
    zuPhase(4);
}

function zuPhase(n) {
    z.phase = n; z.laeuft = null; z.form = null;
    if (n === 3 && z.fortschritt >= KRONE) log('Der Kopf schneidet durch – jetzt mit der Hand am Damm bzw. am Kopf kontrollieren!', 'warn');
    zeichneAlles();
}

// ------------------------------------------------------------------ APGAR und Abnabeln
function apgarSoll(m) {
    const n = z.nb;
    if (m === 1) {
        if (z.var.reize && !(n.schreitAb !== null && n.schreitAb <= 55)) return [1, 2, 1, 1, 1];
        return [1, 2, 2, 1, 2];
    }
    if (m === 5) return n.kalt ? [1, 2, 2, 1, 2] : [1, 2, 2, 2, 2];
    return n.kalt ? [1, 2, 2, 2, 2] : [2, 2, 2, 2, 2];
}
function apgarOeffnen(s) {
    const n = z.nb.apgar;
    const faellig = [1, 5, 10].find(m => !n[m] && s >= APGAR_FENSTER[m][0] && s <= APGAR_FENSTER[m][1]);
    if (faellig) { z.form = 'apgar'; z.formMinute = faellig; z.formWerte = {}; return; }
    if (s < APGAR_FENSTER[1][0]) { log(`Der erste APGAR-Wert wird 1 Minute nach der Geburt erhoben – noch etwa ${Math.ceil(60 - s)} s.`, 'info'); return; }
    const naechste = [5, 10].find(m => !n[m] && s < APGAR_FENSTER[m][0]);
    log(naechste ? `Der nächste APGAR-Wert ist nach ${naechste} Minuten dran (jetzt ${mmss(s)}).` : 'APGAR nach 1, 5 und 10 Minuten ist erledigt bzw. die Zeitpunkte sind vorbei.', 'info');
}
function apgarEintragen() {
    const m = z.formMinute, soll = apgarSoll(m), e = z.formWerte;
    const ein = APGAR_ZEILEN.map(r => e[r.id]);
    const sumE = ein.reduce((a, b) => a + b, 0), sumS = soll.reduce((a, b) => a + b, 0);
    z.nb.apgar[m] = { summe: sumE, soll: sumS };
    schritt('apgar');
    const falsch = APGAR_ZEILEN.filter((r, i) => ein[i] !== soll[i]);
    if (!falsch.length) log(`APGAR nach ${m} min: ${sumE} Punkte – richtig eingeschätzt${sumS >= 7 ? ' (7–10: unauffällig)' : ''}.`, 'ok');
    else {
        const det = APGAR_ZEILEN.map((r, i) => ein[i] !== soll[i] ? `${r.label.split(' ')[0]} ${soll[i]} statt ${ein[i]}` : null).filter(Boolean).join(', ');
        hinweis('apgar_' + m, `APGAR nach ${m} min: ${sumE} statt ${sumS} Punkte vergeben (${det}).`);
        log(`APGAR nach ${m} min: Du hast ${sumE} Punkte vergeben, richtig wären ${sumS} (${det}).`, 'warn');
    }
    z.form = null; z.formWerte = null;
    zeichneAlles();
}
function abnabelnEintragen() {
    const s = nbSek(), e = z.formWerte;
    const vital = z.nb.schreitAb !== null && s >= z.nb.schreitAb;
    z.nb.abgenabelt = { s, cm: e.cm, kl: e.kl };
    schritt('abgenabelt');
    const cmText = { 10: 'ca. 10 cm', 1520: 'ca. 15–20 cm', 30: 'ca. 30 cm' }[e.cm];
    log(`Abgenabelt nach ${mmss(s)}: erste Klemme ${cmText} vom Nabel, zweite ca. ${e.kl} cm weiter, dazwischen durchtrennt. Klemme am Kind auf Nachblutung kontrolliert.`, 'ok');
    if (!vital) log('Das Kind atmete noch nicht ausreichend – sofortiges Abnabeln ist hier richtig (nicht atmende Neugeborene werden sofort abgenabelt).', 'info');
    else if (s < 50) {
        fehler('abnabeln_frueh', `C-Fehler: Zu früh abgenabelt (nach ${Math.round(s)} s) – vitale Neugeborene erst nach etwa 1 Minute.`, 10, 'C');
        log('Zu früh: Ein vitales Neugeborenes wird erst nach etwa 1 Minute abgenabelt.', 'fehler');
    }
    const regelText = `${regel.name}: ${regel.abnabelText}`;
    if (e.cm === '30') { hinweis('abnabeln_cm', `Abnabeln: ${regelText}.`); log(`Zu weit vom Nabel. ${esc(regelText)}.`, 'warn'); }
    else if (!regel.abnabelCm.includes(e.cm)) {
        hinweis('abnabeln_cm', `Abnabeln: ${regelText}${e.cm === '10' ? ' (ca. 10 cm nennt Thüringen)' : ''}.`);
        log(`Abstand vom Nabel: ${esc(regelText)}.`, 'info');
    }
    if (regel.klemmen && !regel.klemmen.includes(+e.kl)) {
        hinweis('abnabeln_kl', `Klemmenabstand: ${regelText}.`);
        log(`Klemmenabstand: ${esc(regelText)}.`, 'info');
    }
    z.form = null; z.formWerte = null;
    zeichneAlles();
}

function offeneSchritte() {
    const n = z.nb, o = [];
    if (n.trocken === null || n.warm === null) o.push('Kind abtrocknen und warm einwickeln');
    if (!n.apgar[1]) o.push('APGAR');
    if (!n.abgenabelt) o.push('Abnabeln');
    if (n.angelegt === null) o.push('Kind anlegen');
    if (!z.m.fundus) o.push('Gebärmutter tasten');
    if (!z.m.plazenta) o.push('Plazenta (nicht abwarten bzw. sichern)');
    return o;
}

// ------------------------------------------------------------------ Takt
function takt1(dtReal) {
    const dt = dtReal * z.tempo;
    // Vorbereitung läuft
    if (z.laeuft && z.t + dt >= z.laeuft.bis) {
        const id = z.laeuft.id;
        z.laeuft = null;
        z.prep[id] = true;
        log(PREP_TEXT[id], 'ok');
        z.neu = true;
    }
    if (!z.kindGeboren) {
        // Wehen
        const vorher = inWehe();
        z.t += dt;
        z.zyklus += dt;
        if (z.zyklus >= WEHE_S + PAUSE_S) z.zyklus -= WEHE_S + PAUSE_S;
        const jetzt = inWehe();
        if (!vorher && jetzt) weheBeginn();
        if (vorher && !jetzt) z.pressDieseWehe = false;
        const v = jetzt ? Math.sin(Math.PI * z.zyklus / WEHE_S) : 0.04;
        z.kurve.push({ t: z.t, v });
        if (z.kurve.length > 400) z.kurve.splice(0, z.kurve.length - 400);
        if (!z.kopfGeboren) fortschrittRechnen(dt, jetzt);
    } else {
        z.t += dt;
        kindTakt();
    }
}

function weheBeginn() {
    z.weheNr++;
    if (z.phase <= 3 && !z.kopfGeboren) ton('wehe');
    if (z.kopfGeboren && !z.kindGeboren) {
        z.neu = true;
        if (!z.gedreht) { z.gedreht = true; z.drehWehe = z.weheNr; log('Mit der Wehe dreht sich der Kopf zur Seite – das Gesicht zeigt jetzt zum Oberschenkel der Mutter.', 'info'); }
        else if (!z.vorne && (z.wartet || z.weheNr - z.drehWehe >= 2)) { vordereSchulter('abwarten'); z.drehWehe = z.weheNr; }
        else if (z.vorne && z.weheNr - z.drehWehe >= 2) kindGeboren('spontan');
    }
}

function fortschrittRechnen(dt, wehe) {
    if (wehe) {
        let rate = z.phase < 3 ? 1 : 2;
        if (z.pressDieseWehe) rate = 4;
        if (z.fortschritt >= KRONE && z.phase === 3) {
            if (z.halten) {
                rate = Math.min(rate, 2.2);
                z.zeitKontrolle += dt;
                if (z.halten === 'damm') z.zeitDamm += dt; else z.zeitFuehr += dt;
            } else { rate *= 1.6; z.zeitUngebremst += dt; }
        }
        z.fortschritt += rate * dt;
    } else if (z.fortschritt < KRONE) {
        z.fortschritt = Math.max(25, z.fortschritt - dt);
    }
    if (z.phase < 3 && z.fortschritt >= KRONE) {
        log('Die Frau schreit: „Es kommt!“ – der Kopf schneidet durch. Jetzt musst du die Geburt begleiten.', 'warn');
        const fehlt = vorbereitungFehlt();
        if (fehlt.length) log(`Nicht vorbereitet: ${fehlt.join(', ')}.`, 'warn');
        zuPhase(3);
    }
    if (z.fortschritt >= 100) kopfGeboren();
}

function kopfGeboren() {
    z.kopfGeboren = true; z.halten = null;
    const ges = z.zeitKontrolle + z.zeitUngebremst;
    const technik = ges > 0 && z.zeitKontrolle / ges >= 0.5 ? (z.zeitDamm >= z.zeitFuehr ? 'damm' : 'fuehr') : 'keine';
    z.technik = technik;
    if (technik === 'damm') log('Mit Dammschutz gebremst – der Kopf wird langsam geboren.', 'ok');
    else if (technik === 'fuehr') log('Mit der Hand geführt – der Kopf wird geboren.', 'ok');
    else log('Der Kopf ist ungebremst herausgeschossen – der Damm ist eingerissen.', 'fehler');
    if (technik !== 'keine') schritt('kopf_kontrolliert');
    if (regel.kopf === 'dammschutz' && technik === 'fuehr') {
        fehler('kopf_gefuehrt', `Therapie-Fehler: Kopf nur geführt, nicht gebremst – ${regel.name}: ${regel.kopfText}.`, 10, L('THERAPIE', 'E'));
    } else if (regel.kopf === 'fuehrung' && technik === 'damm') {
        hinweis('kopf', `${regel.name}: ${regel.kopfText}.`);
    }
    if (technik === 'keine' && istRs()) fehler('kopf_ungebremst', 'E-Fehler: Kopf beim Durchtritt nicht mit der Hand gebremst bzw. geführt – er kam unkontrolliert.', 15, 'E');
    if (!z.pressAnleitungen) hinweis('pressen', 'Keine aktive Pressanleitung: In der Wehe mitpressen lassen (Kinn auf die Brust, Beine heranziehen), in der Pause durchatmen.');
    if (z.pressInPause >= 2) hinweis('pause', 'In der Wehenpause nicht pressen lassen – das kostet nur Kraft.');
    // Vorbereitung bewerten
    const fehlt = vorbereitungFehlt();
    if (!fehlt.length) schritt('vorbereitet');
    else log(`Der Kopf ist geboren – ${fehlt.join(', ')} fehlt noch!`, 'fehler');
    if (!z.prep.nbmat) hinweis('nbmat', 'Material für die Neugeborenen-Versorgung (Beatmungsbeutel mit Maske, Stethoskop) vor der Geburt bereitlegen.');
    if (regel.iv && !istRs() && !z.prep.iv) hinweis('iv', `${regel.name}: i.v.-Zugang bei der Gebärenden vor der Geburt.`);
    if (!z.lage) hinweis('lage_keine', `Lagerung vor der Geburt bewusst wählen – ${regel.name}: ${regel.lageText}.`);
    zeichneAlles();
}

function kindTakt() {
    const s = nbSek(), n = z.nb, m = z.m;
    if (n.schreitAb === null && s >= 75) {
        n.schreitAb = 75;
        fehler('reize', 'B-Fehler: Das Kind atmete zunächst nur unregelmäßig – es wurde nicht rechtzeitig abgetrocknet und stimuliert.', 10, 'B');
        log('Das Kind fängt von selbst an zu schreien. Abtrocknen und Stimulieren hätten früher geholfen.', 'warn');
        ton('schrei'); z.neu = true;
    } else if (n.schreitAb !== null && n.schreitAb > 0 && !n.schreiGemeldet && s >= n.schreitAb && n.trocken !== null) {
        n.schreiGemeldet = true;
        log('Nach dem Reiben fängt das Kind an, kräftig zu schreien.', 'ok');
        ton('schrei');
    }
    if (n.warm === null && !n.kalt && s > 90) {
        n.kalt = true;
        log('Das Kind ist noch nicht warm eingewickelt und kühlt aus!', 'warn');
    }
    [1, 5, 10].forEach(mi => {
        if (!n.apgar[mi] && !n['verpasst' + mi] && s > APGAR_FENSTER[mi][1]) {
            n['verpasst' + mi] = true;
            hinweis('apgar_verpasst_' + mi, `APGAR nach ${mi} Minute${mi > 1 ? 'n' : ''} nicht erhoben.`);
        }
    });
    if (!z.ueber70 && s >= 70) { z.ueber70 = true; z.neu = true; }
    if (z.var.atonie && m.atonieAb === null && s >= 180) {
        m.atonieAb = 180;
    }
    if (m.atonieAb !== null && !m.blutHinweis && s >= m.atonieAb + 30 && m.behandelt === null) {
        m.blutHinweis = true;
        log('Auf der Unterlage breitet sich Blut aus – die Frau wird blass und unruhig.', 'warn');
    }
    if (z.var.plazenta && !m.plazentaGeboren && s >= 240) {
        m.plazentaGeboren = true;
        log('Die Plazenta wird von selbst geboren.', 'info');
        z.neu = true;
    }
}

let letzt = 0;
function starteTakt() {
    stoppeTakt();
    letzt = performance.now();
    takt = setInterval(() => {
        if (!z || !z.offen) return;
        const jetzt = performance.now();
        const dt = Math.min(0.5, (jetzt - letzt) / 1000);
        letzt = jetzt;
        takt1(dt);
        zeichneLage();
        // Knöpfe nur bei Ereignissen neu aufbauen – sonst gehen Klicks verloren
        if (z.neu) { z.neu = false; zeichneAktionen(); }
    }, 100);
}
function stoppeTakt() { if (takt) clearInterval(takt); takt = null; }

// ------------------------------------------------------------------ Ende
function ergebnis() {
    const n = z.nb, m = z.m;
    if (n.trocken !== null && n.warm !== null) z.schritte.add('nb_warm');
    if (z.prep.iv) z.schritte.add('iv'); // im Fenster gelegter Zugang zählt auch im Einsatz
    if (z.kindGeboren) {
        if (n.warm === null) n.kalt = true;
        if (!n.apgar[5] && n.apgar[1]) hinweis('apgar_5', 'APGAR nach 5 und 10 Minuten wiederholen.');
        if (!z.uhrzeit) hinweis('uhrzeit', 'Geburtszeit notieren (Dokumentation: Zeitpunkt und Ort der Geburt).');
        if (!z.nabelGeprueft && !z.var.umschlingung && (regel.nabelPruefen || !istRs())) hinweis('nabel_check', `Nach der Geburt des Kopfes den Hals auf eine Nabelschnur abtasten${regel.nabelPruefen ? ` (${regel.name})` : ' (Lektion)'}.`);
        if (regel.oxytocin && !m.oxytocin) hinweis('oxytocin', 'Aktive Leitung der Nachgeburtsperiode: Oxytocin 3–5 IE i.v. durch den Notarzt (BPR).');
        if (regel.fritsch && !m.fritsch) hinweis('fritsch', `${regel.name}: Mutter nach der Geburt mit Vorlage versorgen${regel.name === 'Berlin' ? ' und nach Fritsch lagern' : ''}.`);
        if (m.atonieAb !== null && (m.behandelt === null || m.behandelt - m.atonieAb > 180)) {
            fehler('atonie', 'C-Fehler: Verstärkte Blutung nach der Geburt (Gebärmutter weich) nicht rechtzeitig behandelt – Gebärmutter von außen halten und anreiben, Notarzt informieren.', 15, 'C');
        }
    }
    return {
        schritte: Array.from(z.schritte),
        fehler: z.fehler.slice(),
        hinweise: z.hinweise.slice(),
        protokoll: z.protokoll.slice(),
        regel: { name: regel.name, quelle: regel.quelle, notiz: regel.notiz || '' },
        variante: Object.assign({}, z.var),
        technik: z.technik || null,
        kind: { geboren: z.kindGeboren, geschlecht: z.geschlecht, apgar: Object.assign({}, n.apgar), abgenabelt: n.abgenabelt, warm: n.warm !== null, kalt: n.kalt, schreit: n.schreitAb !== null },
        mutter: { atonie: m.atonieAb !== null, behandelt: m.behandelt !== null, blutverlustMl: blutMl(nbSek()), plazentaGeboren: m.plazentaGeboren }
    };
}

function beenden() {
    stoppeTakt();
    if (tonAktiv) { try { tonAktiv.pause(); } catch (e) { /* egal */ } }
    const erg = ergebnis();
    z.fertig = true; z.offen = false; z.ergebnis = erg;
    const ov = document.getElementById('gf-overlay');
    if (ov) ov.remove();
    if (opt.onEnde) opt.onEnde(erg);
}

function parken() {
    z.offen = false; z.halten = null;
    stoppeTakt();
    if (tonAktiv) { try { tonAktiv.pause(); } catch (e) { /* egal */ } }
    const ov = document.getElementById('gf-overlay');
    if (ov) ov.classList.add('gf-weg');
    log('Fenster kurz verlassen – die Geburt geht gleich weiter.', 'info');
    if (opt.onPause) opt.onPause();
}

// ------------------------------------------------------------------ öffentlich
function oeffnen(o) {
    const weiter = z && !z.fertig && z.sitzung !== undefined && z.sitzung === o.sitzung;
    opt = o;
    regel = regelFuer(o.land, o.rolle);
    if (!weiter) {
        z = neuerZustand(o);
        aufbauen();
        log(`Maßstab: ${esc(regel.quelle)}.`, 'info');
        if (o.spaet) {
            z.fortschritt = KRONE + 2;
            log('Die Frau schreit: „Es kommt!“ – der Kopf schneidet schon durch. Für Vorbereitungen ist keine Zeit mehr.', 'warn');
            z.phase = 3;
        }
    } else {
        const ov = document.getElementById('gf-overlay');
        if (ov) ov.classList.remove('gf-weg'); else aufbauen();
        if (o.spaet && z.phase < 3) {
            z.fortschritt = Math.max(z.fortschritt, KRONE + 2);
            log('Die Frau schreit: „Es kommt!“ – der Kopf schneidet durch. Jetzt musst du die Geburt begleiten.', 'warn');
            const fehlt = vorbereitungFehlt();
            if (fehlt.length) log(`Nicht vorbereitet: ${fehlt.join(', ')}.`, 'warn');
            z.phase = 3;
        } else log('Zurück bei der Geburt.', 'info');
    }
    z.offen = true;
    zeichneAlles();
    starteTakt();
    const erster = document.querySelector('#gf-aktionen button:not(:disabled)');
    if (erster) erster.focus({ preventScroll: true });
}

window.GeburtFenster = {
    oeffnen,
    istOffen: () => !!(z && z.offen),
    istFertig: sitzung => !!(z && z.fertig && z.sitzung === sitzung),
    laeuft: sitzung => !!(z && !z.fertig && z.sitzung === sitzung),
    ergebnis: () => (z && z.ergebnis) || null,
    zuruecksetzen: () => { stoppeTakt(); const ov = document.getElementById('gf-overlay'); if (ov) ov.remove(); z = null; },
    regelFuer,
    _zustand: () => z,
    _apgarSoll: m => apgarSoll(m),
    _nbSek: () => nbSek()
};
})();
