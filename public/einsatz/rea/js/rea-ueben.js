// ==========================================================================================
// medicIQ – Reanimation üben: Übungsseite (Szene, Schwierigkeit und Bundesland wählen)
// ==========================================================================================
// Gleiche Datei im NotSan- und im RS-Simulator. Was sich unterscheidet, steht in rea/index.html: die Ausbildung in
// <html data-rolle>, der Knopf für Hell/Dunkel (nur NotSan) und der Weg zu ekg-signal.js.
// Gespeichert wird nur in diesem Browser (mq_rea_uebung): die Auswahl und welche Szenen geschafft sind. Ins Konto geht nichts.
// „Mit Hilfe“ oder „Wie in der Prüfung“ gilt auch, wenn im Einsatz-Simulator jemand zusammenbricht (rea-anschluss.js, rs-rea.js).
// Direkt starten: ?szene=wohnzimmer&hilfe=0&land=Berlin&zeig=1&nr=2 (regeln=1 zeigt vorher die vier Regeln)
// ==========================================================================================
(function (global) {
'use strict';
const D = global.ReaDaten, F = global.ReaFenster, q = s => document.querySelector(s), seite = document.documentElement;
const ROLLE = seite.dataset.rolle === 'rs' ? 'rs' : 'notsan', FACH = 'mq_rea_uebung', BILDER = '../assets/';
const p = new URLSearchParams(location.search), direkt = !!p.get('szene') && p.get('regeln') !== '1';
const lies = () => { try { return JSON.parse(localStorage.getItem(FACH)) || {}; } catch (e) { return {}; } };
// „vorschlag“ = das Bundesland, das im Simulator gerade eingestellt ist. Es gilt nur, solange hier noch keins gewählt wurde.
// Angaben aus der Adresse gelten nur für diesen Besuch. Gespeichert wird erst, was hier jemand selbst wählt.
const gemerkt = lies(), ausLink = {};
if (!D.LAENDER[gemerkt.land]) ausLink.land = D.LAENDER[p.get('vorschlag')] ? p.get('vorschlag') : 'NRW';
if (D.LAENDER[p.get('land')]) ausLink.land = p.get('land');
if (p.get('hilfe')) ausLink.hilfe = p.get('hilfe') !== '0';
if (p.get('stumm')) ausLink.stumm = true;
const wahl = Object.assign({ hilfe: true, stumm: false, geschafft: {} }, gemerkt, ausLink);
const merke = () => { try { const alt = lies(), neu = Object.assign({}, alt, wahl); Object.keys(ausLink).forEach(k => { if (k in alt) neu[k] = alt[k]; else delete neu[k]; }); localStorage.setItem(FACH, JSON.stringify(neu)); } catch (e) { /* ohne Speicher geht es auch */ } };
const ORT = { Wohnzimmer: 'ort-wohnzimmer', Park: 'ort-park', Bushaltestelle: 'ort-strasse', Schlafzimmer: 'ort-schlafzimmer', Supermarkt: 'ort-supermarkt' };
const REGELN = {
    notsan: ['Drückt 2 Minuten lang. Bereite dabei alles vor, was als Nächstes kommt.', 'Jeder Handgriff dauert so lange wie in echt. Haben alle zu tun, läuft die Uhr von selbst vor.', 'Dann: Stopp, Rhythmus ansehen, entscheiden. Halte jede Pause unter 10 Sekunden.', 'Such nebenbei die Ursache. Ohne sie kommt der Kreislauf oft nicht zurück.'],
    rs: ['Drückt 2 Minuten lang. Bereite dabei alles vor, was als Nächstes kommt.', 'Jeder Handgriff dauert so lange wie in echt. Haben alle zu tun, läuft die Uhr von selbst vor.', 'Dann: Stopp, der AED misst. Folge seiner Ansage und drückt sofort weiter.', 'Such nebenbei die Ursache und melde sie dem Notarzt-Team.']
}[ROLLE];
let offen = null;

// Sagt der Webseite Bescheid, damit sie am Handy so lange ihre Kopfleiste ausblendet (wie rea-anschluss.js)
function vollbild(an) { try { if (global.parent !== global) global.parent.postMessage({ type: 'SIMULATOR_VOLLBILD', an }, '*'); } catch (e) { /* egal */ } }

// Mit Hilfe immer der Grundfall. „Wie in der Prüfung“ läuft er jedes Mal anders, nie zweimal gleich hintereinander.
function fallFuer(id, hilfe) {
    const s = D.SZENEN.find(x => x.id === id), n = (s.varianten || []).length + 1; let nr = 0;
    if (!hilfe && n > 1) {
        const k = ROLLE + ':' + id, zuletzt = (wahl.zuletzt || {})[k];
        do nr = Math.floor(Math.random() * n); while (nr === zuletzt);
        wahl.zuletzt = Object.assign({}, wahl.zuletzt, { [k]: nr }); merke();
    }
    return D.szene(id, ROLLE, nr);
}
const regelListe = () => REGELN.map(t => '<li>' + t + '</li>').join('');
function vorher(weiter) {
    const ziel = q('#buehne'); document.body.classList.add('spielt'); ziel.hidden = false;
    ziel.innerHTML = '<div class="vorher"><div><h2 tabindex="-1">Vier Regeln, dann geht es los</h2><ol class="regeln">' + regelListe() + '</ol><p>Jeder Knopf ist eine Ansage an dein Team. Die Uhr startet mit deinem ersten Tipp.</p><button type="button" class="los">Einsatz starten</button></div></div>';
    ziel.querySelector('h2').focus({ preventScroll: true });
    ziel.querySelector('.los').addEventListener('click', () => { ziel.innerHTML = ''; wahl.regeln = true; merke(); weiter(); });
}
function karten() {
    q('#szenen').innerHTML = D.SZENEN.filter(s => s.fuer.includes(ROLLE)).map(s => {
        const g = wahl.geschafft[ROLLE + ':' + s.id] || {}, stand = g.ohne ? 'Ohne Hilfe geschafft' : g.mit ? 'Mit Hilfe geschafft' : '';
        return '<article class="szene" data-ort="' + s.ort + '"><div class="bild" style="background-image:url(' + BILDER + 'patient-augen-zu-' + s.figur + '.webp),url(' + BILDER + 'patient-' + s.figur + '.webp),url(bilder/' + ORT[s.ort] + '.webp)"><small class="ki">Mit KI<br>erstellt</small><span>' + s.ort + '</span></div><div class="text"><h2>' + s.titel + '</h2><p>' + s.wer + '</p>' + (stand ? '<p class="stand">' + stand + '</p>' : '') +
            '<div class="wege"><button type="button" class="haupt" data-szene="' + s.id + '" aria-label="Üben: ' + s.titel + '">Üben</button><button type="button" data-szene="' + s.id + '" data-zeig="1" aria-label="Zusehen: ' + s.titel + '">Zusehen</button></div></div></article>';
    }).join('');
    document.querySelectorAll('[data-hilfe]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.hilfe === '1') === !!wahl.hilfe)));
    q('#hilfetext').textContent = (wahl.hilfe ? 'Der nächste Schritt leuchtet. Alex hält dich auf, bevor ein Fehler passiert.' : 'Keine Hinweise. Der Einsatz läuft jedes Mal etwas anders. Fehler stehen am Ende in der Auswertung.') + ' Das gilt auch im Einsatz-Simulator.';
    q('#land').value = wahl.land;
}
function oeffne(id, zeig, nr) {
    if (!wahl.regeln && !direkt) return vorher(() => oeffne(id, zeig, nr));
    const ziel = q('#buehne'), hilfe = !!(zeig || wahl.hilfe);
    if (offen) offen.schliessen();
    document.body.classList.add('spielt'); ziel.hidden = false; vollbild(true);
    offen = F.oeffnen({ ziel, land: wahl.land, rolle: ROLLE, fall: nr != null ? D.szene(id, ROLLE, nr) : fallFuer(id, hilfe), neuerFall: h => fallFuer(id, h), hilfe, hilfeSelbst: wahl.hilfe, vorfuehrung: zeig, stumm: wahl.stumm, bilder: BILDER,
        onTon: s => { delete ausLink.stumm; wahl.stumm = s; merke(); },
        onEnde: a => { if (a.geschafft && !a.vorgemacht) { const k = ROLLE + ':' + id, g = wahl.geschafft[k] || {}; g[a.hilfe ? 'mit' : 'ohne'] = true; wahl.geschafft[k] = g; merke(); } },
        onZurueck: () => { offen = null; ziel.hidden = true; document.body.classList.remove('spielt'); vollbild(false); karten(); const k = q('[data-szene="' + id + '"]' + (zeig ? '[data-zeig]' : '')); if (k) k.focus({ preventScroll: true }); } });
    global.reaOffen = offen;
}

// ---------------------------------------------------------------- Hell/Dunkel: gleiche Regeln wie Simulator und Lernmodule
const knopf = q('#thema');
function thema(t) {
    if (t !== 'light' && t !== 'dark') return;
    seite.dataset.thema = t === 'light' ? 'hell' : 'dunkel';
    try { localStorage.setItem('miq_theme', t); } catch (e) { /* gilt dann bis zum Neuladen */ }
}
if (knopf) {
    knopf.addEventListener('click', () => {
        const neu = seite.dataset.thema === 'hell' ? 'dark' : 'light'; thema(neu);
        try { if (global.parent !== global) global.parent.postMessage({ typ: 'MIQ_THEME_WECHSEL', theme: neu }, '*'); } catch (e) { /* ohne Einbettung egal */ }
    });
    global.addEventListener('message', e => { if (global.parent !== global && e.source === global.parent && e.data && e.data.typ === 'MIQ_THEME') thema(e.data.theme); });
}

// ---------------------------------------------------------------- Start
q('#land').innerHTML = Object.keys(D.LAENDER).map(l => '<option>' + l + '</option>').join('');
q('#landfeld').hidden = ROLLE === 'rs';                       // die Landesregeln betreffen nur Notfallsanitäter
q('.wahl').classList.toggle('eins', ROLLE === 'rs');
q('#regeln').innerHTML = regelListe();
q('#land').addEventListener('change', e => { delete ausLink.land; wahl.land = e.target.value; merke(); });
document.addEventListener('click', e => {
    const h = e.target.closest('[data-hilfe]'), s = e.target.closest('[data-szene]');
    if (h) { delete ausLink.hilfe; wahl.hilfe = h.dataset.hilfe === '1'; merke(); karten(); }
    else if (s) oeffne(s.dataset.szene, !!s.dataset.zeig);
});
vollbild(false);                                              // falls die Seite davor mitten in einer Reanimation verlassen wurde
karten();
if (D.SZENEN.some(s => s.id === p.get('szene') && s.fuer.includes(ROLLE))) oeffne(p.get('szene'), p.get('zeig') === '1', p.get('nr') != null ? +p.get('nr') : null);
global.reaUeben = { oeffne, wahl };                           // für die Prüfskripte
})(window);
