// ==========================================================================================
// medicIQ – Reanimation: Rechenkern (ohne Oberfläche)
// ==========================================================================================
// Reine Logik: kein DOM, keine Uhr, kein Zufall. Die Oberfläche ruft tick(dt) und tu(aktion) auf,
// die Prüfskripte tun dasselbe in Node. Gleiche Eingaben ergeben immer denselben Verlauf.
// Deshalb kann man auch zurückspringen: nachspielen() spielt die gemerkten Aktionen bis zu einer Stelle ab.
// Alle Texte und Landesregeln stehen in rea-daten.js.
//
//   const r = ReaKern.neu({ land: 'NRW', rolle: 'notsan' | 'rs', hilfe: true, fall: ReaDaten.SZENEN[0], vorhanden: {...} });
//   r.tick(0.25);  r.moeglich('pads');  r.tu('pads');  r.rat();  r.auswertung();
// ==========================================================================================
(function (global) {
'use strict';
const D = typeof module !== 'undefined' && module.exports ? require('./rea-daten.js') : global.ReaDaten;

const TAKT = 0.05;                              // feste Schrittweite, damit jeder Lauf gleich abläuft
const RUNDE = 120;                              // 2 Minuten drücken
const ZU_FRUEH_BIS = 105;                       // bis hier gilt eine Kontrolle als zu früh (15 Sekunden Toleranz)
const LADEN_AB = 106;                           // ab hier ist Vorladen dran
const STOPP_AB = 115;                           // ab hier ist die Kontrolle dran
const ADR_FRUEH = 180, ADR_SPAET = 300;         // gemeinsames Fenster für die Wiederholung in allen Ländern
const ADR_KNAPP = 15, ADR_ZUGABE = 15;          // so viele Sekunden daneben heißt „geht besser“ statt „üben“ bzw. zählt noch gar nicht
const LADEZEIT = 5, ENTLAEDT_NACH = 60, ANALYSE = 6, PULSZEIT = 3;
const MAHNEN_NACH = 10;                         // Sekunden, in denen niemand drückt
const FRAGEZEIT = 10;                           // so lange dauern Frage und Antwort. Das geht nebenher, Hände braucht es nicht.
const EINSPRINGEN = 105;                        // so lange darf jemand kurz einspringen, zum Beispiel für den Zugang, ohne dass es als zu langes Drücken zählt
const ADR_BALD = 165, ADR_DRAN = 225;           // mit Hilfe: ab hier aufziehen, ab hier geben
const SCHOCKBAR = { VF: true, PVT: true, ASY: false, PEA: false, ROSC: false };

function rund(x) { return Math.round(x * 10) / 10; }
function uhr(s) { s = Math.max(0, Math.floor(s + 1e-6)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function sehen(id) { return D.SEHEN.find(u => u.id === id); }

function neu(o) {
    o = o || {};
    const fall = o.fall || {};
    const verlauf = fall.verlauf || {};
    const hilfe = !!o.hilfe;
    const rs = o.rolle === 'rs';
    // Auf der Übungsseite kommen Rettungssanitäter mit dem KTW und rufen RTW und Notarzt. Im Einsatz-Simulator sind sie selbst der RTW (fall.selbstRtw).
    const rtwRufen = rs && !fall.selbstRtw;
    const aed = rs || o.geraet === 'aed';
    const regel = D.LAENDER[o.land] || D.LAND_SONST;
    const landBekannt = !!D.LAENDER[o.land] && o.land !== 'Hamburg';
    const v = o.vorhanden || {};
    const beobachtet = fall.beginn === 'beobachtet';
    const ER = fall.w ? 'Sie' : 'Er';
    const VON_SELBST_NACH = hilfe ? 25 : 15;
    // Im Einsatz können mehrere Ursachen richtig sein. Die erste ist die wichtigste, sie zählt für die Hilfen.
    const RICHTIG = fall.ursachen && fall.ursachen.length ? fall.ursachen : fall.ursache ? [fall.ursache] : [];
    const URSACHE = {};
    D.URSACHEN.forEach(u => { URSACHE[u.id] = Object.assign({}, u, D.BEHANDLUNG[(fall.anders || {})[u.id]]); });
    const ursache = id => URSACHE[id];
    // Woran man die Ursache erkennt: laut Szene, sonst dort, wo man sie meistens findet. Nur, was es hier auch zu erfahren gibt.
    const erfahrbar = b => !!((fall.fragen || {})[b] || (fall.sehen || {})[b]);
    const BELEGE = fall.belege || [].concat.apply([], RICHTIG.map(id => ursache(id).spur || [])).filter((b, i, l) => l.indexOf(b) === i && erfahrbar(b));
    const NIEMAND = !D.FRAGEN.some(f => erfahrbar(f.id));                              // niemand da, der etwas weiß: einmal fragen reicht
    const NEF_DAUER = fall.nefDauer || (rs ? 240 : 480);   // Spielwert: Rettungssanitäter sollen Übergabe und Mithelfen auch bei gutem Verlauf üben

    const z = {
        n: 0, t: 0, phase: 'erkennen',          // erkennen → druecken → rosc
        angesprochen: null, mundT: v.sga || v.bvm ? 0 : null, mundFrei: v.sga || v.bvm ? 0 : null, atemcheck: null, atemurteil: null, urteilT: null, erkanntT: beobachtet ? 0 : null,
        ersteKompression: null, drueckt: null, druecktSeit: 0, naechster: null, letzterDruecker: null, letzterStopp: null,
        takt: null, muedeGesagt: false, guete: 1, durchblutung: 0, zurueck: null,
        rundeSeit: null, runde: 0, kontrollen: 0,
        rhythmus: fall.rhythmus || 'VF', kreislauf: false, kreislaufSeit: null, gesehen: null,
        schocks: 0, schockT: [], serie: 0, vorgeladen: 0, defi: { geladen: false, laedtBis: null, seit: null }, angesagt: false, vektorDa: null, vektorT: null, lyseT: null,
        pads: v.pads ? 0 : null, beatmung: v.sga ? 'sga' : (v.bvm ? 'bvm' : null), beatmungT: v.sga || v.bvm ? 0 : null, sgaT: v.sga ? 0 : null, kapno: v.kapno ? 0 : null,
        beutel: false, tubus: null,             // beutel: Der Beutel ist da, wirkt aber nicht, weil der Mund voll ist
        zugang: v.zugang || null, zugangT: v.zugang ? 0 : null, ivVersuche: 0, vorbereitet: v.vorbereitet ? 0 : null,
        auf: { adr: 0, amio300: 0, amio150: 0 }, gaben: [],
        nef: { gerufen: v.nefGerufen ? 0 : null, ankunft: v.nefAnkunft != null ? v.nefAnkunft : null, da: null }, uebergabe: null, anstoss: null,
        befunde: {}, gespraech: null, verdacht: null, verdachtListe: [], behandelt: [],
        personen: [{ id: 'ich', name: 'Du', beruf: rs ? 'rs' : 'notsan' }, { id: 'kollege', name: fall.kollege || 'Alex', beruf: 'rs' }],
        warteschlange: [], stopp: null, schockWartet: null, anweisung: null, bewegungGesagt: false, co2Gesagt: false,
        pausen: [], druck: [], ereignisse: [], fehler: [], hinweise: [], bewahrt: [], entscheidungen: [], namen: [], offenerRhythmus: null,
        befolgt: 0, rosc: null, ende: null
    };
    if (v.nefGerufen && z.nef.ankunft == null) z.nef.ankunft = NEF_DAUER;
    // Schon aus dem Einsatz bekannt: Antworten und Befunde, eine früher behandelte Ursache (zweiter Stillstand) und ein Notarzt-Team vor Ort
    (v.befunde || []).forEach(id => { if (erfahrbar(id)) z.befunde[id] = { t: 0, text: (fall.fragen || {})[id] || (fall.sehen || {})[id] }; });
    if (RICHTIG.includes(v.ursache)) { z.verdacht = { id: v.ursache, t: 0, richtig: true, belegt: true }; z.verdachtListe.push(z.verdacht); z.behandelt.push({ id: v.ursache, t: 0, ok: true }); }
    const teamDa = () => z.personen.push({ id: 'na', name: 'Notärztin', beruf: 'arzt' }, { id: 'nef', name: 'Kim', beruf: 'notsan' });
    if (v.nefDa) { z.nef.gerufen = z.nef.ankunft = z.nef.da = 0; teamDa(); }
    const aktionen = [];                        // alles, was der Schüler tut, zum Nachspielen
    let rest = 0;

    // -------------------------------------------------------------- Helfer
    const ja = { ok: true, grund: '' };
    const nein = grund => ({ ok: false, grund: grund || '' });
    const NUR_NOTSAN = 'Das macht der Notfallsanitäter oder die Notärztin.';
    let letzteMeldung = null;
    function log(text, art) { letzteMeldung = { t: rund(z.t), text, art: art || '', nr: z.ereignisse.length }; z.ereignisse.push(letzteMeldung); }
    function fehler(id, text) { z.fehler.push({ id, t: rund(z.t), text }); }
    function hinweis(id, text) { if (!z.hinweise.some(h => h.id === id)) z.hinweise.push({ id, t: rund(z.t), text }); }
    const person = id => z.personen.find(p => p.id === id);
    const kollege = () => person('kollege').name;
    const rundeZeit = () => z.rundeSeit == null ? null : z.t - z.rundeSeit;
    const schockbar = () => !!SCHOCKBAR[z.rhythmus] && !z.kreislauf;
    const geordnet = () => z.kreislauf || z.rhythmus === 'PEA';
    const flimmerName = rh => (rh || z.gesehen) === 'PVT' ? 'pulsloser ventrikulärer Tachykardie' : 'Kammerflimmern';
    const pulsDran = () => geordnet() && z.kontrollen >= (regel.pulsAb || 1);          // RLP: Pulskontrolle erst ab der 2. Analyse
    const gegeben = mittel => z.gaben.filter(g => g.mittel === mittel);
    const letzteAdr = () => { const a = gegeben('adr'); return a.length ? a[a.length - 1] : null; };
    const mundVoll = () => !!fall.mund && z.mundFrei == null;                          // Im Mund liegt etwas, das noch niemand abgesaugt hat
    // Schockserie (Niedersachsen, NUN 2026, S. 27): Das Kammerflimmern beginnt vor euren Augen und die Pads kleben schon. Dann sind bis zu
    // regel.schockserie Schocks direkt hintereinander richtig. Ein Schock und danach 2 Minuten drücken bleibt genauso richtig.
    const SERIE_ZEIT = 30;                                                             // so lange nach einem Schock der Serie ist die nächste Kontrolle nicht „zu früh“
    const serieGeht = () => !!regel.schockserie && !aed && beobachtet && !!v.pads;
    const serieOffen = () => serieGeht() && z.serie > 0 && z.serie === z.schocks && z.schocks < regel.schockserie && z.t - z.schockT[z.schocks - 1] < SERIE_ZEIT;
    const serieMehr = () => z.serie > 1 ? z.serie - 1 : 0;                             // für das Adrenalin zählen die Schocks der Serie zusammen als einer
    // Hessen (K12, S. 17): Weiterdrücken ist bei einem geordneten Rhythmus auch richtig, solange das gemessene CO₂ nicht stark steigt und kein Lebenszeichen da ist
    const weiterErlaubt = () => { const zn = zeichen(); return !!regel.pulsNurBeiZeichen && !aed && z.kapno != null && !!z.beatmung && !zn.co2 && !zn.bewegung; };
    // Naloxon ohne Zugang: Menge und Weg des Landes. Nur, wenn das Gegenmittel hier wirklich Naloxon ist. Liegt der Zugang, bleibt alles wie sonst.
    const istNaloxon = () => (fall.gegenmittel || ursache('intoxikation').gegenmittel) === 'naloxon';
    const ohneZugang = x => x === 'intoxikation' && !rs && !z.zugang && !!regel.naloxon && istNaloxon() ? regel.naloxon : null;
    const naloxonText = (s, n) => { if (n) ['ich', 'an', 'ok'].forEach(k => { s[k] = s[k].replace('Naloxon', 'Naloxon, ' + n.mg + ' Milligramm ' + n.weg); }); return s; };
    function laeuft(typ, extra) {
        if (typ === 'fragen') return !!z.gespraech && (extra == null || z.gespraech.x === extra);
        const passt = a => a.typ === typ && (extra == null || a.extra === extra);
        return z.personen.some(p => p.aufgabe && passt(p.aufgabe)) || z.warteschlange.some(passt);
    }

    // -------------------------------------------------------------- Wer macht es? Und wie heißt die Ansage?
    // Die Aufgabe geht an eine freie Person, die sie darf. Wer weniger darf, bekommt zuerst.
    const REIHENFOLGE = ['kollege', 'nef', 'ich', 'na'];
    const nurAb = (typ, extra) => typ === 'behandeln' ? ursache(extra).nur : D.AUFGABEN[typ].nur;
    const darf = (p, typ, extra) => { const n = nurAb(typ, extra); return !n || (n === 'arzt' ? p.beruf === 'arzt' : p.beruf !== 'rs'); };
    const saetze = (typ, extra) => typ === 'sehen' ? sehen(extra) : typ === 'behandeln' ? naloxonText(Object.assign({}, ursache(extra), extra === RICHTIG[0] ? fall.tun : null), ohneZugang(extra)) : typ === 'notruf' ? fall.notruf || (rtwRufen ? D.NOTRUF_RS : D.AUFGABEN.notruf) : typ === 'vektor' && regel.energieFest ? Object.assign({}, D.AUFGABEN.vektor, D.VEKTOR_FEST) : D.AUFGABEN[typ];
    const fuelle = (text, name, extra) => (text || '').replace('{n}', name).replace('{x}', extra);
    const freie = () => z.personen.filter(p => p.id !== z.drueckt && !p.aufgabe);
    function wer(typ, extra) {
        if (z.phase === 'erkennen' && (typ === 'mund' || typ === 'absaugen')) { const p = person('ich'); return { p, warten: !!p.aufgabe }; }      // vor dem ersten Druck machst du das selbst
        const koennen = z.personen.filter(p => darf(p, typ, extra)).sort((a, b) => REIHENFOLGE.indexOf(a.id) - REIHENFOLGE.indexOf(b.id));
        if (rs && typ === 'adrAuf') koennen.sort((a, b) => (b.id === 'ich') - (a.id === 'ich'));      // die Notärztin hat dich gebeten
        const frei = koennen.find(p => p.id !== z.drueckt && !p.aufgabe && !(p.id === 'ich' && z.atemcheck && !z.atemurteil));
        if (frei) return { p: frei };
        const anderer = koennen.find(p => p.id !== z.drueckt);
        if (anderer) return { p: anderer, warten: true };
        if (!koennen.length) return { p: null };
        const abloese = z.personen.find(p => p.id !== z.drueckt && !p.aufgabe);
        return { p: koennen[0], abloesen: true, durch: abloese || z.personen.find(p => p.id !== z.drueckt), warten: !abloese };
    }
    function ansage(typ, extra) {
        const w = wer(typ, extra), s = saetze(typ, extra);
        if (!w.p) return fuelle(s.ich, '', extra);
        if (w.abloesen) return w.durch.name + ', lös mich ab! ' + fuelle(s.ich, '', extra);
        return w.p.id === 'ich' ? fuelle(s.ich, '', extra) : fuelle(s.an, w.p.name, extra);
    }

    // -------------------------------------------------------------- Drücken und Pausen
    function druckBeginn(werId) {
        const p = person(werId);
        if (p.aufgabe) { z.warteschlange.unshift({ typ: p.aufgabe.typ, extra: p.aufgabe.extra, rest: p.aufgabe.rest, team: p.aufgabe.team }); p.aufgabe = null; }
        const gleiche = z.letzterDruecker === werId && z.letzterStopp != null && z.t - z.letzterStopp < 26;
        if (!gleiche) { z.druecktSeit = z.t; z.muedeGesagt = false; }
        z.drueckt = werId; z.naechster = null;
        z.druck.push({ von: rund(z.t), bis: null, wer: werId });
        if (z.ersteKompression == null) z.ersteKompression = rund(z.t);
        pauseZu();
    }
    function druckStart(werId) { if (z.drueckt) return; druckBeginn(werId); verteile(); }
    function pauseZu() { const p = z.pausen[z.pausen.length - 1]; if (p && p.bis == null) { p.bis = rund(z.t); p.dauer = rund(p.bis - p.von); } return p; }
    function druckStopp(grund) {
        if (!z.drueckt) return;
        z.druck[z.druck.length - 1].bis = rund(z.t);
        z.letzterDruecker = z.drueckt; z.letzterStopp = z.t; z.drueckt = null;
        z.pausen.push({ von: rund(z.t), bis: null, dauer: null, grund, analyse: 0, nr: z.kontrollen });
    }
    function vorstellen(sekunden) { z.n += Math.round(sekunden / TAKT); z.t = z.n * TAKT; }
    function abloesen(werId, kurz) { druckStopp('wechsel'); vorstellen(1); druckBeginn(werId); if (kurz) z.druck[z.druck.length - 1].kurz = true; }   // mitten in der Runde: kostet eine Sekunde
    // Wer soll nach der Kontrolle drücken? Nach fast 2 Minuten die ausgeruhte Person.
    function anderePerson() {
        const letzter = z.drueckt || z.letzterDruecker;
        const andere = ['nef', 'kollege', 'ich'].map(person).filter(p => p && p.id !== letzter);
        return (andere.find(p => !p.aufgabe) || andere[0]).id;
    }
    // Wie lange hat jemand zuletzt ohne echte Erholung gedrückt? Hier zählt auch das kurze Einspringen.
    function muede(id) {
        let summe = 0, bis = null;
        z.druck.filter(d => d.wer === id).forEach(d => {
            const e = d.bis == null ? z.t : d.bis;
            if (bis != null && d.von - bis < 26) summe += e - d.von; else summe = e - d.von;
            bis = e;
        });
        return bis != null && z.t - bis < 26 ? summe : 0;
    }
    function empfohlen() {
        const letzter = z.drueckt || z.letzterDruecker || 'kollege';
        if (!rs && letzter === 'ich' && !z.zugang && z.nef.da == null && muede('kollege') < 45) return 'kollege';       // dann hast du die Hände frei für den Zugang
        if (muede(letzter) < 45) return letzter;
        return ['nef', 'kollege', 'ich'].map(person).filter(p => p && p.id !== letzter).sort((a, b) => muede(a.id) - muede(b.id) || (a.aufgabe ? 1 : 0) - (b.aufgabe ? 1 : 0))[0].id;
    }

    // -------------------------------------------------------------- Aufgaben verteilen
    // Jede Person macht eine Sache nach der anderen. Muss jemand ran, der gerade drückt, löst eine freie Person ab.
    function verteile() {
        if (z.stopp || z.schockWartet || z.phase === 'rosc' || z.ende) return;
        for (let i = 0; i < z.warteschlange.length;) {
            const a = z.warteschlange[i], w = wer(a.typ, a.extra);
            if (!w.p || w.warten) { i++; continue; }
            z.warteschlange.splice(i, 1);
            let vor = '';
            if (w.abloesen) {                // kurze Ablösung: danach drückt die Person weiter
                const satz = w.durch.id === 'ich' ? 'Du drückst kurz.' : (w.durch.id === 'na' ? 'Die Notärztin' : w.durch.name) + ' drückt kurz für ' + (w.p.id === 'ich' ? 'dich' : w.p.name) + '.';
                if (a.rest != null) log(satz + (w.p.id === 'ich' ? ' Du machst das fertig.' : ' ' + w.p.name + ' macht das fertig.'), 'info'); else vor = satz + ' ';
                const wieder = z.zurueck ? z.zurueck.id : z.drueckt; abloesen(w.durch.id, true); z.zurueck = { id: wieder, ab: null };
            }
            beginne(w.p, a, vor);
        }
    }
    // Sekunden auf der Einsatzuhr. „echt“ rechnet mit, dass eine geplatzte Vene früher auffällt. Vorher angezeigt wird immer die normale Dauer.
    function dauer(typ, extra, echt) {
        if (typ === 'fragen') return FRAGEZEIT;
        if (typ === 'sehen') return sehen(extra).dauer;
        if (typ === 'behandeln') return ursache(extra).dauer;
        const a = D.AUFGABEN[typ];
        if (typ === 'iv' && echt && z.ivVersuche < (fall.ivFehlversuche || 0)) return a.fehlversuch;
        return typ === 'iv' && z.vorbereitet != null ? a.vorbereitet : a.dauer;
    }
    const amPatienten = a => a.typ === 'behandeln' ? ursache(a.extra).vorOrt : D.AUFGABEN[a.typ].patient;
    function beginne(p, a, vor) {
        const s = saetze(a.typ, a.extra), d = dauer(a.typ, a.extra, true);
        p.aufgabe = { typ: a.typ, extra: a.extra, rest: a.rest != null ? a.rest : d, dauer: d, team: !!a.team };
        if (a.rest == null) log((vor || '') + (p.id === 'ich' ? 'Du: „' + fuelle(s.ich, '', a.extra) + '“' : p.name + ': „' + fuelle(s.ok, '', a.extra) + '“'), 'start');
    }
    // Medikamente gehen vor: Ist nur eine Person frei, wartet zum Beispiel die Atemwegshilfe
    function auftrag(typ, extra) {
        const a = { typ, extra }, eilt = x => x.typ === 'adrGeben' || x.typ === 'amioGeben';
        const i = eilt(a) ? z.warteschlange.findIndex(x => !eilt(x)) : -1;
        if (i < 0) z.warteschlange.push(a); else z.warteschlange.splice(i, 0, a);
        verteile();
    }

    function fertig(p) {
        const a = p.aufgabe; p.aufgabe = null;
        const f = fuelle(saetze(a.typ, a.extra).fertig, '', a.extra), sagt = t => p.id === 'ich' ? t : p.name + ': „' + t + '“';
        switch (a.typ) {
            case 'notruf': z.nef.gerufen = rund(z.t); z.nef.ankunft = z.t + NEF_DAUER; log(f, 'gut'); break;
            case 'pads': z.pads = rund(z.t); log(aed ? 'Die Pads kleben. Der AED will messen.' : 'Die Pads kleben: rechts unter dem Schlüsselbein, links seitlich unter der Achsel.', 'gut'); break;
            case 'mund':
                z.mundT = rund(z.t);
                if (mundVoll()) log(sagt(fall.mund), 'warn'); else { z.mundFrei = rund(z.t); log(sagt(fall.mundSonst || f), 'gut'); }
                break;
            case 'absaugen':
                z.mundFrei = rund(z.t);
                if (z.beutel && !z.beatmung) { z.beatmung = 'bvm'; z.beatmungT = rund(z.t); log(f + ' Jetzt hebt sich der Brustkorb: 30 Mal drücken, 2 Mal beatmen.', 'gut'); } else log(sagt(f), 'gut');
                break;
            case 'bvm':
                if (mundVoll()) { z.beutel = true; log('Der Brustkorb hebt sich nicht. ' + (z.mundT == null ? 'Es kommt keine Luft an.' : fall.mund), 'warn'); }
                else { z.beatmung = 'bvm'; z.beatmungT = rund(z.t); log(f, 'gut'); }
                break;
            case 'kapno': z.kapno = rund(z.t); log(f, 'gut'); break;
            case 'sga':
                if (mundVoll()) { z.mundT = z.mundT == null ? rund(z.t) : z.mundT; log(fall.mund + ' Die Atemwegshilfe geht so nicht hinein. Erst absaugen.', 'warn'); break; }
                z.beatmung = 'sga'; z.sgaT = rund(z.t); if (z.beatmungT == null) z.beatmungT = rund(z.t); log(f, 'gut'); break;
            case 'tubus': z.tubus = rund(z.t); z.beatmung = 'sga'; if (z.sgaT == null) z.sgaT = rund(z.t); log(p.name + ': „' + f + '“', 'gut'); break;
            case 'iv':
                z.ivVersuche++;
                if (z.ivVersuche <= (fall.ivFehlversuche || 0)) log('Die Vene ist geplatzt. Der Zugang liegt nicht.', 'warn');
                else { z.zugang = 'iv'; z.zugangT = rund(z.t); log(f, 'gut'); }
                break;
            case 'io':
                z.zugang = 'io'; z.zugangT = rund(z.t); log(f, 'gut');
                if (z.ivVersuche === 0 && !fall.ivAussichtslos) hinweis('ioDirekt', 'Der Zugang ging gleich in den Knochen. Versuch zuerst die Vene. In den Knochen gehst du nach spätestens 2 Fehlversuchen.');
                break;
            case 'adrAuf': z.auf.adr++; log(sagt(f), 'gut'); break;
            case 'amioAuf': z.auf['amio' + a.extra]++; log(sagt(f), 'gut'); break;
            case 'adrGeben': gabe('adr', 1, f); break;
            case 'amioGeben': gabe('amio', a.extra, f); break;
            case 'vorbereiten': z.vorbereitet = rund(z.t); log(f, 'gut'); break;
            case 'uebergabe': if (p.id === 'na') log(z.uebergabe.danke, 'gut'); break;
            case 'vektor': z.vektorDa = rund(z.t); log(sagt(f), 'gut'); break;
            case 'sehen': z.befunde[a.extra] = { t: rund(z.t), text: (fall.sehen || {})[a.extra] || fall.sehenSonst || 'Nichts Auffälliges.' }; log(sagt(z.befunde[a.extra].text), 'info'); break;
            case 'behandeln': {
                const ok = RICHTIG.includes(a.extra);
                z.behandelt.push({ id: a.extra, t: z.t, ok, team: !!a.team });
                log(a.extra === RICHTIG[0] && fall.behandlung ? fall.behandlung : f + (ok || !ursache(a.extra).vorOrt ? '' : ' Es ändert sich nichts.'), ok ? 'gut' : 'info');
                break;
            }
        }
        verteile();
    }

    // -------------------------------------------------------------- Medikamente: richtig, zu früh, zu spät, falsch?
    const schonNach = n => n ? 'schon nach dem ' + n + '.' : 'noch vor dem 1.';
    function pruefeGabe(mittel, mg) {
        const flimmert = !!SCHOCKBAR[z.gesehen];
        if (mittel === 'adr') {
            const vorher = letzteAdr();
            if (!vorher) {
                if (z.gesehen == null) return { art: 'zuFrueh', id: 'adrOhneRhythmus', satz: 'Noch nicht. Sieh dir erst den Rhythmus an.', text: 'Adrenalin kam, bevor du den Rhythmus gesehen hast. Erst die Kontrolle zeigt, wann es dran ist.' };
                // Schocks der Serie zählen für das Adrenalin zusammen als einer (Niedersachsen, NUN 2026, S. 27)
                if (flimmert && serieMehr() && z.schocks - serieMehr() < regel.adrSchock) return { art: 'zuFrueh', id: 'adrFrueh', satz: 'Noch nicht. Die Schocks der Serie zählen für Adrenalin zusammen als ein Schock.', text: 'Adrenalin kam zu früh. Bei ' + flimmerName() + ' gibst du es in deinem Bundesland erst nach dem ' + regel.adrSchock + '. Schock. Die Schocks der Serie zählen dabei zusammen als ein Schock.' };
                if (flimmert && z.schocks < regel.adrSchock) return { art: 'zuFrueh', id: 'adrFrueh', satz: 'Noch nicht. Bei ' + flimmerName() + ' gibst du Adrenalin erst nach dem ' + regel.adrSchock + '. Schock.', text: 'Adrenalin kam ' + schonNach(z.schocks) + ' Schock. Bei ' + flimmerName() + ' gibst du es ' + (landBekannt ? 'in deinem Bundesland ' : '') + 'erst nach dem ' + regel.adrSchock + '. Schock.' };
            } else {
                const ab = z.t - vorher.t;
                if (ab < ADR_FRUEH) return { art: 'zuFrueh', id: ab < ADR_FRUEH - ADR_KNAPP ? 'adrAbstandKurz' : 'adrAbstandKnapp', satz: 'Noch nicht. Das letzte Adrenalin ist erst ' + uhr(ab) + ' Minuten her. Richtig ist ' + regel.abstandText + '.', text: 'Adrenalin kam schon nach ' + uhr(ab) + ' Minuten wieder. Richtig ist ' + regel.abstandText + '.' };
                if (ab > ADR_SPAET + ADR_ZUGABE) return { art: 'spaet', hinweis: 'adrSpaet', text: 'Zwischen zwei Adrenalingaben lagen ' + uhr(ab) + ' Minuten. Richtig ist ' + regel.abstandText + '.' };
            }
        } else {
            const nr = gegeben('amio').filter(x => x.art !== 'falsch').length + 1, soll = nr === 1 ? 300 : 150, ab = nr === 1 ? 3 : 5;
            if (!flimmert) return { art: 'falsch', id: 'amioFalsch', satz: 'Halt! Amiodaron hilft nur bei Kammerflimmern und pulsloser ventrikulärer Tachykardie.', text: 'Amiodaron hilft nur bei Kammerflimmern und pulsloser ventrikulärer Tachykardie.' };
            if (nr > 2) return { art: 'falsch', id: 'amioZuViel', satz: 'Halt! Amiodaron gibst du höchstens zweimal.', text: 'Amiodaron gibst du höchstens zweimal: 300 mg nach dem 3. und 150 mg nach dem 5. Schock.' };
            if (mg !== soll) return { art: 'falsch', id: 'amioDosis', satz: 'Halt! Nach dem ' + ab + '. Schock sind es ' + soll + ' Milligramm.', text: 'Amiodaron ' + mg + ' mg war die falsche Menge. Richtig sind ' + soll + ' mg nach dem ' + ab + '. Schock.' };
            if (z.schocks < ab) return { art: 'zuFrueh', id: 'amioFrueh', satz: 'Noch nicht. Amiodaron ' + soll + ' Milligramm kommt nach dem ' + ab + '. Schock.', text: 'Amiodaron kam ' + schonNach(z.schocks) + ' Schock. Richtig ist: nach dem ' + ab + '. Schock.' };
        }
        return { art: 'gut' };
    }
    function gabe(mittel, mg, text) {
        const u = pruefeGabe(mittel, mg);
        if (u.id) fehler(u.id, u.text); if (u.hinweis) hinweis(u.hinweis, u.text);
        z.gaben.push({ mittel, mg, t: rund(z.t), schocks: z.schocks, rhythmus: z.gesehen, art: u.art });
        log(text, u.id ? 'warn' : 'gut');
    }

    // -------------------------------------------------------------- Drehbuch: was macht das Herz?
    // Kein Würfeln. Ob der Kreislauf zurückkommt, hängt von Drücken, Pausen, Zeitpunkt und Ursache ab.
    function druckAnteil() {
        const start = z.erkanntT != null ? z.erkanntT : 0, ende = z.rosc != null ? z.rosc : z.t;
        if (ende - start <= 0) return 0;
        let s = 0; z.druck.forEach(d => { s += (d.bis == null ? z.t : d.bis) - d.von; });
        return Math.min(1, s / (ende - start));
    }
    const pausenLaenge = p => Math.max(0, (p.bis == null ? z.t - p.von : p.dauer) - p.analyse);
    const pauseLang = ab => z.pausen.filter(p => !p.rosc && pausenLaenge(p) > ab).length;
    function herzkonto() {
        let k = 0; const a = druckAnteil();
        if (a >= 0.82) k += 2; else if (a >= 0.7) k += 1;
        if (pauseLang(10.5) === 0) k += 1; else if (pauseLang(10.5) > 2) k -= 1;
        if (z.beatmung) k += 1;
        return k;                       // −1 … 4
    }
    const mittelDa = () => rs || (gegeben('adr').length > 0 && (z.schocks <= 3 || gegeben('amio').some(g => g.art === 'gut')));
    function kreislaufZurueck() { z.kreislauf = true; z.kreislaufSeit = z.t; }
    function nachSchock() {
        const n = verlauf.roscSchock || 4, k = herzkonto(), wird = (verlauf.nachSchock || {})[z.schocks];
        if (wird) { z.rhythmus = wird; return; }
        if (verlauf.rosc !== false && ((z.schocks >= n && k >= 3 && mittelDa()) || (z.schocks >= n + 1 && k >= 2) || (z.schocks >= n + 3 && k >= 1))) return kreislaufZurueck();
        if (k <= 0 && z.schocks >= 3) z.rhythmus = 'ASY';
    }
    function verlaufPruefen() {
        if (z.kreislauf || z.phase !== 'druecken' || !z.drueckt || SCHOCKBAR[z.rhythmus]) return;
        const adr = gegeben('adr')[0], b = z.behandelt.find(x => x.ok);
        const mittel = rs || (adr && z.t - adr.t > 45), ursacheOk = !verlauf.ursacheNoetig || (b && z.t - b.t > 25);
        if (verlauf.rosc !== false && mittel && ursacheOk && z.beatmung && herzkonto() >= 2 && z.kontrollen >= (verlauf.fruehestensKontrolle || 2) && rundeZeit() > 40) kreislaufZurueck();
        else if (z.rhythmus === 'PEA' && z.t > (verlauf.asyAb || 780)) z.rhythmus = 'ASY';
    }
    // Zeichen, dass der Kreislauf zurück ist (sichtbar für den Schüler)
    function zeichen() {
        const s = z.kreislauf ? z.t - z.kreislaufSeit : -1;
        return { co2: s > 30 && z.kapno != null && !!z.beatmung, bewegung: (aed || !!verlauf.bewegung) && s > (aed ? 40 : 60) };
    }
    function etco2() {
        if (z.kapno == null || !z.beatmung) return null;
        if (z.kreislauf) return Math.round(Math.min(44, 17 + Math.max(0, z.t - z.kreislaufSeit - 20) * 1.1));
        return Math.round(4 + (z.beatmung === 'sga' ? 15 : 13.5) * z.durchblutung);
    }

    // -------------------------------------------------------------- Zeit
    function tick(dt) { rest += dt; while (rest > TAKT - 1e-9 && !z.ende) { rest -= TAKT; schritt(); } }
    function schritt() {
        z.n++; z.t = z.n * TAKT;
        const dt = TAKT;
        // Durchblutung: baut sich beim Drücken langsam auf und fällt in jeder Pause schnell ab (Lektion 2.6)
        if (z.drueckt) {
            const seit = z.t - z.druecktSeit;
            z.guete = seit <= RUNDE + 10 ? 1 : Math.max(0.5, 1 - (seit - RUNDE - 10) / 160);
            if (seit > RUNDE + 25 && !z.muedeGesagt) { z.muedeGesagt = true; log(z.drueckt === 'ich' ? 'Du wirst müde. Lass dich bei der nächsten Kontrolle ablösen.' : person(z.drueckt).name + ' wird müde. Wechselt bei der nächsten Kontrolle.', 'warn'); }
            z.durchblutung += (z.guete - z.durchblutung) * dt / 16;
        } else z.durchblutung += ((z.kreislauf ? 1 : 0) - z.durchblutung) * dt / 6;

        if (z.defi.laedtBis != null && z.t >= z.defi.laedtBis) { z.defi.laedtBis = null; z.defi.geladen = true; z.defi.seit = z.t; log(z.schockWartet ? 'Der Defi ist geladen. Alle weg, dann schocken.' : 'Der Defi ist geladen.', 'gut'); }
        if (z.defi.geladen && z.drueckt && !z.schockWartet && z.t - z.defi.seit > ENTLAEDT_NACH) { z.defi.geladen = false; log('Der Defi hat sich selbst entladen.', 'warn'); }

        for (const p of z.personen.slice()) {
            if (!p.aufgabe || (z.stopp && amPatienten(p.aufgabe))) continue;
            p.aufgabe.rest -= dt;
            if (p.aufgabe.rest <= 0) fertig(p);
        }
        if (z.gespraech && !z.stopp && z.phase !== 'rosc') {
            z.gespraech.rest -= dt;
            if (z.gespraech.rest <= 0) { const x = z.gespraech.x; z.gespraech = null; z.befunde[x] = { t: rund(z.t), text: (fall.fragen || {})[x] || 'Das weiß hier niemand.' }; log(z.befunde[x].text, 'info'); }
        }
        if (z.nef.ankunft != null && z.nef.da == null && z.t >= z.nef.ankunft && !z.stopp && !z.schockWartet && z.phase === 'druecken') {
            z.nef.da = rund(z.t);
            teamDa();
            log('Das NEF ist da: die Notärztin und Kim. ' + (rtwRufen ? 'Der RTW kommt gleich nach.' : 'Jetzt seid ihr zu viert.'), 'gut');
            z.uebergabe = { offen: true, seit: z.t };
            verteile();
        }
        if (rs && z.nef.da != null && !z.stopp && !z.schockWartet && z.phase === 'druecken') alsTeam();
        if (z.nef.da != null && !z.anstoss && z.t - z.nef.da > 75 && z.drueckt && !z.schockWartet && !(z.uebergabe && z.uebergabe.offen) && !laeuft('uebergabe')) anstossen();
        if (z.zurueck && z.drueckt && !z.stopp && !z.schockWartet) {
            const p = person(z.zurueck.id), offen = p.aufgabe || z.warteschlange.length || p.id === z.drueckt;
            if (offen) z.zurueck.ab = null;
            else if (z.zurueck.ab == null) z.zurueck.ab = z.t + 4;
            else if (z.t >= z.zurueck.ab) { const satz = z.zurueck.neu ? 'Ich übernehme!' : 'Ich drücke wieder!'; z.zurueck = null; if (rundeZeit() < 95) { abloesen(p.id); log((p.id === 'ich' ? 'Du' : p.name) + ': „' + satz + '“', 'info'); } }
        }
        if (z.stopp) stoppLaeuft();
        const zn = zeichen();
        if (z.drueckt && zn.co2 && !z.co2Gesagt) { z.co2Gesagt = true; log(kollege() + ': „Das CO₂ steigt steil an!“', 'gut'); }
        if (z.drueckt && zn.bewegung && !z.bewegungGesagt) { z.bewegungGesagt = true; log(aed ? ER + ' bewegt sich und holt selbst Luft.' : ER + ' bewegt eine Hand.', 'gut'); }
        verlaufPruefen();
        // Lungenembolie: Mit dem richtigen Verdacht gibt die Notärztin ihr Mittel. Danach wird weitergedrückt, die Übung endet hier.
        // Intubiert sie gerade, wartet das Ende, bis der Tubus liegt (und kurz zu sehen war).
        const tubusOffen = laeuft('tubus') || z.tubus != null && z.t - z.tubus < 10;
        if (fall.lyse && z.lyseT == null && z.nef.da != null && z.drueckt && !z.schockWartet && !(z.uebergabe && z.uebergabe.offen) && !laeuft('uebergabe') && z.verdacht && z.verdacht.richtig) { z.lyseT = rund(z.t); log('Notärztin: „' + fall.lyse + '“', 'gut'); }
        if (z.lyseT != null && z.drueckt && !z.schockWartet && !tubusOffen && z.t - z.lyseT > 60) return beenden('zeit');
        if (z.phase === 'druecken' && z.drueckt && !tubusOffen && z.t > (fall.hoechstdauer || 1200)) beenden('zeit');
    }
    // Die Notärztin fragt einmal nach dem Wichtigsten, was noch fehlt
    function anstossen() {
        const flimmert = !!SCHOCKBAR[z.gesehen];
        let id = null, satz = '';
        if (!rs && !gegeben('adr').length && (!flimmert || z.schocks >= regel.adrSchock + serieMehr())) { id = 'adr'; satz = 'Hat er schon Adrenalin bekommen?'; }
        else if (!rs && flimmert && z.schocks >= 3 && !gegeben('amio').length) { id = 'amio'; satz = 'Hat er schon Amiodaron bekommen?'; }
        else if (fall.lyse || verlauf.ursacheNoetig && !z.behandelt.some(b => b.ok) && !laeuft('behandeln')) {
            // Ist der richtige Verdacht schon genannt, fragt sie nicht mehr danach. Beim Rettungssanitäter behandelt dann ihr Team.
            if (!(z.verdacht && z.verdacht.richtig)) { id = 'ursache'; satz = 'Habt ihr eine Idee zur Ursache? ' + (fall.tipp || ''); }
            else if (!rs && !fall.lyse) { id = 'behandeln'; satz = 'Ihr kennt die Ursache. Behandelt sie jetzt.'; }
        }
        z.anstoss = { id, t: rund(z.t) };
        if (id) log('Notärztin: „' + (fall.w ? satz.replace('Hat er', 'Hat sie') : satz).trim() + '“', 'info');
    }
    function stoppLaeuft() {
        const s = z.stopp;
        if (s.analyseBis != null && z.t >= s.analyseBis) {
            s.analyseBis = null; s.analyse = schockbar() ? 'schock' : 'kein'; s.entscheid = s.analyse;
            if (s.analyse === 'schock') { z.defi.geladen = true; z.defi.seit = z.t; }
            z.entscheidungen.push({ nr: z.kontrollen, t: rund(z.t), was: s.analyse, rhythmus: z.gesehen, richtig: true, geraet: true });
            log(s.analyse === 'schock' ? 'AED: „Schock empfohlen.“' : 'AED: „Kein Schock empfohlen.“', 'info');
        }
        if (s.pulsBis != null && z.t >= s.pulsBis) {
            s.pulsBis = null; s.puls = z.kreislauf ? 'ja' : 'nein';
            log(aed ? (z.kreislauf ? ER + ' atmet wieder normal.' : 'Keine normale Atmung.') : (z.kreislauf ? 'Der Puls ist da!' : 'Kein Puls.'), z.kreislauf ? 'gut' : 'warn');
        }
        if (s.analyseBis != null || s.puls === 'ja') return;
        // Niemand drückt: Alex mahnt erst und drückt dann von selbst weiter
        const lang = pausenLaenge(z.pausen[z.pausen.length - 1]);
        if (lang > MAHNEN_NACH && !s.gemahnt) { s.gemahnt = true; log(kollege() + ': „Zehn Sekunden! Soll ich weiterdrücken?“', 'warn'); }
        if (lang > VON_SELBST_NACH && s.pulsBis == null) {
            const vergessen = s.entscheid === 'schock' && !s.schock && (aed || SCHOCKBAR[z.gesehen]);          // steht dann als vergessener Schock in der Auswertung
            if (!vergessen) fehler('zoegern', 'Um ' + uhr(z.t - VON_SELBST_NACH) + ' hat ' + VON_SELBST_NACH + ' Sekunden lang niemand gedrückt. Dann hat ' + kollege() + ' von selbst weitergemacht.');
            if (!s.entscheid) z.entscheidungen.push({ nr: z.kontrollen, t: rund(z.t), was: 'keine', rhythmus: z.gesehen, richtig: false });
            log(kollege() + ': „Ich drücke weiter!“', 'warn');
            s.entscheid = s.entscheid || 'keine'; weiter('kollege', true);
        }
    }
    // Im RS-Simulator übernimmt das Notarzt-Team die erweiterten Maßnahmen von selbst
    function alsTeam() {
        const frei = () => [person('nef'), person('na')].find(p => p && !p.aufgabe && p.id !== z.drueckt);
        const macht = (typ, extra) => { const n = !laeuft(typ, extra) && frei(); if (n) beginne(n, { typ, extra, team: true }); };
        if (!z.zugang) { if (!laeuft('iv') && !laeuft('io')) auftrag(z.ivVersuche >= 2 ? 'io' : 'iv'); return; }
        const a = letzteAdr(), flimmert = !!SCHOCKBAR[z.gesehen], faellig = !zeichen().co2 && (a ? z.t - a.t > 190 : (!flimmert || z.schocks >= regel.adrSchock));
        if (faellig && !laeuft('adrGeben')) {
            if (z.auf.adr > 0) { if (!a || z.t - a.t > ADR_DRAN) { z.auf.adr--; auftrag('adrGeben'); } }
            else if (!laeuft('adrAuf')) {
                if (!z.anweisung) { z.anweisung = { typ: 'adrAuf', seit: z.t }; log('Notärztin: „Zieh bitte Adrenalin auf, 1 Milligramm.“', 'info'); }
                else if (z.t - z.anweisung.seit > 30) {
                    const n = frei();
                    if (n) { z.anweisung = null; hinweis('anweisung', 'Die Notärztin hat dich um Adrenalin gebeten. Wiederhole eine Ansage laut und führe sie gleich aus.'); beginne(n, { typ: 'adrAuf' }); }
                }
            }
        }
        const menge = flimmert && z.schocks >= 3 && !gegeben('amio').length ? 300 : flimmert && z.schocks >= 5 && gegeben('amio').length === 1 ? 150 : 0;
        if (menge && a && !laeuft('amioGeben', menge)) { if (z.auf['amio' + menge] > 0) { z.auf['amio' + menge]--; auftrag('amioGeben', menge); } else macht('amioAuf', menge); }
        // Die Ursache behandelt das Notarzt-Team: gleich, wenn du sie nennst, sonst findet es sie später selbst
        const u = RICHTIG.map(ursache).find(x => x.vorOrt && x.nur);
        if (u && !z.behandelt.some(b => b.ok) && !(z.uebergabe && z.uebergabe.offen) && (z.verdacht && z.verdacht.richtig || z.t - z.nef.da > 100)) macht('behandeln', u.id);
        if (z.beatmung === 'bvm' && !regel.atemwegBeiBedarf && !laeuft('sga')) auftrag('sga');
        else if ((z.beatmung === 'sga' || z.beatmung && regel.atemwegBeiBedarf) && z.kapno == null) macht('kapno');
    }

    // Wohin darf man vorspulen? Bis zum nächsten Ereignis, nie an einer Entscheidung vorbei.
    function vorspulZiel() {
        if (z.phase !== 'druecken' || z.stopp || z.schockWartet || !z.drueckt || z.offenerRhythmus || zeichen().bewegung || (z.uebergabe && z.uebergabe.offen) || z.anweisung) return null;
        const rz = rundeZeit(), laden = !aed && !regel.ohneVorladen && SCHOCKBAR[z.gesehen] && !z.defi.geladen && z.defi.laedtBis == null;
        const bis = laden ? LADEN_AB : STOPP_AB + 1;
        if (rz != null && rz >= bis - 1) return null;
        if (rz == null) return null;                            // erst Pads kleben und einmal nachsehen, dann vorspulen
        const ziele = [];
        z.personen.forEach(p => { if (p.aufgabe) ziele.push(z.t + p.aufgabe.rest + 0.05); });
        if (z.gespraech) ziele.push(z.t + z.gespraech.rest + 0.05);
        if (z.rundeSeit != null) ziele.push(z.rundeSeit + bis);
        // Mit Hilfe hält es an, sobald Adrenalin wieder dran ist. Ohne Hilfe nur zur Halbzeit, ohne Hinweis.
        const adr = letzteAdr();
        if (hilfe && !rs && adr && !zeichen().co2 && !laeuft('adrAuf') && !laeuft('adrGeben')) ziele.push(adr.t + (z.auf.adr ? ADR_DRAN : ADR_BALD) + 1);
        if (rs && z.nef.da != null && adr) ziele.push(adr.t + 190.1);          // dann bittet die Notärztin wieder um Adrenalin
        if (!hilfe && z.rundeSeit != null) ziele.push(z.rundeSeit + 60);
        if (z.nef.ankunft != null && z.nef.da == null) ziele.push(z.nef.ankunft + 0.05);
        if (z.kreislauf && !zeichen().co2 && z.kapno != null) ziele.push(z.kreislaufSeit + 30.2);
        if (z.kreislauf && (aed || verlauf.bewegung)) ziele.push(z.kreislaufSeit + (aed ? 40.2 : 60.2));
        const n = ziele.filter(x => x > z.t + 0.02).sort((a, b) => a - b)[0];
        return n != null && n - z.t > 2 ? n : null;
    }
    // Haben alle zu tun, läuft die Uhr von selbst vor. Bis hierhin: Jemand ist fertig, eine Antwort kommt, das NEF kommt,
    // der Kreislauf zeigt sich oder die Kontrolle steht an. null = die Uhr läuft normal.
    function naechsterHalt() {
        if (z.phase === 'erkennen') { const p = person('ich'); return p.aufgabe ? z.t + p.aufgabe.rest + 0.05 : null; }
        if (z.phase !== 'druecken' || z.stopp || z.schockWartet || !z.drueckt || z.offenerRhythmus || zeichen().bewegung || (z.uebergabe && z.uebergabe.offen) || z.anweisung) return null;
        const rz = rundeZeit(), laden = !aed && !regel.ohneVorladen && SCHOCKBAR[z.gesehen] && !z.defi.geladen && z.defi.laedtBis == null, ziele = [];
        if (serieOffen() && rz != null && rz < 15) return null;                       // Zeit lassen, um gleich noch einmal nachzusehen (Schockserie)
        z.personen.forEach(p => { if (p.aufgabe) ziele.push(z.t + p.aufgabe.rest + 0.05); });
        if (z.gespraech) ziele.push(z.t + z.gespraech.rest + 0.05);
        if (z.defi.laedtBis != null) ziele.push(z.defi.laedtBis + 0.05);
        if (rz != null) { if (rz >= STOPP_AB - 0.1) return null; ziele.push(z.rundeSeit + (laden && rz < LADEN_AB - 0.1 ? LADEN_AB : STOPP_AB)); }
        if (z.nef.ankunft != null && z.nef.da == null) ziele.push(z.nef.ankunft + 0.05);
        if (z.kreislauf && !zeichen().co2 && z.kapno != null) ziele.push(z.kreislaufSeit + 30.2);
        if (z.kreislauf && (aed || verlauf.bewegung)) ziele.push(z.kreislaufSeit + (aed ? 40.2 : 60.2));
        const n = ziele.filter(x => x > z.t + 0.02).sort((a, b) => a - b)[0];
        return n != null ? n : null;
    }

    // -------------------------------------------------------------- Was geht gerade?
    // Antwort: { ok, grund } – der Grund ist ein ganzer Satz für den Schüler
    function moeglich(a, x) {
        if (z.ende) return nein('Die Übung ist beendet.');
        const d = z.phase === 'druecken', vorher = z.phase === 'erkennen', erst = 'Zuerst muss jemand drücken.';
        switch (a) {
            case 'ansprechen': return vorher && z.angesprochen == null ? ja : nein('Das hast du schon gemacht.');
            case 'mund': return z.mundT != null ? nein('Das hast du schon gemacht.') : laeuft('mund') ? nein('Es wird gerade nachgesehen.') : vorher && z.atemcheck ? nein('Du prüfst schon die Atmung.') : z.beatmung === 'sga' ? nein('Die Atemwegshilfe sitzt schon.') : ja;
            case 'absaugen': return laeuft('absaugen') ? nein('Es wird gerade abgesaugt.') : z.mundT == null ? nein('Sieh erst in den Mund.') : !mundVoll() ? nein('Der Mund ist frei.') : vorher && z.atemcheck ? nein('Du prüfst schon die Atmung.') : ja;
            case 'atmung': return !vorher || z.atemcheck ? nein('Das hast du schon gemacht.') : person('ich').aufgabe ? nein('Erst der Mund, dann die Atmung.') : ja;
            case 'atemurteil': return z.atemcheck && !z.atemurteil ? ja : nein();
            case 'druecken': return !z.drueckt && !z.stopp && (vorher || d) ? ja : nein('Es wird schon gedrückt.');
            case 'notruf': return z.nef.gerufen != null || laeuft('notruf') ? nein('Der Notarzt ist schon gerufen.') : ja;
            case 'pads': return !d ? nein(erst) : z.pads != null ? nein('Die Pads kleben schon.') : laeuft('pads') ? nein('Die Pads werden gerade geklebt.') : ja;
            case 'bvm': return !d ? nein(erst) : z.beatmung || laeuft('bvm') ? nein('Die Beatmung läuft schon.') : ja;
            case 'kapno': return !d ? nein(erst) : z.kapno != null || laeuft('kapno') ? nein('Die Kapnographie ist schon dran.') : !z.beatmung && !laeuft('bvm') ? nein(z.beutel ? 'Erst muss Luft ankommen.' : 'Erst beatmen, dann die Kapnographie anschließen.') : ja;
            case 'sga': return rs ? nein(NUR_NOTSAN) : !d ? nein(erst) : z.beatmung === 'sga' ? nein(z.tubus != null ? 'Der Tubus liegt schon.' : 'Die Atemwegshilfe sitzt schon.') : laeuft('sga') || laeuft('tubus') ? nein(laeuft('sga') ? 'Die Atemwegshilfe wird gerade eingelegt.' : 'Die Notärztin intubiert gerade.') : !z.beatmung && !laeuft('bvm') ? nein(z.beutel ? 'Erst muss der Mund frei sein.' : 'Beginne mit Beutel und Maske.') : ja;
            case 'tubus': return rs ? nein('Das entscheidet die Notärztin.') : !d ? nein(erst) : z.tubus != null ? nein('Der Tubus liegt schon.') : laeuft('tubus') ? nein('Die Notärztin intubiert gerade.') : !person('na') ? nein('Macht die Notärztin, sobald sie da ist.') : !z.beatmung ? nein('Beginne mit Beutel und Maske.') : laeuft('sga') ? nein('Die Atemwegshilfe wird gerade eingelegt.') : z.kapno == null ? nein('Erst die Kapnographie anschließen.') : ja;
            case 'iv': case 'io': return rs ? nein(NUR_NOTSAN) : !d ? nein(erst) : z.zugang ? nein('Der Zugang liegt schon.') : laeuft('iv') || laeuft('io') ? nein('Der Zugang wird gerade gelegt.') : ja;
            case 'adrAuf': return rs && !(z.anweisung && z.anweisung.typ === 'adrAuf') ? nein('Aufziehen darfst du auf Ansage der Notärztin.') : !d ? nein(erst) : z.auf.adr > 0 ? nein('Adrenalin ist schon aufgezogen.') : laeuft('adrAuf') ? nein('Adrenalin wird gerade aufgezogen.') : ja;
            case 'adrGeben': return rs ? nein(NUR_NOTSAN) : !d ? nein(erst) : laeuft('adrGeben') ? nein('Adrenalin wird gerade gegeben.') : z.auf.adr < 1 ? nein('Erst aufziehen.') : !z.zugang ? nein('Ohne Zugang geht das nicht.') : ja;
            case 'amioAuf': return rs ? nein(NUR_NOTSAN) : !d ? nein(erst) : z.auf['amio' + x] > 0 ? nein('Das ist schon aufgezogen.') : laeuft('amioAuf', x) ? nein('Das wird gerade aufgezogen.') : ja;
            case 'amioGeben': return rs ? nein(NUR_NOTSAN) : !d ? nein(erst) : laeuft('amioGeben', x) ? nein('Das wird gerade gegeben.') : !(z.auf['amio' + x] > 0) ? nein('Erst aufziehen.') : !z.zugang ? nein('Ohne Zugang geht das nicht.') : ja;
            case 'vorbereiten': return !d ? nein(erst) : z.vorbereitet != null || laeuft('vorbereiten') ? nein('Das liegt schon bereit.') : z.zugang ? nein('Der Zugang liegt schon.') : ja;
            case 'vektor': return aed ? nein() : !d ? nein(erst) : z.vektorDa != null ? nein('Die neuen Pads liegen schon bereit.') : laeuft('vektor') ? nein('Die neuen Pads werden gerade bereitgelegt.') : z.schocks < 3 || !SCHOCKBAR[z.gesehen] ? nein('Das kommt erst nach 3 Schocks ohne Erfolg.') : z.personen.length < (regel.vektorAb || 2) ? nein('In deinem Bundesland braucht ihr dafür mehr als 2 Leute.') : ja;
            case 'fragen': return z.befunde[x] ? nein('Das hast du schon gefragt.') : z.gespraech ? nein('Warte kurz auf die Antwort.') : ja;
            case 'sehen': return !d ? nein(erst) : z.befunde[x] ? nein('Schon nachgesehen.') : laeuft('sehen', x) ? nein('Es wird gerade nachgesehen.') : ja;
            case 'vermuten': return !d ? nein(erst) : ja;
            case 'behandeln': return !d ? nein(erst) : laeuft('behandeln') ? nein('Das läuft schon.') : z.behandelt.some(b => b.id === x) ? nein('Das ist schon erledigt.') : rs && ursache(x).nur ? nein(NUR_NOTSAN) : ursache(x).zugang && !z.zugang && !ohneZugang(x) ? nein('Dafür braucht ihr erst einen Zugang.') : ja;
            case 'laden': return aed ? nein('Der AED lädt von selbst.') : !d || z.stopp ? nein() : z.pads == null ? nein('Erst die Pads kleben.') : z.defi.geladen ? nein('Der Defi ist schon geladen.') : z.defi.laedtBis != null ? nein('Der Defi lädt schon.') : ja;
            case 'stopp': return !d || !z.drueckt ? nein('Es wird gerade nicht gedrückt.') : z.pads == null ? nein(aed ? 'Ohne Pads kann der AED nicht messen.' : 'Ohne Pads siehst du keinen Rhythmus.') : z.schockWartet ? nein('Der Defi lädt gerade.') : ja;
            case 'entscheiden': return z.stopp && !z.stopp.entscheid && z.stopp.analyseBis == null ? ja : nein();
            case 'puls': return z.stopp && z.stopp.pulsBis == null && z.stopp.puls == null && z.stopp.analyseBis == null ? ja : nein();
            case 'ansagen': return (z.schockWartet && z.defi.geladen) || (z.stopp && z.stopp.entscheid === 'schock' && !z.stopp.schock && !z.angesagt) ? ja : nein(z.schockWartet ? 'Der Defi lädt noch.' : '');
            case 'schock': return z.schockWartet ? (z.defi.geladen ? ja : nein('Der Defi lädt noch.')) : !z.stopp || z.stopp.entscheid !== 'schock' ? nein() : z.stopp.schock ? nein('Der Schock ist schon abgegeben.') : !z.defi.geladen ? nein('Der Defi ist noch nicht geladen.') : ja;
            case 'weiter': return z.stopp && z.stopp.entscheid && z.stopp.pulsBis == null && z.stopp.analyseBis == null ? ja : nein();
            case 'rosc': return z.stopp && z.stopp.puls === 'ja' ? ja : nein();
            case 'uebergabe': return z.uebergabe && z.uebergabe.offen ? ja : nein();
            case 'nennen': return z.offenerRhythmus ? ja : nein();
            default: return nein();
        }
    }

    // -------------------------------------------------------------- Mit Hilfe: Alex hält dich auf, bevor ein Fehler passiert
    // satz = das sagt Alex · lehre = steht später in der Auswertung
    const KEINE_ATMUNG = fall.atmung ? 'Einzelnes Schnappen ist keine normale Atmung.' : 'Der Brustkorb bewegt sich nicht. Das ist keine normale Atmung.';
    function einwand(a, x) {
        const flimmern = z.rhythmus === 'VF' ? 'Das Zittern ist Kammerflimmern.' : 'Das ist eine ventrikuläre Tachykardie ohne Puls.';
        switch (a) {
            case 'atmung':
                if (z.nef.gerufen == null && !laeuft('notruf')) return { id: 'notrufVorher', satz: 'Warte, ruf erst ' + (rtwRufen ? 'RTW und Notarzt' : 'den Notarzt') + '.', lehre: 'Keine Reaktion heißt: sofort ' + (rtwRufen ? 'RTW und Notarzt' : 'den Notarzt') + ' rufen, noch vor der Atemkontrolle.' };
                return einwand('bvm');
            case 'bvm':                      // auch vor der Beatmung: erst muss der Mund frei sein
                if (z.mundT == null) return { id: 'mundVorher', satz: 'Warte, sieh erst in den Mund.', lehre: 'Bevor du die Atmung prüfst oder beatmest, siehst du in den Mund.' };
                return mundVoll() && !laeuft('absaugen') ? { id: 'mundVoll', satz: 'Halt! Erst absaugen, sonst läuft es in die Lunge.', lehre: 'Liegt etwas im Mund, saugst du es ab, bevor du den Kopf überstreckst und beatmest.' } : null;
            case 'druecken': {               // vor dem ersten Druck: ansprechen, Notruf, Mund, Atmung. Läuft die Atemkontrolle schon, darf gedrückt werden.
                if (z.phase !== 'erkennen' || z.atemcheck || z.bewahrt.some(b => b.id === 'ungeprueft')) return null;       // nur einmal aufhalten: Drücken ist nie falsch
                const teile = [];
                if (z.angesprochen == null) teile.push('ansprechen');
                if (z.nef.gerufen == null && !laeuft('notruf')) teile.push((rtwRufen ? 'RTW und Notarzt' : 'den Notarzt') + ' rufen');
                if (z.mundT == null) teile.push('in den Mund sehen'); else if (mundVoll() && !laeuft('absaugen')) teile.push('absaugen');
                return { id: 'ungeprueft', satz: 'Warte. Erst ' + (teile.length ? teile.join(', ') + ' und die Atmung prüfen.' : 'die Atmung prüfen, höchstens 10 Sekunden.'), lehre: 'Vor dem ersten Druck prüfst du die Atmung, höchstens 10 Sekunden.' };
            }
            case 'atemurteil': return x === 'normal' ? { id: 'atmungFalsch', satz: 'Warte. ' + KEINE_ATMUNG, lehre: KEINE_ATMUNG } : null;
            case 'stopp': { const rz = rundeZeit(); return rz != null && rz < ZU_FRUEH_BIS && !zeichen().bewegung && !serieOffen() && !(regel.pulsBeiCo2 && !aed && zeichen().co2) ? { id: 'zuFrueh', satz: aed ? 'Noch nicht. Erst 2 Minuten drücken, dann den AED messen lassen.' : 'Noch nicht. Erst 2 Minuten drücken, dann nachsehen.', lehre: aed ? 'Erst 2 Minuten drücken, dann den AED messen lassen.' : 'Erst 2 Minuten drücken, dann den Rhythmus prüfen.' } : null; }
            case 'entscheiden':
                if (x === 'schock' && !schockbar()) return geordnet() ? { id: 'schockFalsch', satz: 'Halt! Das sind geordnete Zacken. Taste erst den Puls.', lehre: 'Ein geordneter Rhythmus wird nicht geschockt. Erst den Puls tasten.' } : { id: 'schockFalsch', satz: 'Halt! Das ist eine Nulllinie. Hier hilft kein Schock.', lehre: 'Eine Nulllinie wird nicht geschockt.' };
                if (x === 'kein' && schockbar()) return { id: 'schockVerpasst', satz: 'Warte! ' + flimmern + ' Das braucht einen Schock.', lehre: 'Kammerflimmern und pulslose ventrikuläre Tachykardie werden geschockt.' };
                if (x === 'kein' && pulsDran() && !weiterErlaubt()) return { id: 'pulsVergessen', satz: 'Warte! Das ist ein geordneter Rhythmus. Taste erst den Puls.', lehre: 'Bei einem geordneten Rhythmus tastest du den Puls.' };
                if (x === 'puls' && !geordnet()) return { id: 'pulsUnnoetig', satz: 'Nicht den Puls tasten! ' + (schockbar() ? flimmern : 'Das ist eine Nulllinie.'), lehre: 'Den Puls tastest du nur bei einem geordneten Rhythmus.' };
                return null;
            case 'puls': return z.stopp && z.stopp.schock ? { id: 'pulsNachSchock', satz: 'Nein, jetzt sofort weiterdrücken!', lehre: 'Nach dem Schock wird sofort weitergedrückt, ohne Pulskontrolle.' } : null;
            case 'weiter': return z.stopp && z.stopp.puls === 'ja' ? aed ? { id: 'drueckenTrotzPuls', satz: 'Halt! ' + ER + ' atmet wieder. Nicht mehr drücken.', lehre: 'Atmet jemand wieder normal, hörst du auf zu drücken.' } : { id: 'drueckenTrotzPuls', satz: 'Halt! Der Puls ist da. Nicht mehr drücken.', lehre: 'Ist der Puls da, hörst du auf zu drücken.' } : null;
            case 'adrGeben': { const u = pruefeGabe('adr', 1); return u.id ? { id: u.id, satz: u.satz, lehre: u.id === 'adrOhneRhythmus' ? 'Erst den Rhythmus ansehen, dann über Adrenalin entscheiden.' : u.id === 'adrFrueh' ? 'Bei ' + flimmerName() + ' kommt Adrenalin erst nach dem ' + regel.adrSchock + '. Schock.' + (serieMehr() ? ' Die Schocks der Serie zählen dabei zusammen als ein Schock.' : '') : 'Adrenalin gibst du ' + regel.abstandText + '.' } : null; }
            case 'amioGeben': { const u = pruefeGabe('amio', x); return u.id ? { id: u.id, satz: u.satz, lehre: 'Amiodaron gibst du nur bei Kammerflimmern: 300 mg nach dem 3. und 150 mg nach dem 5. Schock.' } : null; }
            // Eingriffe am Patienten nur mit einem passenden Hinweis. Beatmung und Sauerstoff prüfen darf man immer, melden auch.
            case 'behandeln': { const u = ursache(x); return u.eingriff && !RICHTIG.includes(x) ? { id: 'behandeltBlind', satz: 'Warte. Dafür spricht bisher nichts. Frag und sieh erst nach.', lehre: 'Erst fragen und nachsehen, dann behandeln.' } : null; }
            case 'io': return z.ivVersuche === 0 && !fall.ivAussichtslos ? { id: 'ioDirekt', satz: 'Versuch zuerst die Vene.', lehre: 'Der Zugang kommt zuerst in die Vene. In den Knochen gehst du nach spätestens 2 Fehlversuchen.' } : null;
            default: return null;
        }
    }

    // -------------------------------------------------------------- Aktionen
    // werId: wer danach drückt (nur bei „entscheiden kein“ und „weiter“)
    function tu(a, x, werId) {
        const m = moeglich(a, x);
        if (!m.ok) return m;
        aktionen.push({ n: z.n, a, x, w: werId });
        if (hilfe) {
            const e = einwand(a, x);
            if (e) { z.bewahrt.push({ id: e.id, t: rund(z.t), lehre: e.lehre }); log(kollege() + ': „' + e.satz + '“', 'warn'); letzteMeldung.einwand = true; return { ok: false, grund: e.satz, einwand: true }; }
        }
        switch (a) {
            case 'ansprechen': z.angesprochen = rund(z.t); log('Du: „Hallo, hören Sie mich?“ Keine Antwort, keine Bewegung.', 'warn'); break;
            case 'atmung': z.atemcheck = { seit: z.t, ohneNotruf: z.nef.gerufen == null && !laeuft('notruf') }; log('Du überstreckst den Kopf, hebst das Kinn und schaust auf den Brustkorb.', 'start'); break;
            case 'atemurteil': {
                const s = z.t - z.atemcheck.seit; z.atemurteil = x; z.atemcheck.dauer = rund(s);
                if (x === 'normal') fehler('atmungFalsch', KEINE_ATMUNG + ' Es zählt als Kreislaufstillstand.');
                if (s > 11) hinweis('atmungLang', 'Die Atemkontrolle hat ' + Math.round(s) + ' Sekunden gedauert. Erlaubt sind höchstens 10.');
                z.urteilT = rund(z.t); if (z.erkanntT == null || !beobachtet) z.erkanntT = rund(z.t);
                log(x === 'normal' ? kollege() + ': „' + ER + ' wird blau! Das ist keine normale Atmung.“' : 'Keine normale Atmung: Kreislaufstillstand.', 'warn'); verteile(); break;
            }
            case 'druecken':
                if (z.phase !== 'druecken') { if (z.erkanntT == null) z.erkanntT = rund(z.t); if (z.atemcheck && !z.atemurteil) z.atemurteil = 'offen'; z.phase = 'druecken'; }
                log(x === 'ich' ? 'Du: „Kreislaufstillstand! Ich drücke.“' : 'Du: „Kreislaufstillstand! ' + person(x || 'kollege').name + ', drück!“', 'gut');
                druckStart(x || 'kollege'); break;
            case 'adrAuf': if (rs) { z.anweisung = null; z.befolgt++; } auftrag(a); break;
            case 'adrGeben': z.auf.adr--; auftrag(a); break;
            case 'amioGeben': z.auf['amio' + x]--; auftrag(a, x); break;
            case 'fragen': { const f = D.FRAGEN.find(q => q.id === x); z.gespraech = { x, rest: FRAGEZEIT }; log('Du: „' + (fall.w && f.frageW || f.frage) + '“', 'start'); break; }
            case 'vermuten': z.verdacht = { id: x, t: rund(z.t), richtig: RICHTIG.includes(x), belegt: !!fall.lageBeleg || !BELEGE.length || BELEGE.some(b => z.befunde[b]) }; z.verdachtListe.push(z.verdacht); log('Du: „Ich denke an ' + ursache(x).denk + '.“', 'info'); break;
            case 'laden': z.defi.laedtBis = z.t + LADEZEIT; log('Du: „Ich lade, weiterdrücken!“', 'start'); break;
            case 'stopp': stopp(); break;
            case 'entscheiden': entscheide(x, werId); break;
            case 'puls': pulsTasten(); break;
            case 'ansagen': if (z.schockWartet) schockPause(); z.angesagt = true; log(WEG(), 'start'); break;
            case 'schock': if (z.schockWartet) schockPause(); schock(); break;
            case 'weiter': weiter(werId || x); break;
            case 'rosc': rosc(); break;
            case 'uebergabe': uebergeben(x); break;
            case 'nennen': { const n = z.offenerRhythmus; n.antwort = x; n.richtig = x === 'unklar' ? null : x === n.rhythmus; z.offenerRhythmus = null; return { ok: true, richtig: n.richtig, soll: n.rhythmus }; }
            default: auftrag(a, x);
        }
        return ja;
    }

    // Beutel und Maske müssen weg, an der Atemwegshilfe bleibt der Beutel dran (Lektion 2.6)
    const WEG = () => 'Du: „' + (z.beatmung === 'bvm' ? 'Alle weg vom Patienten, Sauerstoff weg!' : 'Alle weg vom Patienten!') + '“';
    function stopp() {
        const seit = rundeZeit(), zn = zeichen(), frueh = seit != null && seit < ZU_FRUEH_BIS && !zn.bewegung && !serieOffen();
        z.kontrollen++; z.angesagt = false; z.offenerRhythmus = null; z.zurueck = null;
        z.stopp = { nr: z.kontrollen, seit: z.t, entscheid: null, analyseBis: null, analyse: null, pulsBis: null, puls: null, schock: false, vorgeladen: z.defi.geladen };
        if (frueh) {
            if (zn.co2 && regel.pulsBeiCo2 && !aed) { /* dort ausdrücklich vorgesehen (Hessen K12) */ }
            else if (zn.co2) hinweis('co2Allein', 'Das CO₂ stieg an. Das ist ein gutes Zeichen, aber allein noch kein Grund, das Drücken zu unterbrechen.');
            else fehler('zuFrueh', 'Um ' + uhr(z.t) + ' hast du schon nach ' + uhr(seit) + ' Minuten ' + (aed ? 'gestoppt. Erst 2 Minuten drücken, dann den AED messen lassen.' : 'nachgesehen. Erst 2 Minuten drücken, dann den Rhythmus prüfen.'));
        }
        if (seit != null && seit > RUNDE + 30) hinweis('kontrolleSpaet', 'Zwischen zwei Kontrollen lagen ' + uhr(seit) + ' Minuten. Richtig sind 2 Minuten.');
        druckStopp('kontrolle'); z.pausen[z.pausen.length - 1].geladen = z.defi.geladen;
        z.gesehen = z.kreislauf ? 'ROSC' : z.rhythmus;
        z.namen.push({ nr: z.kontrollen, t: rund(z.t), rhythmus: z.gesehen, antwort: null, richtig: null });
        if (aed && !zn.bewegung) { z.stopp.analyseBis = z.t + ANALYSE; z.pausen[z.pausen.length - 1].analyse = ANALYSE; log('AED: „Analyse läuft. Patienten nicht berühren.“', 'info'); }
        else if (aed) { log('Du: „Stopp! Ich prüfe die Atmung.“', 'start'); entscheide('puls'); }
        else {
            const kleben = z.vektorDa != null && z.vektorT == null; if (kleben) z.vektorT = rund(z.t);
            log('Du: „Stopp!“ Alle Hände sind weg.' + (kleben ? ' ' + kollege() + ' klebt die neuen Pads vorne und hinten.' : ''), 'start');
        }
    }
    function pulsTasten() {
        const s = z.stopp;
        if (s.schock) fehler('pulsNachSchock', 'Um ' + uhr(z.t) + ' hast du nach dem Schock den Puls getastet. Nach dem Schock wird sofort weitergedrückt.');
        s.entscheid = s.entscheid || 'puls';
        s.pulsBis = z.t + PULSZEIT; log(aed ? 'Du prüfst die Atmung.' : 'Du tastest den Puls am Hals.', 'start');
    }
    function entscheide(was, werId) {       // 'schock' | 'kein' | 'puls'
        const s = schockbar(), st = z.stopp, g = geordnet();
        st.entscheid = was;
        const richtig = was === 'schock' ? s : was === 'puls' ? g : !s && (!pulsDran() || weiterErlaubt());
        z.entscheidungen.push({ nr: z.kontrollen, t: rund(z.t), was, rhythmus: z.gesehen, richtig, dauer: rund(z.t - st.seit) });
        const um = 'Um ' + uhr(z.t) + ' ';
        if (was === 'schock' && !s) fehler('schockFalsch', g ? um + 'wolltest du einen geordneten Rhythmus schocken. Taste zuerst den Puls.' : um + 'wolltest du eine Nulllinie schocken. Sie wird nicht geschockt, sofort weiterdrücken.');
        if (was === 'kein' && s) fehler('schockVerpasst', um + 'hast du ' + (z.rhythmus === 'VF' ? 'Kammerflimmern' : 'eine pulslose ventrikuläre Tachykardie') + ' nicht geschockt. Das braucht sofort einen Schock.');
        if (was === 'kein' && pulsDran() && !weiterErlaubt()) fehler('pulsVergessen', um + 'war ein geordneter Rhythmus zu sehen. Dann tastest du den Puls.');
        if (was === 'puls') { if (!richtig) fehler('pulsUnnoetig', um + 'hast du bei ' + (z.rhythmus === 'ASY' ? 'einer Nulllinie' : z.rhythmus === 'VF' ? 'Kammerflimmern' : 'einer ventrikulären Tachykardie') + ' den Puls getastet. Das kostet nur Zeit.'); pulsTasten(); }
        if (was === 'kein') { log('Du: „Nicht schockbar, weiterdrücken!“' + (z.defi.geladen || z.defi.laedtBis != null ? ' Der Defi wird entladen.' : ''), 'gut'); z.defi.geladen = false; z.defi.laedtBis = null; weiter(werId); }
        if (was === 'schock') {
            if (z.defi.geladen) { if (st.vorgeladen) z.vorgeladen++; z.angesagt = true; log(WEG().replace('„', '„Schockbar! '), 'start'); }
            else {                          // erst laden, dabei weiterdrücken
                if (z.defi.laedtBis == null) z.defi.laedtBis = z.t + LADEZEIT;
                z.schockWartet = st; z.stopp = null;
                log('Du: „Schockbar! Weiterdrücken, ich lade.“', 'start');
                druckBeginn(z.letzterDruecker);
            }
        }
    }
    function schock() {
        const s = schockbar();
        z.schocks++; z.schockT.push(rund(z.t)); z.stopp.schock = true; z.defi.geladen = false;
        // Der erste Schock gehört zur Serie, wenn er gleich auf die erste Kontrolle folgt. Jeder weitere, solange er innerhalb einer Minute kommt und davor keine Lücke war.
        if (serieGeht() && z.gesehen === 'VF' && (z.schocks === 1 ? z.kontrollen === 1 : z.serie === z.schocks - 1 && z.schocks <= regel.schockserie && z.t - z.schockT[z.schocks - 2] < 2 * SERIE_ZEIT)) z.serie = z.schocks;
        if (!z.angesagt) fehler('nichtAngesagt', 'Um ' + uhr(z.t) + ' kam der Schock ohne laute Warnung. Vor jedem Schock rufst du: „Alle weg vom Patienten!“');
        log('Der ' + z.schocks + '. Schock ist abgegeben.' + (hilfe || aed ? ' Sofort weiterdrücken!' : ''), s ? 'gut' : 'warn');
        if (s) nachSchock();
    }
    function schockPause() {                // zweite, kurze Pause, wenn erst nach der Entscheidung geladen wurde
        const st = z.schockWartet; z.schockWartet = null;
        druckStopp('schock');
        z.stopp = Object.assign({}, st, { seit: z.t, zweite: true, entscheid: 'schock', schock: false, gemahnt: false });
    }
    function weiter(werId, vonSelbst) {
        const st = z.stopp;
        if (st.puls === 'ja') fehler('drueckenTrotzPuls', aed ? 'Um ' + uhr(z.t) + ' atmete ' + ER.toLowerCase() + ' wieder normal, trotzdem wurde weitergedrückt. Atmet jemand normal, hörst du auf zu drücken.' : 'Um ' + uhr(z.t) + ' war der Puls da, trotzdem wurde weitergedrückt. Mit Puls hörst du auf zu drücken und beatmest weiter.');
        if (st.entscheid === 'schock' && !st.schock && (aed || SCHOCKBAR[z.gesehen])) {          // erkannt oder vom AED empfohlen, aber nie ausgelöst
            const l = z.entscheidungen[z.entscheidungen.length - 1]; if (l) { l.richtig = false; l.was = 'vergessen'; }
            fehler('schockVergessen', aed ? 'Um ' + uhr(st.seit + ANALYSE) + ' hat der AED einen Schock empfohlen, abgegeben wurde er nicht. Ruf „Alle weg vom Patienten!“ und löse sofort aus.' : 'Um ' + uhr(st.seit) + ' hast du ' + (z.gesehen === 'PVT' ? 'die pulslose ventrikuläre Tachykardie' : 'das Kammerflimmern') + ' erkannt, aber den Schock nicht ausgelöst. Nach „Alle weg vom Patienten!“ löst du sofort aus.');
        }
        z.stopp = null; z.angesagt = false;
        if (!st.schock && (z.defi.geladen || z.defi.laedtBis != null)) { if (!aed) log('Der Defi wird entladen.', 'info'); z.defi.geladen = false; z.defi.laedtBis = null; }
        const vorher = z.letzterDruecker, n = werId && person(werId) ? werId : vorher || 'kollege';
        // Macht die Ablösung gerade etwas, das hier niemand sonst kann, zum Beispiel den Zugang? Dann drückt die bisherige Person so lange weiter.
        const dabei = person(n).aufgabe, nochDran = !!dabei && !!vorher && vorher !== n && !person(vorher).aufgabe && !z.personen.some(q => q.id !== n && !q.aufgabe && darf(q, dabei.typ, dabei.extra));
        if (nochDran) log(n === 'ich' ? person(vorher).name + ': „Mach das fertig, ich drücke noch.“' : 'Du: „' + person(n).name + ', mach das fertig. ' + (vorher === 'ich' ? 'Ich drücke' : person(vorher).name + ' drückt') + ' noch.“', 'gut');
        else if (!vonSelbst && st.entscheid !== 'kein') log(n === 'ich' ? (vorher === 'ich' ? 'Du: „Ich drücke weiter!“' : 'Du: „Ich übernehme!“ Du drückst jetzt.') : 'Du: „' + person(n).name + ', ' + (n === vorher ? 'weiterdrücken!“' : 'übernimm!“ ' + person(n).name + ' drückt jetzt.'), 'gut');
        if (nochDran) { druckStart(vorher); z.druck[z.druck.length - 1].kurz = true; z.zurueck = { id: n, ab: null, neu: true }; } else druckStart(n);
        z.rundeSeit = z.t; z.runde++; z.co2Gesagt = false;
        const l = z.namen[z.namen.length - 1], vor = z.namen[z.namen.length - 2];
        z.offenerRhythmus = !aed && l && l.antwort == null && l.rhythmus !== 'ROSC' && (!vor || vor.rhythmus !== l.rhythmus) ? l : null;
        verteile();
    }
    // Wer beim Ende gerade die Ursache behandelt oder den Zugang legt, macht das zu Ende. Sonst zählt eine Infusion nicht, die nur Sekunden später gelaufen wäre.
    function zuEnde() {
        const gilt = a => ['iv', 'io'].includes(a.typ) || a.typ === 'behandeln' && RICHTIG.includes(a.extra);
        const l = z.personen.filter(x => x.aufgabe && gilt(x.aufgabe)), halb = z.warteschlange.filter(a => a.rest != null && gilt(a));
        z.warteschlange = []; z.gespraech = null; z.personen.forEach(x => { if (!l.includes(x)) x.aufgabe = null; });
        return () => { l.forEach(fertig); halb.forEach(aufgabe => fertig({ id: 'ich', aufgabe })); };
    }
    function rosc() {
        z.phase = 'rosc'; z.rosc = rund(z.t); z.stopp = null; z.defi.geladen = false; z.defi.laedtBis = null; z.gesehen = 'ROSC';
        const p = pauseZu(); if (p) p.rosc = true;
        const rest = zuEnde();
        log(aed ? 'Du: „' + ER + ' atmet wieder! Nicht mehr drücken, Sauerstoff geben, Atmung überwachen.“' : 'Du: „Der Kreislauf ist da! Nicht mehr drücken, weiter beatmen.“', 'gut'); rest();
    }
    // Übergabe an das Notarzt-Team: kurze Sätze aus dem echten Verlauf, je einmal richtig und einmal falsch
    function uebergabeSaetze() {
        const min = s => { const m = Math.max(1, Math.round(s / 60)); return m === 1 ? 'einer Minute' : m + ' Minuten'; };
        const seh = z.namen.filter(n => n.rhythmus !== 'ROSC').map(n => n.rhythmus), r = seh[seh.length - 1] || null, name = { VF: 'Kammerflimmern', PVT: 'Ventrikuläre Tachykardie ohne Puls', ASY: 'Nulllinie', PEA: 'PEA' };
        const n = z.schocks, sch = k => k === 0 ? 'kein Schock' : k === 1 ? 'ein Schock' : k + ' Schocks';
        const adr = gegeben('adr').length, am = gegeben('amio').reduce((s, g) => s + g.mg, 0);
        const mittel = k => (k ? 'Adrenalin ' + k + ' mg' : 'Noch kein Adrenalin') + (am ? ', Amiodaron ' + am + ' mg' : '') + '.';
        const u = z.verdacht ? ursache(z.verdacht.id) : null, andere = D.URSACHEN.find(x => x.id !== (u ? u.id : '') && !RICHTIG.includes(x.id));
        const seit = beobachtet ? z.t : z.t - (z.ersteKompression || 0), ablauf = x => beobachtet ? 'Vor ' + min(x) + ' vor unseren Augen zusammengebrochen.' : 'Reglos gefunden, wir drücken seit ' + min(x) + '.';
        const s = [{ id: 'ablauf', titel: 'Ablauf', richtig: ablauf(seit), falsch: ablauf(seit + 420) }];
        s.push({ id: 'rhythmus', titel: aed ? 'Schocks' : 'Rhythmus und Schocks', richtig: aed ? 'Mit dem AED: ' + sch(n) + '.' : (r ? name[r] : 'Rhythmus noch nicht geprüft') + ', ' + sch(n) + '.', falsch: aed ? 'Mit dem AED: ' + sch(n + 2) + '.' : n ? (name[r] + ', ' + sch(n > 2 ? n - 2 : n + 2) + '.') : (r === 'ASY' ? 'PEA, kein Schock.' : 'Kammerflimmern, ein Schock.') });
        if (!rs) s.push({ id: 'mittel', titel: 'Medikamente', richtig: mittel(adr), falsch: mittel(adr ? adr + 1 : 1) });
        s.push({ id: 'verdacht', titel: 'Verdacht', richtig: u ? 'Wir denken an ' + u.denk + '.' : 'Eine Ursache haben wir noch nicht.', falsch: u ? 'Eine Ursache haben wir noch nicht.' : 'Wir denken an ' + andere.denk + '.' });
        return s;
    }
    function uebergeben(richtige) {        // Liste mit true/false je Satz, oder null = verschoben
        z.uebergabe.offen = false;
        if (!richtige) { z.uebergabe.verpasst = true; log('Notärztin: „Gut, ich sehe es mir selbst an.“', 'info'); return; }
        z.uebergabe.richtig = richtige.filter(Boolean).length; z.uebergabe.von = richtige.length;
        if (z.uebergabe.richtig < richtige.length) hinweis('uebergabe', 'In der Übergabe an die Notärztin ' + (z.uebergabe.richtig === 1 ? 'stimmte 1' : 'stimmten ' + z.uebergabe.richtig) + ' von ' + richtige.length + ' Angaben. Merk dir Zeiten' + (rs ? ' und Schocks.' : ', Schocks und Medikamente.'));
        const dann = rs ? (z.zugang ? 'Drückt weiter, wir übernehmen die Medikamente.' : 'Drückt weiter, wir legen den Zugang.') : 'Mach du weiter die Ansagen.';
        // Das Berichten dauert. So lange hört die Notärztin zu, und du hast nichts anderes in der Hand. Alle anderen arbeiten weiter.
        z.uebergabe.danke = 'Notärztin: „Danke' + (z.uebergabe.richtig === richtige.length ? ', sehr gut übergeben. ' : '. ') + dann + '“';
        const d = D.AUFGABEN.uebergabe.dauer, na = person('na');
        ['na', 'ich'].map(person).forEach(p => { if (p && !p.aufgabe && p.id !== z.drueckt) p.aufgabe = { typ: 'uebergabe', rest: d, dauer: d, team: p.id === 'na' }; });
        log('Du: „Kurze Übergabe. Weiterdrücken!“', 'start');
        if (!na || !na.aufgabe || na.aufgabe.typ !== 'uebergabe') log(z.uebergabe.danke, 'gut');
    }
    function takt(bpm) { z.takt = Math.round(bpm); }
    function beenden(grund) {
        if (grund === 'zeit') zuEnde()();
        z.ende = { grund: grund || 'uebergabe', t: rund(z.t) };
        const d = z.druck[z.druck.length - 1]; if (d && d.bis == null) d.bis = rund(z.t);
        pauseZu(); z.stopp = null; z.schockWartet = null;
    }

    // -------------------------------------------------------------- Mit Hilfe: der nächste sinnvolle Schritt
    // Nutzt nur, was der Schüler auch sehen kann (nie den wahren Rhythmus unter dem Drücken).
    function rat() {
        const R = (aktion, text, extra) => ({ aktion, extra, text });
        if (z.ende || z.phase === 'rosc') return null;
        if (z.phase === 'erkennen') {
            const pruefen = () => R('atemurteil', 'Schau höchstens 10 Sekunden hin. Im Zweifel: drücken.', 'nicht');
            if (z.atemcheck && !z.atemurteil) return pruefen();          // die Atemkontrolle läuft schon
            if (z.angesprochen == null) return R('ansprechen', 'Sprich die Person laut an und rüttle an den Schultern.');
            if (z.nef.gerufen == null && !laeuft('notruf')) return R('notruf', 'Keine Reaktion: Ruf sofort ' + (rtwRufen ? 'RTW und Notarzt' : 'den Notarzt') + '.');
            if (!z.atemcheck) {
                if (laeuft('mund')) return R('warten', 'Erbrochenes, Blut, lose Zähne?');
                if (laeuft('absaugen')) return R('warten', 'Saug nur ab, was du siehst. Dann prüfst du die Atmung.');
                if (z.mundT == null) return R('mund', 'Mach den Mund auf und sieh hinein: Ist er frei?');
                if (mundVoll()) return R('absaugen', 'Der Mund ist nicht frei: Saug ihn ab.');
                return R('atmung', 'Der Mund ist frei: Überstreck den Kopf und prüfe die Atmung.');
            }
            return R('druecken', 'Kreislaufstillstand: Jetzt sofort drücken.', 'kollege');
        }
        if (z.stopp) {
            const s = z.stopp;
            if (s.analyseBis != null) return R('warten', 'Niemand berührt den Patienten, solange der AED misst.');
            if (s.puls === 'ja') return R('rosc', aed ? 'Normale Atmung: Der Kreislauf ist zurück.' : 'Geordneter Rhythmus und Puls: Der Kreislauf ist zurück.');
            if (!s.entscheid) return R('entscheiden', aed ? 'Prüfe, ob ' + ER.toLowerCase() + ' wieder normal atmet.' : 'Vergleiche die Kurve mit den kleinen Bildern auf den Knöpfen.');
            if (s.entscheid === 'schock' && !s.schock) return z.angesagt ? R('schock', 'Alle sind weg: Schock auslösen.') : R('ansagen', 'Warne laut, bevor du schockst.');
            if (s.pulsBis != null) return R('warten', aed ? 'Schau auf den Brustkorb, höchstens 10 Sekunden.' : 'Höchstens 10 Sekunden tasten.');
            return R('weiter', s.schock ? (aed ? 'Sofort weiterdrücken, 2 Minuten lang.' : 'Sofort weiterdrücken, nicht auf den Monitor warten.') : aed ? (s.analyse === 'kein' ? 'Kein Schock empfohlen: sofort weiterdrücken.' : 'Keine normale Atmung: sofort weiterdrücken.') : 'Kein Puls: sofort weiterdrücken.', empfohlen());
        }
        if (z.schockWartet) return z.defi.geladen ? R('ansagen', 'Der Defi ist geladen: Warne laut und schocke.') : R('warten', 'Der Defi lädt. So lange wird gedrückt.');
        if (!z.drueckt) return R('druecken', 'Es drückt niemand. Sofort weiterdrücken!', 'kollege');
        if (z.offenerRhythmus) return R('nennen', 'Sag kurz, welcher Rhythmus das war. Gedrückt wird weiter.', z.offenerRhythmus.rhythmus);
        if (zeichen().bewegung) return R('stopp', ER + (aed ? ' bewegt sich: stoppen und die Atmung prüfen.' : ' bewegt sich: stoppen, Rhythmus ansehen, Puls tasten.'));
        const rz = rundeZeit();
        if (z.nef.gerufen == null && !laeuft('notruf')) return R('notruf', 'Der Notarzt ist noch nicht gerufen.');
        // Es zählt, wer gerade Hände frei hat. Bist du mit Drücken dran, bekommt erst Alex etwas zu tun. Ablösen lässt du dich nur, wenn es eilt.
        const geht = (typ, x) => { const w = wer(typ, x); return !!w.p && !w.warten; }, dranIch = (z.zurueck ? z.zurueck.id : z.drueckt) === 'ich';
        const ohneMich = (typ, x) => geht(typ, x) && !(dranIch && wer(typ, x).p.id === 'ich');
        if (z.pads == null) { if (!laeuft('pads')) return R('pads', 'Kleb die Pads: rechts unters Schlüsselbein, links unter die Achsel.'); }
        else if (z.kontrollen === 0) {
            if (aed || !regel.ladenZuerst || z.defi.geladen) return R('stopp', aed ? 'Die Pads kleben: Lass den AED sofort messen.' : 'Die Pads kleben: Sieh dir sofort den Rhythmus an.');
            if (z.defi.laedtBis == null) return R('laden', 'Die Pads kleben: Lade den Defi, dann sieh dir den Rhythmus an.');
            return R('warten', 'Der Defi lädt. Gleich siehst du dir den Rhythmus an.');
        }
        if (z.uebergabe && z.uebergabe.offen) return R('uebergabe', 'Die Notärztin wartet auf deine Übergabe.');
        if (!aed && regel.pulsBeiCo2 && rz != null && zeichen().co2) return R('stopp', 'Das CO₂ steigt stark: Rhythmus ansehen und Puls tasten.');
        if (!aed && !regel.ohneVorladen && rz != null && rz >= LADEN_AB && !z.defi.geladen && z.defi.laedtBis == null && SCHOCKBAR[z.gesehen] && rz < RUNDE) return R('laden', 'Lade den Defi schon jetzt, dann wird die Pause kurz.');
        if (rz != null && rz >= STOPP_AB) return z.defi.laedtBis != null ? R('warten', 'Der Defi lädt noch. Gleich kommt die Kontrolle.') : R('stopp', aed ? 'Die 2 Minuten sind um: Der AED misst wieder.' : 'Die 2 Minuten sind um: Rhythmus ansehen.');
        if (z.nef.ankunft != null && z.nef.da == null && z.nef.ankunft - z.t < 5) return R('warten', 'Das NEF ist gleich da. Halte die Übergabe bereit.');
        if (!z.beatmung && !laeuft('bvm') && !laeuft('mund') && !laeuft('absaugen')) {
            if (z.mundT == null && geht('mund')) return R('mund', z.beutel ? 'Der Brustkorb hebt sich nicht: Sieh in den Mund.' : 'Sieh vor der Beatmung in den Mund.');
            if (mundVoll() && z.mundT != null && geht('absaugen')) return R('absaugen', 'Der Mund ist nicht frei: Saug ihn ab, dann kommt Luft an.');
        }
        if (!z.beatmung && !laeuft('bvm') && !laeuft('mund') && !mundVoll() && geht('bvm')) return R('bvm', 'Beginne mit der Beatmung: 30 Mal drücken, 2 Mal beatmen.');
        if (rs) {
            if (z.anweisung && moeglich('adrAuf').ok) return R('adrAuf', 'Wiederhole die Ansage der Notärztin und zieh auf.');
            if (moeglich('vorbereiten').ok && !laeuft('iv') && geht('vorbereiten')) return R('vorbereiten', 'Leg Zugang und Infusion für das Notarzt-Team bereit.');
        } else {
            const flimmert = !!SCHOCKBAR[z.gesehen], a = letzteAdr(), seit = a ? z.t - a.t : null;
            const steigt = zeichen().co2;          // Das CO₂ ist stark gestiegen: bis zur nächsten Kontrolle kein Hinweis auf Adrenalin
            const adrFaellig = !steigt && z.kontrollen > 0 && (a ? seit >= ADR_DRAN : (!flimmert || z.schocks >= regel.adrSchock + serieMehr()));
            const adrBald = !steigt && z.kontrollen > 0 && (a ? seit >= ADR_BALD : true);
            const am = gegeben('amio').filter(g => g.art !== 'falsch').length, dosis = am === 0 && z.schocks >= 3 ? 300 : am === 1 && z.schocks >= 5 ? 150 : null;
            const bald = am === 0 && z.schocks === 2 ? 300 : am === 1 && z.schocks === 4 ? 150 : dosis;
            // Was bereitliegt und dran ist, kommt zuerst. Es dauert nur kurz, dafür löst Alex dich auch ab.
            if (adrFaellig && z.zugang && z.auf.adr > 0 && !laeuft('adrGeben') && geht('adrGeben')) return R('adrGeben', a ? 'Das nächste Adrenalin ist fällig: ' + regel.abstandText + '.' : flimmert ? (serieMehr() ? 'Für Adrenalin zählt die Serie als ein Schock. Jetzt ist es dran.' : 'Nach dem ' + regel.adrSchock + '. Schock ist Adrenalin dran.') : 'Nicht schockbar und der Zugang liegt: Gib jetzt Adrenalin.');
            if (flimmert && dosis && z.auf['amio' + dosis] > 0 && z.zugang && !laeuft('amioGeben', dosis) && geht('amioGeben')) return R('amioGeben', 'Jetzt ist Amiodaron ' + dosis + ' mg dran.', dosis);
            if (z.zurueck && freie().some(p => p.id === 'ich')) return R('warten', z.zurueck.neu ? 'Gleich löst du beim Drücken ab.' : 'Gleich drückst du wieder.');
            const eilt = adrFaellig || flimmert && z.schocks >= regel.adrSchock - 1, z2 = z.ivVersuche >= 2 ? 'io' : 'iv';
            if (!z.zugang && !laeuft('iv') && !laeuft('io') && (eilt ? geht(z2) : ohneMich(z2))) return z2 === 'io' ? R('io', 'Zweimal hat die Vene nicht geklappt: jetzt in den Knochen.') : R('iv', z.ivVersuche ? 'Versuch es noch einmal an einer anderen Vene.' : 'Leg einen Zugang in die Vene.');
            // Nach der Schockserie kommt zuerst das Amiodaron, das Adrenalin hat noch Zeit (Niedersachsen, NUN 2026, S. 27)
            if (serieMehr() && !adrFaellig && flimmert && dosis && z.auf['amio' + dosis] === 0 && !laeuft('amioAuf', dosis) && !laeuft('amioGeben', dosis) && geht('amioAuf', dosis)) return R('amioAuf', 'Nach dem ' + (dosis === 300 ? 3 : 5) + '. Schock braucht ihr Amiodaron ' + dosis + ' mg.', dosis);
            if (adrBald && z.auf.adr === 0 && !laeuft('adrAuf') && !laeuft('adrGeben') && geht('adrAuf')) return R('adrAuf', adrFaellig ? 'Adrenalin ist dran: aufziehen.' : 'Zieh Adrenalin schon auf, dann ist es rechtzeitig bereit.');
            const co2 = z.kapno == null && z.beatmung && !laeuft('kapno') && !laeuft('sga') && geht('kapno') ? R('kapno', 'Miss das CO₂ (Kapnographie). Es zeigt, wie gut ihr drückt.') : null;
            if (co2 && !dosis) return co2;
            if (flimmert && bald && z.auf['amio' + bald] === 0 && !laeuft('amioAuf', bald) && !laeuft('amioGeben', bald) && geht('amioAuf', bald)) return R('amioAuf', bald === 150 && regel.amio2Kann ? 'Nach dem 5. Schock könnt ihr noch einmal Amiodaron geben, 150 mg.' : 'Nach dem ' + (bald === 300 ? 3 : 5) + '. Schock braucht ihr Amiodaron ' + bald + ' mg.', bald);
            if (moeglich('vektor').ok && geht('vektor')) return R('vektor', '3 Schocks ohne Erfolg: neue Pads vorne und hinten' + (regel.energieFest ? '.' : ', Energie höher.'));
            if (z.beatmung === 'bvm' && !regel.atemwegBeiBedarf && moeglich('sga').ok && ohneMich('sga')) return R('sga', 'Mit einer Atemwegshilfe (SGA) könnt ihr ohne Pause drücken.');
            if (co2) return co2;
        }
        if (RICHTIG.length && !z.behandelt.some(b => b.ok) && (z.kontrollen > 0 || rs)) {
            const offenF = NIEMAND && z.befunde.davor ? null : D.FRAGEN.find(f => !z.befunde[f.id]), ungesehen = f => !z.befunde[f.id] && !laeuft('sehen', f.id);
            const offenS = !fall.belege && D.SEHEN.find(f => BELEGE.includes(f.id) && ungesehen(f)) || D.SEHEN.find(ungesehen);
            const belegt = BELEGE.filter(b => z.befunde[b]).length >= Math.min(2, BELEGE.length) && z.befunde.davor;
            if (!z.verdacht || !z.verdacht.richtig) {
                if (offenF && !belegt && !z.gespraech) return R('fragen', 'Sucht die Ursache. Fragen geht auch beim Drücken.', offenF.id);
                if (offenS && !belegt) { if (!laeuft('sehen') && !z.gespraech && ohneMich('sehen', offenS.id)) return R('sehen', 'Sieh gezielt nach, was dahinterstecken kann.', offenS.id); }
                else if (!laeuft('sehen') && !z.gespraech) return R('vermuten', z.verdacht ? 'Das passt noch nicht zu euren Hinweisen. Denk noch einmal nach.' : 'Was passt am besten zu euren Hinweisen?');
            } else if (!laeuft('behandeln') && moeglich('behandeln', z.verdacht.id).ok && !z.behandelt.some(b => b.id === z.verdacht.id) && (verlauf.ursacheNoetig ? geht : ohneMich)('behandeln', z.verdacht.id)) return R('behandeln', ursache(z.verdacht.id).vorOrt ? 'Behandle die Ursache, während weitergedrückt wird.' : 'Das könnt ihr vor Ort nicht beheben: Gib früh Bescheid.', z.verdacht.id);
        }
        if (!rs && z.beatmung === 'bvm' && !regel.atemwegBeiBedarf && moeglich('sga').ok && geht('sga') && !z.zurueck && (rz == null || rz < 60)) return R('sga', 'Mit einer Atemwegshilfe (SGA) könnt ihr ohne Pause drücken.');
        if (!aed && zeichen().co2) return R(vorspulZiel() ? 'vorspulen' : 'warten', 'Das CO₂ steigt, ein gutes Zeichen. Drückt bis zur Kontrolle weiter.');
        if (z.gespraech || z.personen.some(p => p.aufgabe)) return R('warten', freie().length ? 'Einen Moment, gleich ist es fertig.' : 'Alle Hände sind beschäftigt. Die Uhr läuft so lange vor.');
        return vorspulZiel() ? R('vorspulen', 'Alles vorbereitet. Du kannst vorspulen.') : null;
    }
    // Die richtige Antwort – nur für Prüfskripte und „Zeig es mir“
    function loesung() { return aed ? 'puls' : schockbar() ? 'schock' : pulsDran() ? 'puls' : 'kein'; }

    // -------------------------------------------------------------- Auswertung
    // zeilen: Bogen mit gut | mittel | schlecht | offen (noch nicht dran) · stark und mitnehmen: das Wichtigste zuerst
    function auswertung() {
        const zeilen = [], stark = [], mangel = [];
        const F = id => z.fehler.filter(f => f.id === id), H = id => z.hinweise.find(h => h.id === id);
        const rang = { gut: 2, mittel: 1, schlecht: 0 };
        const ende = z.rosc != null ? z.rosc : z.t;
        const regulaer = z.rosc != null || !!(z.ende && z.ende.grund === 'zeit');      // sonst hat der Schüler vorher beendet
        const ihn = fall.w ? 'sie' : 'ihn', wen = rtwRufen ? 'RTW und Notarzt' : 'den Notarzt';
        let stufe, t, offen;
        const neu = () => { stufe = 'gut'; t = []; offen = false; };
        const senke = s => { if (rang[s] < rang[stufe]) stufe = s; };
        const minus = (s, gewicht, text, zeit) => { senke(s); t.push(text); mangel.push({ gewicht, text, t: zeit != null ? zeit : null }); };
        const nochNicht = () => { offen = true; t.push('Dazu kam es noch nicht.'); };
        const plus = (gewicht, text) => stark.push({ gewicht, text });
        const zeile = (id, titel, extra) => zeilen.push(Object.assign({ id, titel, stufe: offen && stufe === 'gut' ? 'offen' : stufe, text: t.join(' ') }, extra || {}));
        const mal = n => n === 2 ? 'zweimal' : n + ' Mal', einmal = n => n === 1 ? 'einmal' : mal(n);
        const sekunden = n => n === 1 ? '1 Sekunde' : n + ' Sekunden';
        const reihe = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l[0];
        const zeiten = l => 'um ' + (l.length > 1 ? l.slice(0, -1).map(uhr).join(', ') + ' und ' : '') + uhr(l[l.length - 1]);
        const alle = (ids, s, g) => ids.forEach(id => { const f = F(id); if (f.length) minus(s, g + (f.length > 1 ? 1 : 0), f[0].text + (f.length > 1 ? ' Das kam ' + mal(f.length) + ' vor.' : ''), f[0].t); });
        const aufgehalten = (ids, g) => ids.forEach(id => { const b = z.bewahrt.filter(x => x.id === id); if (b.length) minus('mittel', g, kollege() + ' hat dich ' + einmal(b.length) + ' aufgehalten: ' + b[0].lehre, b[0].t); });

        // 1. Erkennen und beginnen
        neu();
        if (z.ersteKompression == null) minus('schlecht', 100, 'Es wurde nicht gedrückt.');
        else {
            const s = Math.round(z.ersteKompression), geprueft = z.urteilT != null;
            t.push('Die erste Herzdruckmassage kam nach ' + sekunden(s) + '.');
            if (geprueft && z.ersteKompression - z.urteilT > 12) minus('mittel', 60, 'Zwischen Erkennen und Drücken verging zu viel Zeit. Sobald keine normale Atmung da ist, wird gedrückt.', z.ersteKompression);
            else if (z.ersteKompression > (geprueft ? 50 : 30) + (fall.mund && z.mundFrei != null && z.mundFrei <= z.ersteKompression ? D.AUFGABEN.absaugen.dauer : 0)) minus('mittel', 60, 'Bis zum ersten Druck verging zu viel Zeit. Sprich ' + ihn + ' sofort an, ruf ' + wen + ', sieh in den Mund und prüfe die Atmung.', 0);
            else plus(5, 'Die erste Herzdruckmassage kam nach ' + sekunden(s) + '.');
        }
        alle(['atmungFalsch'], 'schlecht', 75); aufgehalten(['atmungFalsch'], 40);
        if (z.angesprochen == null) minus('mittel', 30, 'Du hast ' + ihn + ' nicht angesprochen. Sprich ' + ihn + ' laut an und rüttle an den Schultern.', 0);
        if (!z.atemcheck) minus('mittel', 40, 'Die Atmung hast du nicht geprüft.', 0);
        if (z.mundT == null) minus('mittel', 32, 'In den Mund hast du nicht gesehen. Sieh hinein, bevor du die Atmung prüfst: Erbrochenes, Blut und lose Zähne müssen heraus.', 0);
        else if (z.atemcheck && z.mundT > rund(z.atemcheck.seit)) minus('mittel', 29, 'In den Mund hast du erst nach der Atemkontrolle gesehen. Der Blick in den Mund kommt davor.', 0);
        else if (z.atemcheck && fall.mund && (z.mundFrei == null || z.mundFrei > z.atemcheck.seit)) minus('mittel', 33, fall.mund + ' Das saugst du ab, bevor du den Kopf überstreckst und die Atmung prüfst.', 0);
        if (H('atmungLang')) minus('mittel', 35, H('atmungLang').text, H('atmungLang').t);
        const Wen = rtwRufen ? 'RTW und Notarzt' : 'Den Notarzt';
        if (z.nef.gerufen == null) minus('schlecht', 85, (rtwRufen ? 'RTW und Notarzt wurden' : 'Der Notarzt wurde') + ' nicht gerufen. Der Notruf gehört ganz an den Anfang, noch vor die Atemkontrolle.', 0);
        else if (z.nef.gerufen > 90) minus('mittel', 45, Wen + ' hast du erst nach ' + uhr(z.nef.gerufen) + ' Minuten gerufen. Der Notruf gehört ganz an den Anfang.', 0);
        else if (z.atemcheck && z.atemcheck.ohneNotruf) minus('mittel', 35, Wen + ' hast du erst nach der Atemkontrolle gerufen. Ruf sofort, wenn keine Reaktion da ist.', 0);
        aufgehalten(['notrufVorher'], 28); aufgehalten(['mundVorher', 'mundVoll'], 26); if (z.atemcheck) aufgehalten(['ungeprueft'], 27);
        zeile('beginn', 'Erkennen und beginnen', { lektion: rs ? 'rs15' : '2.6' });

        // 2. Drücken und Pausen
        neu();
        const echte = z.pausen.filter(p => !p.rosc && p.dauer != null && p.grund !== 'wechsel').map(p => ({ t: p.von, d: pausenLaenge(p), ab: p.von + p.analyse, bis: p.bis, geladen: !!p.geladen }));
        const laengste = echte.reduce((m, p) => p.d > m.d ? p : m, { d: 0, t: null }), ueber = echte.filter(p => p.d > 10.5).length;
        if (!echte.length) { if (regulaer) t.push('Es gab noch keine Pause für eine Rhythmuskontrolle.'); else nochNicht(); }
        else {
            t.push('Die längste Pause' + (aed ? ' nach der Ansage des AED' : '') + ' dauerte ' + sekunden(Math.round(laengste.d)) + '.');
            const s = ueber > 1 || laengste.d > 15.5 ? 'schlecht' : 'mittel', vergessen = F('schockVergessen').some(f => f.t >= laengste.t && f.t <= laengste.bis + 0.2);
            if (ueber && vergessen) senke(s);                               // steht als vergessener Schock bei Punkt 3, nicht doppelt
            else if (ueber && F('zoegern').length) alle(['zoegern'], s, 80);
            else if (ueber) minus(s, 80, 'Um ' + uhr(laengste.ab) + ' drückte ' + Math.round(laengste.d) + ' Sekunden lang niemand. ' + (aed ? 'Drückt nach der Ansage des AED sofort weiter.' : laengste.geladen || regel.ohneVorladen ? 'Entscheide dich schneller, dann bleibst du unter 10.' : 'Lade den Defi vorher und entscheide dich zügig, dann bleibst du unter 10.'), laengste.t);
            else plus(4, 'Keine Pause war länger als 10 Sekunden.');
        }
        const einsatz = laengsterEinsatz();
        if (einsatz.d > 170) minus('mittel', 50, (einsatz.wer === 'ich' ? 'Du hast' : person(einsatz.wer).name + ' hat') + ' ' + uhr(einsatz.d) + ' Minuten am Stück gedrückt. Wechselt alle 2 Minuten' + (aed ? ', wenn der AED misst.' : ' bei der Rhythmuskontrolle.'), einsatz.t);
        else if (z.kontrollen > 2) plus(1.5, 'Ihr habt euch beim Drücken rechtzeitig abgewechselt.');
        zeile('pausen', 'Drücken und Pausen', { lektion: rs ? 'rs15' : '5.7' });

        // 3. Rhythmus und Schock (oder AED)
        neu();
        const e = z.entscheidungen, falsch = e.filter(x => !x.richtig).length, gemessen = e.filter(x => x.geraet).length;
        if (!e.length) { if (!regulaer && z.t < 100) nochNicht(); else minus('schlecht', 90, aed ? 'Der AED konnte nie messen. Kleb die Pads so früh wie möglich.' : 'Du hast den Rhythmus nie angesehen. Das geht, sobald die Pads kleben.', z.pads); }
        else if (aed) t.push('Der AED hat ' + einmal(gemessen) + ' gemessen' + (z.schocks ? ', ihr habt ' + einmal(z.schocks) + ' geschockt.' : '.'));
        else if (!falsch) { t.push(e.length === 1 ? 'Deine Entscheidung am Monitor war richtig.' : 'Alle ' + e.length + ' Entscheidungen am Monitor waren richtig.'); }
        else { t.push((e.length - falsch) + ' von ' + e.length + ' Entscheidungen am Monitor ' + (e.length - falsch === 1 ? 'war' : 'waren') + ' richtig.'); if (falsch > 1 || e.length < 3) senke('schlecht'); }
        alle(['schockVergessen'], 'schlecht', 92);
        alle(['schockVerpasst', 'schockFalsch'], 'mittel', 90); aufgehalten(['schockVerpasst', 'schockFalsch'], 64);
        alle(['pulsVergessen', 'drueckenTrotzPuls', 'pulsNachSchock', 'pulsUnnoetig', 'zuFrueh'], 'mittel', 55); aufgehalten(['pulsVergessen', 'drueckenTrotzPuls', 'pulsNachSchock', 'pulsUnnoetig', 'zuFrueh'], 39);
        alle(['nichtAngesagt'], 'mittel', 78);
        ['kontrolleSpaet', 'co2Allein'].forEach(id => { if (H(id)) minus('mittel', 30, H(id).text, H(id).t); });
        if (z.pads != null && z.pads > 90) minus('mittel', 52, 'Die Pads klebten erst nach ' + uhr(z.pads) + ' Minuten. Sie gehören ganz an den Anfang.', z.ersteKompression);
        const daneben = z.namen.find(n => n.richtig === false);
        if (daneben) {
            const war = { VF: 'Kammerflimmern', PVT: 'eine pulslose ventrikuläre Tachykardie', ASY: 'eine Nulllinie', PEA: 'eine PEA' }, nicht = { VF: 'kein Kammerflimmern', PVT: 'keine pulslose ventrikuläre Tachykardie', ASY: 'keine Nulllinie', PEA: 'keine PEA' };
            const dazu = e.filter(x => x.nr === daneben.nr), gut = dazu.length && dazu.every(x => x.richtig) && !z.bewahrt.some(b => Math.abs(b.t - daneben.t) < 30 && /^(schock|puls)/.test(b.id));
            minus('mittel', 25, (gut ? 'Um ' + uhr(daneben.t) + (dazu[0].was === 'schock' ? ' war der Schock richtig' : ' hast du richtig entschieden') + '. Nur der Name stimmte nicht: Es war ' : 'Der Rhythmus um ' + uhr(daneben.t) + ' war ') + war[daneben.rhythmus] + ', ' + nicht[daneben.antwort] + '.', daneben.t);
        }
        if (!aed && e.length > 1 && !falsch && stufe === 'gut' && !z.bewahrt.length) plus(4.5, 'Alle ' + e.length + ' Entscheidungen am Monitor waren richtig.');
        if (!aed && !regel.ohneVorladen && z.schocks > 1 && z.vorgeladen >= z.schocks - 1) plus(2, 'Du hast den Defi rechtzeitig geladen, während noch gedrückt wurde.');
        if (z.vektorDa != null) plus(2.2, 'Nach drei Schocks ohne Erfolg hast du an neue Pads für vorne und hinten gedacht.');
        zeile('rhythmus', aed ? 'AED und Schock' : 'Rhythmus und Schock', { lektion: rs ? 'rs15' : '5.7' });

        // 4. Medikamente (nur Notfallsanitäter)
        if (!rs) {
            neu();
            const adr = gegeben('adr'), amio = gegeben('amio'), bis = z.kreislaufSeit != null ? z.kreislaufSeit : ende;      // ab da braucht es kein Adrenalin mehr
            const nichtSchockbar = z.namen.find(n => n.rhythmus === 'PEA' || n.rhythmus === 'ASY'), nachSchockT = z.schockT[regel.adrSchock - 1 + serieMehr()];
            const flimmertNach = ab => e.some(x => x.t > ab && SCHOCKBAR[x.rhythmus]);
            // Ohne Zugang geht kein Adrenalin. Er darf aber höchstens 150 Sekunden dauern, je geplatzter Vene 80 mehr. Sonst kommt das Adrenalin deshalb zu spät.
            // Naloxon vor dem Zugang (regel.naloxon) bindet eine Person. Seine Dauer kommt zur Frist dazu, sonst wäre das erste Adrenalin deshalb zu spät.
            const vorweg = !rs && regel.naloxon && istNaloxon() && z.behandelt.some(b => b.id === 'intoxikation' && b.t > 0 && (z.zugangT == null || b.t <= z.zugangT)) ? ursache('intoxikation').dauer : 0;
            const mitZugang = t0 => z.zugangT != null ? Math.max(t0, Math.min(z.zugangT, t0 + 150 + vorweg + 80 * Math.min(z.ivVersuche, fall.ivFehlversuche || 0))) : t0 + vorweg;
            const a1 = nichtSchockbar ? mitZugang(nichtSchockbar.t) : null;
            const a2 = nachSchockT != null && e.some(x => SCHOCKBAR[x.rhythmus]) ? mitZugang(nachSchockT) : null, ab = a1 == null ? a2 : a2 == null ? a1 : Math.min(a1, a2);
            const wann = ab != null && ab === a1 ? 'Bei Nulllinie und PEA legst du sofort den Zugang und gibst es gleich danach.' : 'Bei Kammerflimmern gibst du es ' + (landBekannt ? 'in deinem Bundesland ' : '') + 'nach dem ' + regel.adrSchock + '. Schock.' + (serieMehr() ? ' Die Schocks der Serie zählen dabei zusammen als ein Schock.' : '');
            if (!adr.length) {
                if (ab != null && bis - ab > (z.zugangT == null ? 120 : ab === z.zugangT ? 110 : 75)) minus('schlecht', 82, 'Adrenalin fehlte. ' + wann, ab);
                else if (regulaer) t.push('Medikamente waren noch nicht nötig.'); else nochNicht();
            } else {
                t.push('Adrenalin ' + einmal(adr.length) + ': ' + zeiten(adr.map(g => g.t)) + '.');
                alle(['adrFrueh', 'adrAbstandKurz'], 'schlecht', 81); alle(['adrOhneRhythmus'], e.length && SCHOCKBAR[e[0].rhythmus] ? 'schlecht' : 'mittel', 60); alle(['adrAbstandKnapp'], 'mittel', 45);
                if (ab != null && adr[0].t - ab > 110 && !F('adrFrueh').length && !F('adrOhneRhythmus').length) minus('mittel', 48, 'Das erste Adrenalin kam erst um ' + uhr(adr[0].t) + '. ' + wann, ab);
                const luecke = adr.map((g, i) => i ? { d: g.t - adr[i - 1].t, t: adr[i - 1].t + ADR_FRUEH } : { d: 0 }).sort((x, y) => y.d - x.d)[0], rest = bis - adr[adr.length - 1].t, zuLang = ADR_SPAET + ADR_ZUGABE;
                if (luecke.d > zuLang) minus(luecke.d > ADR_SPAET + 60 ? 'schlecht' : 'mittel', 46, 'Zwischen zwei Adrenalingaben lagen ' + uhr(luecke.d) + ' Minuten. Richtig ist ' + regel.abstandText + '.', luecke.t);
                else if (rest > zuLang) minus(rest > ADR_SPAET + 60 ? 'schlecht' : 'mittel', 46, 'Das nächste Adrenalin war überfällig. Richtig ist ' + regel.abstandText + '.', adr[adr.length - 1].t + ADR_FRUEH);
                if (stufe === 'gut' && !z.bewahrt.some(b => /^adr/.test(b.id))) plus(3.5, 'Adrenalin kam zur richtigen Zeit.');
            }
            aufgehalten(['adrOhneRhythmus', 'adrFrueh', 'adrAbstandKurz', 'adrAbstandKnapp'], 43);
            // Liegt der Zugang erst kurz vor dem 3. Schock oder danach, kommt zuerst das Adrenalin. Beides aufziehen und geben dauert dann knapp 3 Minuten.
            const amioAb = z.schockT[2] != null ? mitZugang(z.schockT[2]) : null;
            if (amio.length) t.push('Amiodaron: ' + amio.map(g => g.mg + ' mg um ' + uhr(g.t)).join(', ') + '.');
            if (z.schockT[2] != null && !amio.length && flimmertNach(z.schockT[2])) minus('mittel', 49, 'Nach dem 3. Schock fehlte Amiodaron 300 mg.', z.schockT[2]);
            else if (z.schockT[2] != null && amio.length && amio[0].t - amioAb > (z.zugangT > z.schockT[2] - 60 ? 170 : 120)) minus('mittel', 49, 'Amiodaron 300 mg kam erst um ' + uhr(amio[0].t) + '. Du gibst es direkt nach dem 3. Schock.', z.schockT[2]);
            if (z.schockT[4] != null && amio.length === 1 && !regel.amio2Kann && flimmertNach(z.schockT[4])) minus('mittel', 48, 'Nach dem 5. Schock fehlte Amiodaron 150 mg.', z.schockT[4]);
            alle(['amioFalsch', 'amioDosis', 'amioFrueh', 'amioZuViel'], 'schlecht', 65); aufgehalten(['amioFalsch', 'amioDosis', 'amioFrueh', 'amioZuViel'], 41);
            if (H('ioDirekt')) minus('mittel', 22, H('ioDirekt').text, H('ioDirekt').t);
            aufgehalten(['ioDirekt'], 20);
            if (!regulaer && offen && z.zugangT != null) { t = ['Der Zugang liegt. Medikamente waren noch nicht dran.']; }
            zeile('medikamente', 'Zugang und Medikamente', { quelle: regel.quelle, lektion: '5.7' });
        }
        // 5. Atemweg
        neu();
        if (z.beutel && !z.beatmung) minus('schlecht', 73, fall.mund + ' Deshalb kam beim Beatmen keine Luft an. Sieh in den Mund und saug ab.', z.ersteKompression);
        else if (!z.beatmung) { if (!regulaer && z.t - (z.ersteKompression || 0) < 90) nochNicht(); else minus('schlecht', 72, ER + ' wurde nicht beatmet. Beginne früh mit Beutel und Maske, 30 zu 2.', z.ersteKompression); }
        else {
            t.push(z.tubus != null ? 'Beatmet mit Beutel und Maske, danach ' + (z.sgaT < z.tubus ? 'über eine Atemwegshilfe und zuletzt ' : '') + 'über den Tubus der Notärztin.' : z.beatmung === 'sga' ? 'Beatmet mit Beutel und Maske, danach über eine Atemwegshilfe.' : 'Beatmet mit Beutel und Maske.');
            if (z.beatmungT > 180) minus('mittel', 44, 'Die Beatmung begann erst nach ' + uhr(z.beatmungT) + ' Minuten.', z.ersteKompression);
            // Rheinland-Pfalz (S. 7 und 35) verlangt die Kapnographie erst mit einer Atemwegshilfe: ohne sie nur ein Hinweis
            if (!rs && z.kapno == null && (regulaer || z.t - z.beatmungT > 240)) {
                if (regel.atemwegBeiBedarf && z.beatmung !== 'sga') t.push('Miss auch dabei das CO₂ (Kapnographie). Es zeigt dir, wie gut ihr drückt.');
                else minus('mittel', 47, 'Die Kapnographie fehlte. Sie ist Pflicht und zeigt dir, wie gut ihr drückt.', z.beatmungT);
            }
            if (!rs && z.beatmung !== 'sga' && z.t > 600) { if (regel.atemwegBeiBedarf) t.push('In deinem Bundesland kommt eine Atemwegshilfe nur dazu, wenn ihr so nicht gut beatmen könnt.'); else minus('mittel', 24, 'Eine Atemwegshilfe fehlte. Damit könnt ihr ohne Pause drücken.', z.beatmungT); }
        }
        zeile('atemweg', 'Atemweg und Beatmung', { lektion: rs ? 'rs15' : '5.7' });

        // 6. Ursache und Team
        neu();
        const erste = z.namen.length ? z.namen[0].t : null, blind = z.behandelt.filter(x => !x.ok && ursache(x.id).eingriff);
        if (RICHTIG.length) {
            // Vor Minute 6 zurück: erkannt reicht. Mit einer Schockserie fallen die Schocks früher, dafür gibt es 45 Sekunden je zusätzlichem Schock der Serie dazu.
            const b = z.behandelt.find(x => x.ok && !x.team), gefunden = z.verdachtListe.find(x => x.richtig), kurz = z.t < 360 + 45 * serieMehr() && z.rosc != null, u = ursache(b ? b.id : gefunden ? gefunden.id : RICHTIG[0]);
            const kann = !(rs && u.nur), gesagt = z.lyseT != null, noetig = !!(verlauf.ursacheNoetig || fall.lyse), g = x => noetig ? 88 : x, war = (RICHTIG.length > 1 ? 'Infrage kamen: ' : 'Es war: ') + reihe(RICHTIG.map(id => ursache(id).name + ' (' + ursache(id).fach + ')')) + '.';
            const dachte = z.verdachtListe.map(x => ursache(x.id).denk).filter((x, i, l) => l.indexOf(x) === i);
            const gelobt = () => { if (z.anstoss && z.anstoss.id === 'ursache' && gefunden && gefunden.t > z.anstoss.t) minus('mittel', 28, 'Die Notärztin musste euch erst auf die Ursache bringen. Sucht sie, sobald die ersten Handgriffe laufen.', erste); else if (!blind.length) plus(3, 'Du hast die Ursache gefunden: ' + u.name + '.'); };
            if (b) { t.push((u.vorOrt ? 'Erkannt und behandelt: ' : 'Erkannt und gemeldet: ') + u.name + '.'); gelobt(); }
            else if (gefunden && !kann) { t.push('Erkannt: ' + u.name + '. Die Behandlung übernimmt das Notarzt-Team.'); gelobt(); }
            else if (gefunden && gesagt) { t.push('Erkannt und der Notärztin gesagt: ' + u.name + '.'); gelobt(); }
            else if (gefunden && kurz && !noetig) { t.push('Erkannt: ' + u.name + '. ' + (u.vorOrt ? 'Der Kreislauf kam zurück, bevor ihr die Ursache behandeln konntet. Holt das jetzt sofort nach.' : 'Jetzt meldet ihr es früh in die Klinik.')); gelobt(); }
            else if (gefunden) minus(noetig && u.vorOrt ? 'schlecht' : 'mittel', noetig && u.vorOrt ? 88 : 38, 'Erkannt: ' + u.name + '. ' + (u.vorOrt ? 'Behandelt wurde die Ursache aber nicht.' : 'Gemeldet habt ihr es aber nicht.'), gefunden.t);
            else if (!regulaer && z.t < 240) nochNicht();
            else if (dachte.length) minus(noetig ? 'schlecht' : 'mittel', g(42), 'Du hast an ' + reihe(dachte) + ' gedacht. ' + war, erste);
            else if (Object.keys(z.befunde).length > 2) minus(noetig ? 'schlecht' : 'mittel', g(42), 'Ihr habt gesucht, aber die Ursache nicht benannt. ' + war, erste);
            else minus(kurz && !noetig ? 'mittel' : 'schlecht', g(58), 'Nach der Ursache habt ihr kaum gesucht. ' + war, erste);
            if (gefunden && !gefunden.belegt) minus('mittel', 21, 'Du hast richtig vermutet, aber ohne passenden Hinweis. Frag erst nach und sieh nach.', gefunden.t);
        }
        if (blind.length) minus(blind.length > 1 ? 'schlecht' : 'mittel', 62, 'Du hast ' + reihe(blind.map(x => ursache(x.id).eingriff)) + ', obwohl kein Befund dafür sprach. Erst fragen und nachsehen, dann behandeln.', blind[0].t);
        aufgehalten(['behandeltBlind'], 37);
        if (z.uebergabe && z.uebergabe.verpasst) minus('mittel', 23, 'Die Notärztin hat keine Übergabe bekommen.', z.nef.da);
        else if (H('uebergabe')) minus('mittel', 19, H('uebergabe').text, z.nef.da);
        else if (z.uebergabe && z.uebergabe.von) { plus(1.2, 'Deine Übergabe an die Notärztin stimmte in jedem Punkt.'); if (!RICHTIG.length) t.push('Deine Übergabe an die Notärztin stimmte in jedem Punkt.'); }
        if (H('anweisung')) minus('mittel', 26, H('anweisung').text, H('anweisung').t);
        else if (z.befolgt) plus(1.3, 'Die Ansage der Notärztin hast du sofort ausgeführt.');
        if (RICHTIG.length || t.length) zeile('ursache', RICHTIG.length || blind.length ? 'Ursache und Team' : 'Team', { lektion: rs ? 'rs15' : '2.6' });
        stark.sort((a, b) => b.gewicht - a.gewicht); mangel.sort((a, b) => b.gewicht - a.gewicht);
        const kontrollen = z.namen.map(n => { const p = z.pausen.filter(x => x.nr === n.nr && x.dauer != null); return { nr: n.nr, t: n.t, rhythmus: n.rhythmus, was: e.filter(x => x.nr === n.nr).map(x => x.was), richtig: e.filter(x => x.nr === n.nr).every(x => x.richtig), pause: p.length ? Math.round(Math.max.apply(null, p.map(pausenLaenge))) : null }; });
        return {
            zeilen, stark: stark.slice(0, 3).map(x => x.text), mitnehmen: mangel.slice(0, 3), gut: zeilen.filter(x => x.stufe === 'gut').length, regulaer, geschafft: regulaer && zeilen.every(x => x.stufe === 'gut'),
            rosc: z.rosc, dauer: rund(ende), schocks: z.schocks, warum: warum(zeilen, regulaer), gelernt: fall.gelernt || D.MERKSATZ[rs ? 'aed' : fall.rhythmus || 'VF'] || '', kontrollen, hilfe, laengste: Math.round(laengste.d),
            band: { druck: z.druck.slice(), pausen: z.pausen.slice(), schocks: z.schockT.slice(), gaben: z.gaben.slice(), nef: z.nef.da, sga: z.sgaT, ende: rund(z.t) },
            fehler: z.fehler.slice(), hinweise: z.hinweise.slice(), bewahrt: z.bewahrt.slice()
        };
    }
    function laengsterEinsatz() {           // je Person; Pausen unter 26 Sekunden sind keine Erholung, kurzes Einspringen zählt nicht mit
        let max = { d: 0, wer: null, t: null };
        z.personen.forEach(p => {
            let summe = 0, bis = null, ab = null;
            z.druck.filter(d => d.wer === p.id && !(d.kurz && (d.bis == null ? z.t : d.bis) - d.von <= EINSPRINGEN)).forEach(d => {
                const e = d.bis == null ? z.t : d.bis;
                if (bis != null && d.von - bis < 26) summe += e - d.von; else { summe = e - d.von; ab = d.von; }
                bis = e; if (summe > max.d) max = { d: summe, wer: p.id, t: ab + 125 };
            });
        });
        return max;
    }
    // Ein Satz zum Verlauf. Lob nur, wenn wirklich alles gut war.
    function warum(zeilen, regulaer) {
        const lang = pauseLang(10.5), vergessen = z.fehler.some(f => f.id === 'schockVergessen');
        if (z.rosc != null) {
            if (zeilen.every(x => x.stufe === 'gut')) return verlauf.ursacheNoetig ? (rs ? 'Ihr habt gut gedrückt und die Ursache früh erkannt. Deshalb kam der Kreislauf zurück.' : 'Ihr habt gut gedrückt und die Ursache behoben. Deshalb kam der Kreislauf zurück.') : rs ? 'Ihr habt fast ohne Pause gedrückt und ' + (z.schocks ? 'jeden empfohlenen Schock abgegeben' : 'gut beatmet') + '. Deshalb kam der Kreislauf zurück.' : 'Ihr habt fast ohne Pause gedrückt und das Richtige zur richtigen Zeit getan. Deshalb kam der Kreislauf zurück.';
            if (vergessen) return 'Der Kreislauf ist zurück. Mit jedem nötigen Schock wäre er in dieser Übung früher gekommen.';
            if (lang > 1) return 'Der Kreislauf ist zurück, aber erst nach ' + uhr(z.rosc) + ' Minuten. Mit Pausen unter 10 Sekunden geht es in dieser Übung früher.';
            return 'Der Kreislauf ist zurück. Einiges geht aber noch besser, das steht unten.';
        }
        if (!regulaer) return zeilen.every(x => x.stufe === 'gut' || x.stufe === 'offen') ? 'Bis hierher war es richtig. Spiel den Einsatz einmal bis zum Ende.' : 'Du hast vorzeitig beendet. Im Einsatz wird weitergedrückt, bis der Kreislauf zurück ist oder die Notärztin entscheidet.';
        if (fall.lyse) return z.lyseT != null ? 'Hier kann nur die Notärztin die Ursache behandeln. Sie hat das Mittel gegeben, das das Gerinnsel auflöst. Ihr drückt weiter, oft noch 60 bis 90 Minuten.' : 'Hier hilft nur ein Mittel, das das Gerinnsel auflöst. Dafür braucht die Notärztin euren Verdacht.';
        if (verlauf.rosc === false) return (fall.w ? 'Diese Patientin' : 'Dieser Patient') + ' war nicht mehr zu retten, auch nicht mit der besten Arbeit. Das ist nicht eure Schuld.';
        if (verlauf.ursacheNoetig && !z.behandelt.some(b => b.ok)) return 'Solange die Ursache nicht behandelt ist, kommt der Kreislauf hier nicht zurück.';
        if (vergessen) return 'Ein nötiger Schock wurde nicht ausgelöst. Ohne ihn kommt der Kreislauf in dieser Übung nicht zurück.';
        if (lang > 0) return 'In jeder langen Pause fällt der Blutdruck in Herz und Gehirn sofort ab. Mit kürzeren Pausen hätte ' + ER.toLowerCase() + ' bessere Chancen gehabt.';
        if (!mittelDa()) return 'Ihr habt gut gedrückt. Aber die Medikamente fehlten noch.';
        return z.nef.da ? 'Die Reanimation läuft weiter. Das Notarzt-Team bleibt mit euch dran.' : 'Die Reanimation läuft weiter, bis das Notarzt-Team da ist.';
    }

    return {
        optionen: o, zustand: z, regel, fall, aed, rs, hilfe, aktionen, ursache, ursachen: RICHTIG, tick, tu, moeglich, einwand, rat, loesung, auswertung, wer, ansage, saetze, dauer, freie, mundVoll, anderePerson, empfohlen, muede,
        uebergabeSaetze, takt, beenden, etco2, zeichen, rundeZeit, schockbar, vorspulZiel, naechsterHalt, laeuft, gegeben, letzteAdr, druckAnteil, herzkonto, person, pausenLaenge,
        letzteMeldung: () => letzteMeldung,
        bisSchritt(n) { while (z.n < n && !z.ende) schritt(); }
    };
}

// Spielt die gemerkten Aktionen bis kurz vor Nummer „bis“ ab und liefert eine neue, gleiche Lage
function nachspielen(o, aktionen, bis) {
    const r = neu(o);
    aktionen.slice(0, bis).forEach(x => { r.bisSchritt(x.n); r.tu(x.a, x.x, x.w); });
    if (aktionen[bis]) r.bisSchritt(aktionen[bis].n);
    return r;
}

// Folgt den Hilfen. Für Prüfskripte, „Zeig es mir“ und den Einstieg mitten im Einsatz.
// ende(r) → true hält an · denk: Sekunden vor jeder Aktion · lesen: Sekunden am Monitor
function autospiel(r, ende, w) {
    w = w || {};
    const z = r.zustand, denk = w.denk != null ? w.denk : 1, lesen = w.lesen != null ? w.lesen : 3;
    for (let i = 0; i < 5000 && !z.ende && z.phase !== 'rosc' && !(ende && ende(r)); i++) {
        if (z.offenerRhythmus) { r.tu('nennen', z.offenerRhythmus.rhythmus); continue; }
        const rat = r.rat();
        if (!rat) { r.tick(0.5); continue; }
        if (w.nie && w.nie.includes(rat.aktion)) { r.tick(rat.aktion === 'stopp' ? 5 : 1); if (rat.aktion === 'uebergabe') r.tu('uebergabe', null); continue; }
        switch (rat.aktion) {
            case 'warten': { const h = r.naechsterHalt(); r.tick(h != null ? Math.min(2, Math.max(0.05, h - z.t)) : 0.25); break; }
            case 'atemurteil': r.tick(w.atemzeit || 6); r.tu('atemurteil', w.atemurteil || 'nicht'); break;
            case 'druecken': r.tick(denk); r.tu('druecken', rat.extra); break;
            case 'entscheiden': r.tick(lesen); r.tu('entscheiden', w.immer || r.loesung(), r.empfohlen()); break;
            case 'weiter': r.tick(denk); r.tu('weiter', null, w.ohneWechsel ? z.letzterDruecker : rat.extra); break;
            case 'vermuten': r.tick(denk); r.tu('vermuten', r.ursachen[0]); break;
            case 'uebergabe': r.tick(8); r.tu('uebergabe', r.uebergabeSaetze().map(() => true)); break;
            case 'vorspulen': { const bis = r.vorspulZiel(); for (let k = 0; k < 400 && !z.ende && z.t < bis - 0.05 && r.vorspulZiel() != null; k++) r.tick(Math.min(1, Math.max(0.05, bis - z.t))); break; }
            default: r.tick(denk); r.tu(rat.aktion, rat.extra);
        }
    }
    return r;
}

const ReaKern = { neu, nachspielen, autospiel, SCHOCKBAR, FRAGEZEIT, RUNDE, LADEN_AB, STOPP_AB, ZU_FRUEH_BIS, uhr, sehen };
if (typeof module !== 'undefined' && module.exports) module.exports = ReaKern; else global.ReaKern = ReaKern;
})(typeof window !== 'undefined' ? window : globalThis);
