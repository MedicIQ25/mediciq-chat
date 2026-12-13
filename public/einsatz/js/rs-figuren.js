// ==========================================================================================
// medicIQ – Einsatz-Simulator Rettungssanitäter: Patientenfiguren
// ==========================================================================================
// Welche Figur ein Fall zeigt, ergibt sich aus dem optionalen Feld `figur` im Fall – sonst aus
// Geschlecht und Alter:
//   unter 1 Jahr  → saeugling        1–5 Jahre  → kleinkind        6–12 Jahre → schulkind
//   13–17 Jahre   → jugendliche / jugendlicher (Erwachsenenfigur, bleibt immer bekleidet)
//   ab 75 Jahren  → seniorin / senior                              sonst      → frau / mann
// Mögliche Werte für `figur`: die Schlüssel von RS_FIGUREN (z.B. figur: 'schwangere').
//
// Die Bilder liegen in assets/. Fehlt eine Datei, bleibt automatisch das bisherige Bild
// (Männerfigur bzw. Kinder-Illustration) – bis zur Lieferung sieht also alles aus wie vorher.
// Erwachsenenfiguren haben dieselbe Pose wie die Männerfigur, damit alle Ebenen (Sauerstoff,
// Schienen, Pads …) passen. Kinderbilder zeigen wie bisher keine Ebenen.
// Fälle mit eigenem Grundbild (baseImage, z.B. Amputation) behalten ihr Bild.
// ==========================================================================================

// Ebenen je Figur: Einige bisherige Ebenen sind Ausschnitte der alten Männerfigur (Blässe, Augen zu, Hämatom,
// Frakturen) oder sitzen auf ihrem Mund (Lippen). Jede neue Figur bekommt eigene, aus Daniels Bildern abgeleitete
// Dateien (Augen zu und Hämatom: eigene Gemini-Bilder; Blässe, Lippen, Frakturen: nur umgefärbt).
// null = für diese Figur ausblenden (kein passendes Bild). Frauen tragen die Hose der Schwangeren (die
// bisherige Männerhose ist an der Hüfte zu schmal), die Schwangere ihre eigene Kleidung.
const FIGUR_EBENEN_IDS = ['layer-pullover', 'layer-hose', 'patient-blass', 'patient-augen-zu', 'patient-lips', 'patient-monokelheamatom',
    'patient-fraktur-oberschenkel-rechts', 'patient-fraktur-unterarm-links', 'patient-fraktur-unterarm-rechts', 'patient-fraktur-unteschenkel-links'];
const eigeneEbenen = (k, extra) => Object.assign({
    'patient-blass': `patient-blass-${k}.webp`, 'patient-augen-zu': `patient-augen-zu-${k}.webp`, 'patient-lips': `patient-lips-${k}.webp`,
    'patient-monokelheamatom': null,
    'patient-fraktur-oberschenkel-rechts': `patient-fraktur-oberschenkel-rechts-${k}.webp`,
    'patient-fraktur-unterarm-links': `patient-fraktur-unterarm-links-${k}.webp`,
    'patient-fraktur-unterarm-rechts': `patient-fraktur-unterarm-rechts-${k}.webp`,
    'patient-fraktur-unteschenkel-links': `patient-fraktur-unteschenkel-links-${k}.webp`
}, extra || {});
const FRAUEN_HOSE = { 'layer-hose': 'patient-schwangere-unten.webp' };
const RS_FIGUREN = {
    mann:         { dateien: ['patient-mann.webp'], ebenen: eigeneEbenen('mann', { 'patient-monokelheamatom': 'patient-monokelheamatom-mann.webp' }) },
    frau:         { dateien: ['patient-frau.webp'], ebenen: eigeneEbenen('frau', Object.assign({ 'patient-monokelheamatom': 'patient-monokelheamatom-frau.webp' }, FRAUEN_HOSE)) },
    schwangere:   { dateien: ['patient-schwangere.webp', 'patient-frau.webp'],
                    ebenen: eigeneEbenen('schwangere', { 'layer-pullover': 'patient-schwangere-oben.webp', 'layer-hose': 'patient-schwangere-unten.webp' }) },
    seniorin:     { dateien: ['patient-seniorin.webp', 'patient-frau.webp'], ebenen: eigeneEbenen('seniorin', FRAUEN_HOSE) },
    senior:       { dateien: ['patient-senior.webp'], ebenen: eigeneEbenen('senior') },
    jugendliche:  { dateien: ['patient-frau.webp'], immerBekleidet: true,
                    ebenen: eigeneEbenen('frau', Object.assign({ 'patient-monokelheamatom': 'patient-monokelheamatom-frau.webp' }, FRAUEN_HOSE)) },
    jugendlicher: { dateien: ['patient-mann.webp'], immerBekleidet: true,
                    ebenen: eigeneEbenen('mann', { 'patient-monokelheamatom': 'patient-monokelheamatom-mann.webp' }) },
    saeugling:    { dateien: ['kind-saeugling.webp'], kind: true },
    kleinkind:    { dateien: ['kind-kleinkind.webp'], kind: true },
    schulkind:    { dateien: ['kind-schulkind.webp'], kind: true }
};

function figurFuerFall(c) {
    if (c.figur && RS_FIGUREN[c.figur]) return c.figur;
    const jahre = c.ageUnit === 'M' ? (Number(c.age) || 0) / 12 : (Number(c.age) || 0);
    const w = c.sex === 'w';
    if (jahre < 1) return 'saeugling';
    if (jahre < 6) return 'kleinkind';
    if (jahre < 13) return 'schulkind';
    if (jahre < 18) return w ? 'jugendliche' : 'jugendlicher';
    if (jahre >= 75) return w ? 'seniorin' : 'senior';
    return w ? 'frau' : 'mann';
}

// Ist eine Bilddatei vorhanden? Ergebnis wird je Datei gemerkt (Seite + Sitzung), damit eine fehlende
// Datei höchstens einmal angefragt wird.
const FIGUR_CACHE_KEY = 'mediciq_rs_figuren';
const figurDateiStatus = (() => { try { return JSON.parse(sessionStorage.getItem(FIGUR_CACHE_KEY) || '{}') || {}; } catch (e) { return {}; } })();
function figurDateiPruefen(datei, fertig) {
    if (datei in figurDateiStatus) { fertig(figurDateiStatus[datei]); return; }
    const img = new Image();
    const ende = (ok) => {
        figurDateiStatus[datei] = ok;
        try { sessionStorage.setItem(FIGUR_CACHE_KEY, JSON.stringify(figurDateiStatus)); } catch (e) { /* Storage blockiert */ }
        fertig(ok);
    };
    img.onload = () => ende(img.naturalWidth > 0);
    img.onerror = () => ende(false);
    img.src = asset(datei);
}
// erste vorhandene Datei aus der Liste (oder null)
function figurErsteDatei(liste, fertig, i = 0) {
    if (i >= liste.length) { fertig(null); return; }
    figurDateiPruefen(liste[i], ok => ok ? fertig(liste[i]) : figurErsteDatei(liste, fertig, i + 1));
}

// Figurabhängige Ebenen auf die bisherigen Bilder zurückstellen (vor jedem Fallstart). Die Ebenen laden
// verzögert: data-src enthält den Dateinamen, src wird erst beim Einblenden gesetzt (ensureLayerSrc).
const FIGUR_EBENEN_STANDARD = {};
function figurZuruecksetzen() {
    FIGUR_EBENEN_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (!(id in FIGUR_EBENEN_STANDARD)) FIGUR_EBENEN_STANDARD[id] = el.dataset.src || '';
        el.style.visibility = '';
        if (FIGUR_EBENEN_STANDARD[id]) figurKleidungSetzen(id, FIGUR_EBENEN_STANDARD[id]);
    });
}

function figurKleidungSetzen(id, datei) {
    const el = document.getElementById(id);
    if (!el || el.dataset.src === datei) return;
    el.dataset.src = datei;
    if (el.getAttribute('src')) el.setAttribute('src', asset(datei));
}

// Passende Figur anwenden, sobald feststeht, dass ihre Datei vorhanden ist
function figurAnwenden(c) {
    const name = figurFuerFall(c);
    const def = RS_FIGUREN[name];
    p.figurName = name;
    if (!def || !def.dateien.length || c.baseImage) return;
    const fall = p.activeCase;
    const weiter = () => figurErsteDatei(def.dateien, datei => {
        if (!datei || p.activeCase !== fall) return;   // fehlt → bisheriges Bild bleibt
        const view = document.getElementById('patient-view');
        const baseImg = document.getElementById('patient-body');
        if (baseImg) baseImg.src = asset(datei);
        p.figurAktiv = { name, datei, immerBekleidet: !!def.immerBekleidet, kind: !!def.kind };
        p.kindBild = !!def.kind;
        view?.classList.toggle('paed-mode', p.kindBild);
        // Die neuen Bilder sind freigestellt – auch Kinder stehen in der Szene (nur die alte Illustration hatte einen eigenen Hintergrund)
        setSceneBackgroundImage(p.inRTW ? RTW_BACKGROUND_FILE : SCENE_BACKGROUNDS[fall.sceneCategory]);
        if (def.immerBekleidet) { showLayer('layer-pullover'); showLayer('layer-hose'); }
        // eigene Ebenen nur zur eigenen Figur (nicht, wenn ersatzweise die Frauenfigur gezeigt wird)
        if (def.ebenen && datei === def.dateien[0]) {
            Object.keys(def.ebenen).forEach(id => {
                const el = document.getElementById(id), d = def.ebenen[id];
                if (!d) { if (el) el.style.visibility = 'hidden'; return; }
                figurDateiPruefen(d, ok => { if (ok && p.activeCase === fall) figurKleidungSetzen(id, d); });
            });
        }
    });
    if (def.erstWenn) figurDateiPruefen(def.erstWenn, ok => { if (ok) weiter(); });
    else weiter();
}
