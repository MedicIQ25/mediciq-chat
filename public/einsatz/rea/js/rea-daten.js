// ==========================================================================================
// medicIQ – Reanimation: Inhalte (Landesregeln, Ansagen, Ursachen, Szenen)
// ==========================================================================================
// Hier stehen alle Texte und Werte, die fachlich geprüft werden müssen. Kein Programmablauf.
// Quellen: SAA/BPR 2025 der 6 Länder (S. 44, 49, 85, 93), Landesdokumente (algo/daten/*.js),
// ERC-Leitlinien 2025 über die geprüften Lektionen 2.6 und 5.7, RS-Lektion 15.
// ==========================================================================================
(function (global) {
'use strict';

// ------------------------------------------------------------------ Landesregeln
// adrSchock: nach dem wievielten Schock kommt bei Kammerflimmern das erste Adrenalin?
// ladenZuerst: der Defi wird schon vor der 1. Kontrolle geladen (6 Länder, S. 85) · ohneVorladen: laden erst nach der Kontrolle (RLP Z1)
// pulsAb: Pulskontrolle erst ab dieser Kontrolle (RLP Z1) · pulsBeiCo2: ein starker CO₂-Anstieg ist ein Grund für die Pulskontrolle (Hessen K12)
// vektorAb: Pads vorne-hinten erst ab so vielen Leuten (RLP Z1: mehr als 2 Helfer)
// atemwegBeiBedarf: Atemwegshilfe nur, wenn die Beatmung mit Beutel und Maske nicht reicht (RLP S. 35 und 36)
// amio2Kann: Amiodaron 150 mg nach dem 5. Schock ist möglich, aber keine Pflicht (RLP S. 35, Saarland S. 16)
// energieFest: fest vorgegebene Energie, sie wird auch später nicht gesteigert (Thüringen S. 29)
// schockserie: Beginnt das Kammerflimmern vor euren Augen und kleben die Pads schon, sind so viele Schocks direkt hintereinander richtig (Niedersachsen,
//   NUN 2026, S. 27). Für das Adrenalin zählen sie zusammen als ein Schock, für das Amiodaron zählt jeder einzeln.
// pulsNurBeiZeichen: Bei einem geordneten Rhythmus ist auch Weiterdrücken richtig, solange das CO₂ gemessen wird und nicht stark steigt und kein
//   Lebenszeichen da ist (Hessen K12, S. 17). Tasten bleibt richtig. Ohne CO₂-Messung bleibt die Pulskontrolle Pflicht.
// naloxon: Naloxon geht auch ohne Zugang, Menge und Weg nennt das Land. Rheinland-Pfalz D 7, S. 82 · Schleswig-Holstein 10.0, S. 97 ·
//   Bremer Fibel 2024, PDF-S. 39 · Berlin SOP V 35, PDF-S. 82 und 83 · Bayern, Medikamente S. 2 · Thüringen 2026/27, PDF-S. 58 und 72
const Q6 = 'SAA/BPR 2025: Reanimation Erwachsene (S. 85), Epinephrin (S. 49), Amiodaron (S. 44)';
const L6 = { adrSchock: 3, abstandText: 'alle 4 Minuten', ladenZuerst: true, quelle: Q6 };
const LAENDER = {
    'Baden-Württemberg': L6,
    'Bayern': { naloxon: { mg: '1,8', weg: 'in die Nase' }, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Bayern, Medikamentenblatt Epinephrin (22.10.2025)' },
    'Berlin': { naloxon: { mg: '0,8', weg: 'in den Muskel' }, adrSchock: 2, abstandText: 'alle 4 Minuten', quelle: 'Berlin, SOP V 01 Reanimation (S. 14 und 15)' },
    'Brandenburg': L6,
    'Bremen': { naloxon: { mg: '0,4', weg: 'in den Muskel' }, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Bremen, S. 18' },
    'Hamburg': L6,   // Vorgaben der Feuerwehr nicht öffentlich: geübt wird mit SAA und BPR 2025
    'Hessen': { pulsBeiCo2: true, pulsNurBeiZeichen: true, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Hessen, Algorithmus K12 (S. 17)' },
    'Mecklenburg-Vorpommern': L6,
    'Niedersachsen': { schockserie: 3, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Niedersachsen, Versorgungspfade (S. 27 und 28)' },
    'NRW': L6,
    'Rheinland-Pfalz': { pulsAb: 2, ohneVorladen: true, vektorAb: 3, atemwegBeiBedarf: true, amio2Kann: true, naloxon: { mg: '0,8', weg: 'in den Muskel' }, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Rheinland-Pfalz, Algorithmus Z1 (S. 35)' },
    'Saarland': { amio2Kann: true, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Saarland, Medizinische Kompetenz: Adrenalin (S. 13), Amiodaron (S. 16), Manuelle Defibrillation (S. 37)' },
    'Sachsen': L6,
    'Sachsen-Anhalt': L6,
    'Schleswig-Holstein': { naloxon: { mg: '0,8', weg: 'in den Muskel' }, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Schleswig-Holstein, Medikamentenblatt Adrenalin (S. 69)' },
    'Thüringen': { energieFest: '200 Joule', naloxon: { mg: '0,4', weg: 'in die Nase' }, adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'Thüringen, Reanimation Erwachsene (S. 65)' }
};
const LAND_SONST = { adrSchock: 3, abstandText: 'alle 3 bis 5 Minuten', quelle: 'ERC-Leitlinien 2025' };

// ------------------------------------------------------------------ Aufgaben im Team
// ich: das sagst du, wenn du es selbst machst · an: Ansage an eine andere Person ({n} = Name)
// ok: so wiederholt die Person die Ansage · fertig: Meldung am Ende · du/er: steht am Schild der Person
// dauer: Sekunden auf der Einsatzuhr, so lange braucht eine geübte Person etwa (eine drückt, die andere macht es; siehe ZEITEN.md).
// Haben alle zu tun, läuft die Uhr am Bildschirm von selbst vor. · patient: braucht Hände am Patienten, ruht bei „Stopp“
// nur: ab dieser Ausbildung (notsan) oder nur die Notärztin (arzt)
const AUFGABEN = {
    notruf:      { name: 'Notarzt nachfordern', ich: 'Ich fordere den Notarzt nach.', an: '{n}, Notarzt nachfordern!', ok: 'Notarzt nachfordern. Mache ich.', fertig: 'Leitstelle: „Verstanden. Der Notarzt ist unterwegs.“', du: 'du funkst', er: 'funkt', dauer: 15, patient: false },
    mund:        { name: 'Mundraum ansehen', ich: 'Ich sehe in den Mund.', an: '{n}, sieh in den Mund!', ok: 'Mund. Sehe ich nach.', fertig: 'Der Mund ist frei.', du: 'du siehst nach', er: 'sieht nach', dauer: 5, patient: true },
    absaugen:    { name: 'Mund absaugen', ich: 'Ich drehe den Kopf zur Seite und sauge ab.', an: '{n}, saug den Mund ab!', ok: 'Absaugen. Mache ich.', fertig: 'Der Mund ist wieder frei.', du: 'du saugst ab', er: 'saugt ab', dauer: 20, patient: true },
    pads:        { name: 'Pads kleben', ich: 'Brust frei, ich klebe die Pads. Weiterdrücken!', an: '{n}, Brust frei machen und Pads kleben!', ok: 'Pads kleben. Mache ich.', fertig: 'Die Pads kleben.', du: 'du klebst Pads', er: 'klebt Pads', dauer: 30, patient: true },
    bvm:         { name: 'Beatmen', ich: 'Ich beatme mit Beutel und Maske, 30 zu 2.', an: '{n}, beatme mit Beutel und Maske!', ok: 'Beutel und Maske, 30 zu 2. Mache ich.', fertig: 'Die Beatmung läuft: 30 Mal drücken, 2 Mal beatmen.', du: 'du beatmest', er: 'beatmet', dauer: 25, patient: true },
    kapno:       { name: 'Kapnographie anschließen', kurz: 'CO₂ messen', ich: 'Ich schließe die Kapnographie an.', an: '{n}, schließ die Kapnographie an!', ok: 'Kapnographie. Mache ich.', fertig: 'Die Kapnographie misst. Ziel beim Drücken: über 15 mmHg.', du: 'du schließt an', er: 'schließt an', dauer: 15, patient: true },
    sga:         { name: 'Atemwegshilfe einlegen', kurz: 'Atemweg sichern', ich: 'Ich lege die Atemwegshilfe ein. Weiterdrücken!', an: '{n}, leg die Atemwegshilfe ein!', ok: 'Atemwegshilfe. Mache ich.', fertig: 'Die Atemwegshilfe sitzt. Jetzt ohne Pause drücken, dazu 10 Beatmungen pro Minute.', du: 'Atemwegshilfe', er: 'Atemwegshilfe', dauer: 45, patient: true, nur: 'notsan' },
    tubus:       { name: 'Intubieren', ich: 'Ich intubiere.', an: '{n}, bitte intubieren. Wir drücken weiter.', ok: 'Ich intubiere. Drückt weiter!', fertig: 'Der Tubus liegt, das CO₂ zeigt es. Jetzt ohne Pause drücken, dazu 10 Beatmungen pro Minute.', du: 'du intubierst', er: 'intubiert', dauer: 180, patient: true, nur: 'arzt' },
    iv:          { name: 'Zugang in die Vene', kurz: 'Zugang Vene', ich: 'Ich lege einen Zugang in die Vene.', an: '{n}, leg einen Zugang in die Vene!', ok: 'Zugang in die Vene. Mache ich.', fertig: 'Der Zugang in der Vene liegt.', du: 'du legst Zugang', er: 'legt Zugang', dauer: 90, vorbereitet: 60, fehlversuch: 75, patient: true, nur: 'notsan' },
    io:          { name: 'Zugang in den Knochen', kurz: 'Zugang Knochen', ich: 'Ich bohre einen Zugang in den Knochen.', an: '{n}, bohr einen Zugang in den Knochen!', ok: 'Zugang in den Knochen. Mache ich.', fertig: 'Der Zugang im Knochen liegt.', du: 'du bohrst', er: 'bohrt Zugang', dauer: 55, patient: true, nur: 'notsan' },
    adrAuf:      { name: 'Adrenalin aufziehen', ich: 'Ich ziehe Adrenalin auf, 1 Milligramm.', an: '{n}, zieh Adrenalin auf, 1 Milligramm!', ok: 'Adrenalin, 1 Milligramm. Ziehe ich auf.', fertig: 'Adrenalin 1 mg ist aufgezogen.', du: 'du ziehst auf', er: 'zieht auf', dauer: 40, patient: false },
    adrGeben:    { name: 'Adrenalin geben', ich: 'Ich gebe Adrenalin, 1 Milligramm.', an: '{n}, gib Adrenalin, 1 Milligramm!', ok: 'Adrenalin, 1 Milligramm. Gebe ich.', fertig: 'Adrenalin 1 mg ist drin, nachgespült.', du: 'du spritzt', er: 'spritzt', dauer: 15, patient: true, nur: 'notsan' },
    amioAuf:     { name: 'Amiodaron aufziehen', ich: 'Ich ziehe Amiodaron auf, {x} Milligramm.', an: '{n}, zieh Amiodaron auf, {x} Milligramm!', ok: 'Amiodaron, {x} Milligramm. Ziehe ich auf.', fertig: 'Amiodaron {x} mg ist aufgezogen.', du: 'du ziehst auf', er: 'zieht auf', dauer: 50, patient: false },
    amioGeben:   { name: 'Amiodaron geben', ich: 'Ich gebe Amiodaron, {x} Milligramm.', an: '{n}, gib Amiodaron, {x} Milligramm!', ok: 'Amiodaron, {x} Milligramm. Gebe ich.', fertig: 'Amiodaron {x} mg ist drin, nachgespült.', du: 'du spritzt', er: 'spritzt', dauer: 15, patient: true, nur: 'notsan' },
    vorbereiten: { name: 'Zugang vorbereiten', ich: 'Ich bereite Zugang und Infusion vor.', an: '{n}, bereite Zugang und Infusion vor!', ok: 'Zugang und Infusion. Mache ich.', fertig: 'Zugang und Infusion liegen bereit.', du: 'du bereitest vor', er: 'bereitet vor', dauer: 70, patient: false },
    vektor:      { name: 'Neue Pads: vorne und hinten', kurz: 'Pads vorne-hinten', ich: 'Ich lege neue Pads für vorne und hinten bereit und stelle die Energie höher.', an: '{n}, leg neue Pads für vorne und hinten bereit, Energie höher!', ok: 'Neue Pads, Energie höher. Mache ich.', fertig: 'Die neuen Pads liegen bereit, die Energie ist höher gestellt. Geklebt wird bei der nächsten Kontrolle.', du: 'du holst Pads', er: 'holt Pads', dauer: 20, patient: false },
    uebergabe:   { name: 'Übergabe', du: 'du übergibst', er: 'hört zu', dauer: 45, patient: false },
    // Bei diesen beiden stehen Sätze und Zeiten unter SEHEN und URSACHEN
    sehen:       { name: 'Nachsehen', du: 'du siehst nach', er: 'sieht nach', patient: true },
    behandeln:   { name: 'Ursache behandeln', du: 'du behandelst', er: 'behandelt', patient: true }
};
// Auf der Übungsseite sind Rettungssanitäter mit dem KTW als Erste und zu zweit da, deshalb rufen sie RTW und Notarzt.
// Im Einsatz-Simulator sind sie selbst der RTW (fall.selbstRtw): Dort gelten die Sätze aus AUFGABEN.notruf.
const NOTRUF_RS = { name: 'RTW und Notarzt rufen', ich: 'Ich fordere RTW und Notarzt nach.', an: '{n}, RTW und Notarzt nachfordern!', ok: 'RTW und Notarzt. Mache ich.', fertig: 'Leitstelle: „Verstanden. RTW und Notarzt sind unterwegs.“' };

// In Ländern mit fester Energie bleibt sie gleich, nur die Pads wandern
const VEKTOR_FEST = { ich: 'Ich lege neue Pads für vorne und hinten bereit.', an: '{n}, leg neue Pads für vorne und hinten bereit!', ok: 'Neue Pads. Mache ich.', fertig: 'Die neuen Pads liegen bereit. Geklebt wird bei der nächsten Kontrolle.' };

// ------------------------------------------------------------------ Ursachen: 4 H und HITS
// vorOrt: das Team kann sofort etwas tun · nur: ab dieser Ausbildung · zugang: geht nur mit Zugang
// dauer: Sekunden auf der Einsatzuhr · denk: „Ich denke an …“ · eingriff: steht in der Auswertung, wenn ohne passenden Befund behandelt wurde
// spur: Hier findet man meistens die Hinweise darauf. Gilt nur im Einsatz, die Szenen nennen ihre Hinweise selbst (belege).
const MELDEN = { dauer: 25, knopf: 'Verdacht melden', ich: 'Ich melde den Verdacht an Leitstelle und Klinik.', an: '{n}, melde den Verdacht an Leitstelle und Klinik!', ok: 'Verdacht melden. Mache ich.', fertig: 'Leitstelle: „Verstanden. Wir melden euch in der Klinik an.“', du: 'du meldest', er: 'meldet', vorOrt: false };
const URSACHEN = [
    { id: 'hypoxie', spur: ['davor', 'lunge', 'haut'], dauer: 15, gruppe: '4 H', name: 'Sauerstoffmangel', denk: 'einen Sauerstoffmangel', fach: 'Hypoxie', knopf: 'Beatmung und Sauerstoff prüfen', kurz: 'Sauerstoff prüfen', ich: 'Ich prüfe Beatmung und Sauerstoff.', an: '{n}, prüf Beatmung und Sauerstoff!', ok: 'Beatmung und Sauerstoff. Prüfe ich.', fertig: 'Der Brustkorb hebt sich gut, der Sauerstoff ist voll aufgedreht.', vorOrt: true },
    { id: 'hypovolaemie', spur: ['davor', 'haut', 'blutung'], dauer: 70, gruppe: '4 H', name: 'Volumenmangel', denk: 'einen Volumenmangel', eingriff: 'eine Infusion gegeben', fach: 'Hypovolämie', knopf: 'Blutung stoppen, Infusion geben', kurz: 'Blutung und Infusion', ich: 'Ich stoppe die Blutung und gebe eine Infusion.', an: '{n}, stopp die Blutung und gib eine Infusion!', ok: 'Blutung und Infusion. Mache ich.', fertig: 'Die Infusion läuft.', vorOrt: true, nur: 'notsan', zugang: true },
    Object.assign({ id: 'kalium', spur: ['davor', 'krank', 'mittel', 'werte'], gruppe: '4 H', name: 'Kalium, Stoffwechsel', denk: 'eine Störung im Stoffwechsel', fach: 'Hypo- oder Hyperkaliämie' }, MELDEN),
    Object.assign({ id: 'temperatur', spur: ['davor', 'werte', 'haut'], gruppe: '4 H', name: 'Zu kalt, zu heiß', denk: 'eine Unterkühlung oder Überhitzung', fach: 'Hypo- oder Hyperthermie' }, MELDEN),
    Object.assign({ id: 'herzbeutel', spur: ['davor', 'krank', 'hals'], gruppe: 'HITS', name: 'Blut im Herzbeutel', denk: 'Blut im Herzbeutel', fach: 'Herzbeuteltamponade' }, MELDEN),
    { id: 'intoxikation', spur: ['davor', 'mittel', 'haut'], dauer: 60, gruppe: 'HITS', name: 'Vergiftung', denk: 'eine Vergiftung', eingriff: 'das Gegenmittel gegeben', fach: 'Intoxikation', knopf: 'Gegenmittel geben', ich: 'Ich gebe das Gegenmittel.', an: '{n}, gib das Gegenmittel!', ok: 'Gegenmittel. Gebe ich.', fertig: 'Das Gegenmittel ist drin.', vorOrt: true, nur: 'notsan', zugang: true },
    Object.assign({ id: 'infarkt', spur: ['davor', 'krank', 'haut'], gruppe: 'HITS', name: 'Herzinfarkt', denk: 'einen Herzinfarkt', fach: 'Thromboembolie' }, MELDEN),
    Object.assign({ id: 'embolie', spur: ['davor', 'krank', 'beine', 'hals'], gruppe: 'HITS', name: 'Lungenembolie', denk: 'eine Lungenembolie', fach: 'Thromboembolie' }, MELDEN),
    { id: 'spannungspneu', spur: ['davor', 'lunge', 'hals'], dauer: 40, gruppe: 'HITS', name: 'Spannungspneu', denk: 'einen Spannungspneu', eingriff: 'den Brustkorb entlastet', fach: 'Spannungspneumothorax', knopf: 'Brustkorb entlasten', ich: 'Ich entlaste den Brustkorb.', an: '{n}, entlaste den Brustkorb!', ok: 'Brustkorb entlasten. Mache ich.', fertig: 'Der Brustkorb ist entlastet.', vorOrt: true, nur: 'notsan' }
];
// Nur im echten Einsatz: Manche Fälle brauchen bei derselben Ursache eine andere Behandlung. fall.anders = { intoxikation: 'melden' }
// melden: kein Gegenmittel im Rettungsdienst · glukose: 8 bis 10 g i.v. (SAA Glucose) · kuehlen: Hitzschlag (Lektion 8.11). Zeiten geschätzt.
// gegenmittel: So erkennt der Kern, dass das Gegenmittel hier Naloxon ist (Landesregel naloxon). Eine Szene trägt es selbst (Parkbank).
const BEHANDLUNG = {
    melden:   Object.assign({ kurz: null, eingriff: null, nur: null, zugang: false }, MELDEN),
    naloxon:  { gegenmittel: 'naloxon', knopf: 'Naloxon geben', kurz: null, ich: 'Ich gebe Naloxon.', an: '{n}, gib Naloxon!', ok: 'Naloxon. Gebe ich.', fertig: 'Naloxon ist drin.', eingriff: 'Naloxon gegeben' },
    glukose:  { dauer: 60, knopf: 'Glukose geben', kurz: null, ich: 'Ich gebe Glukose in den Zugang.', an: '{n}, gib Glukose in den Zugang!', ok: 'Glukose. Gebe ich.', fertig: 'Die Glukose ist drin.', du: 'du spritzt', er: 'spritzt', vorOrt: true, nur: 'notsan', zugang: true },
    kuehlen:  { dauer: 60, knopf: 'Kühlen', kurz: null, ich: 'Ich mache die Haut nass und lege Kältepacks an.', an: '{n}, mach die Haut nass und leg Kältepacks an!', ok: 'Kühlen. Mache ich.', fertig: 'Die Haut ist nass, Kältepacks liegen an Hals, Achseln und Leisten.', du: 'du kühlst', er: 'kühlt', vorOrt: true }
};

// Fragen gehen nur mit der Stimme, also auch beim Drücken. Nachsehen braucht freie Hände.
const FRAGEN = [
    { id: 'davor', frage: 'Was ist direkt davor passiert?' },
    { id: 'krank', frage: 'Welche Krankheiten hat er?', frageW: 'Welche Krankheiten hat sie?' },
    { id: 'mittel', frage: 'Welche Medikamente nimmt er?', frageW: 'Welche Medikamente nimmt sie?' }
];
const SEHEN = [
    { id: 'lunge', dauer: 15, name: 'Brustkorb abhören', ich: 'Ich höre den Brustkorb ab.', an: '{n}, hör den Brustkorb ab!', ok: 'Brustkorb abhören. Mache ich.' },
    { id: 'hals', dauer: 5, name: 'Halsvenen ansehen', ich: 'Ich sehe mir die Halsvenen an.', an: '{n}, sieh dir die Halsvenen an!', ok: 'Halsvenen. Sehe ich mir an.' },
    { id: 'haut', dauer: 10, name: 'Haut und Pupillen', ich: 'Ich sehe mir Haut und Pupillen an.', an: '{n}, sieh dir Haut und Pupillen an!', ok: 'Haut und Pupillen. Sehe ich mir an.' },
    { id: 'beine', dauer: 10, name: 'Beine ansehen', ich: 'Ich sehe mir die Beine an.', an: '{n}, sieh dir die Beine an!', ok: 'Beine. Sehe ich mir an.' },
    { id: 'blutung', dauer: 20, name: 'Blutungen suchen', ich: 'Ich suche nach Blutungen.', an: '{n}, such nach Blutungen!', ok: 'Blutungen. Suche ich.' },
    { id: 'werte', dauer: 60, name: 'Zucker, Temperatur', ich: 'Ich messe Blutzucker und Temperatur.', an: '{n}, miss Blutzucker und Temperatur!', ok: 'Zucker und Temperatur. Messe ich.' }
];

const RHYTHMUS_NAME = { VF: 'Kammerflimmern', PVT: 'Pulslose VT', ASY: 'Nulllinie (Asystolie)', PEA: 'PEA', ROSC: 'Geordnet mit Puls' };
// Merksatz in der Auswertung, wenn der Fall keinen eigenen mitbringt (Stillstand mitten im Einsatz)
const MERKSATZ = {
    VF: 'Bei Kammerflimmern helfen vor allem zwei Dinge: fast ohne Pause drücken und früh schocken.',
    PVT: 'Eine pulslose VT behandelt ihr wie Kammerflimmern: fast ohne Pause drücken und früh schocken.',
    ASY: 'Bei einer Nulllinie hilft kein Schock. Es zählen Drücken, Beatmen, frühes Adrenalin und die Ursache.',
    PEA: 'Ein geordneter Rhythmus ohne Puls heißt PEA. Hier hilft kein Schock. Es zählen Drücken, Beatmen, frühes Adrenalin und die Ursache.',
    aed: 'Der AED sagt dir, wann geschockt wird. Du sorgst dafür, dass sofort weitergedrückt wird.'
};

// ------------------------------------------------------------------ Szenen
// rhythmus: VF | PVT | PEA | ASY · ekg: so sieht der geordnete Rhythmus auf dem Monitor aus
// verlauf: roscSchock = frühestens nach diesem Schock · ursacheNoetig = ohne Behandlung kein Kreislauf · rosc:false = nicht vor Ort
// belege = Befunde, die zur Ursache führen · lageBeleg = schon die Lage spricht dafür · tipp = Rückfrage der Notärztin, wenn die Ursache noch fehlt
// verlauf.nachSchock = {2: 'PEA'}: nach diesem Schock wechselt der Rhythmus · tun = eigene Sätze für die Behandlung · lyse = Satz der Notärztin
// mund: das liegt im Mund (fehlt = frei) · mundSonst: eigener Satz, wenn es nichts abzusaugen gibt
// Nur im Einsatz: ursachen = mehrere richtige Antworten, die wichtigste zuerst (sonst ursache) · anders = siehe BEHANDLUNG ·
// sehenSonst = Satz, wenn der Einsatz zu einem Blick keinen Befund hat
// varianten: andere Verläufe derselben Szene für „Wie in der Prüfung“. Nummer 0 ist immer der Grundfall, damit bleibt der Kern ohne Zufall.
const SZENEN = [
    {
        id: 'wohnzimmer', fuer: ['notsan', 'rs'], titel: 'Druck auf der Brust', ort: 'Wohnzimmer', wer: 'Mann, 68 Jahre', figur: 'senior', w: false,
        lage: 'Herr Berger hat seit einer Stunde Druck auf der Brust. Mitten im Gespräch verdreht er die Augen und sackt zusammen. Ihr legt ihn auf den Boden.',
        lageRs: 'Ihr seid mit dem KTW in der Nähe und als Erste da. Herr Berger hat seit einer Stunde Druck auf der Brust. Plötzlich sackt er zusammen. Ihr legt ihn auf den Boden.',
        beginn: 'beobachtet', rhythmus: 'VF', ursache: 'infarkt', lageBeleg: true, belege: ['davor', 'krank', 'haut'],
        verlauf: { roscSchock: 4 }, ekg: { rhythmus: 'sinus', hf: 78 },
        fragen: {
            davor: 'Frau Berger: „Seit einer Stunde hatte er Druck auf der Brust und hat stark geschwitzt.“',
            krank: 'Frau Berger: „Hoher Blutdruck. Und er raucht viel.“',
            mittel: 'Frau Berger: „Nur eine Tablette gegen den Blutdruck.“'
        },
        sehen: {
            lunge: 'Beide Seiten heben sich gleich und klingen gleich.', hals: 'Die Halsvenen sind unauffällig.',
            haut: 'Blass und nass geschwitzt. Beide Pupillen gleich.', beine: 'Beide Beine sind gleich dick.',
            blutung: 'Keine Blutung zu finden.', werte: 'Blutzucker 128 mg/dl, Temperatur 36,4 °C.'
        },
        gelernt: 'Bei Kammerflimmern helfen vor allem zwei Dinge: fast ohne Pause drücken und früh schocken. Steckt ein Herzinfarkt dahinter, muss er schnell in eine Klinik mit Herzkatheter.',
        varianten: [
            { rhythmus: 'PVT' },
            { verlauf: { nachSchock: { 2: 'PEA' } } },
            { ivFehlversuche: 2, verlauf: { roscSchock: 6 }, mund: 'Im Mund ist Erbrochenes.' }
        ]
    },
    {
        id: 'parkbank', fuer: ['notsan', 'rs'], titel: 'Reglos auf der Parkbank', ort: 'Park', wer: 'Mann, 30 Jahre', figur: 'mann', w: false,
        lage: 'Ein Spaziergänger hat den Notruf gewählt. Der Mann liegt neben einer Parkbank und bewegt sich nicht. Die Umgebung ist sicher.',
        lageRs: 'Ihr seid mit dem KTW in der Nähe und als Erste da. Der Mann liegt neben einer Parkbank und bewegt sich nicht. Die Umgebung ist sicher.',
        beginn: 'finden', rhythmus: 'ASY', ursache: 'intoxikation', gegenmittel: 'naloxon', belege: ['davor', 'haut'], tipp: 'Schaut euch einmal die Pupillen an.',
        mund: 'Im Mund ist Erbrochenes.', atmung: 'Der Brustkorb bewegt sich kaum. Einmal schnappt er nach Luft, dann nichts mehr.',
        verlauf: { ursacheNoetig: true }, ekg: { rhythmus: 'sinusbrady', hf: 54 },
        fragen: {
            davor: 'Spaziergänger: „Ein anderer Mann ist weggelaufen. Neben der Bank liegt eine Spritze.“',
            krank: 'Spaziergänger: „Das weiß ich nicht, ich kenne ihn nicht.“',
            mittel: 'Spaziergänger: „Keine Ahnung.“'
        },
        sehen: {
            lunge: 'Beide Seiten klingen gleich, wenn ihr beatmet.', hals: 'Die Halsvenen sind unauffällig.',
            haut: 'Lippen blau. Beide Pupillen winzig klein. Frische Einstiche am Arm.', beine: 'Beide Beine sind gleich dick.',
            blutung: 'Keine Blutung zu finden.', werte: 'Blutzucker 104 mg/dl, Temperatur 35,8 °C.'
        },
        tun: { ich: 'Enge Pupillen und Einstiche: Ich gebe Naloxon.', an: '{n}, enge Pupillen und Einstiche: Gib Naloxon!', ok: 'Naloxon. Gebe ich.' },
        behandlung: 'Naloxon ist drin. Der Brustkorb hebt sich bei jeder Beatmung gut.',
        gelernt: 'Bei einer Nulllinie hilft kein Schock. Es zählen Drücken, Beatmen, frühes Adrenalin und die Ursache. Enge Pupillen und Einstiche sprechen für Opioide: Das Gegenmittel heißt Naloxon.',
        gelerntRs: 'Bei einer Nulllinie empfiehlt der AED keinen Schock. Dann zählen Drücken, Beatmen und die Ursache. Enge Pupillen und Einstiche sprechen für Opioide: Sag das dem Notarzt-Team sofort.',
        varianten: [
            { ivFehlversuche: 2 },
            { mund: null, rhythmus: 'PEA', ekg: { rhythmus: 'sinusbrady', hf: 38 } }
        ]
    },
    {
        id: 'haltestelle', fuer: ['notsan'], titel: 'Stechen in der Brust', ort: 'Bushaltestelle', wer: 'Mann, 20 Jahre', figur: 'mann', w: false,
        lage: 'Ein großer, schlanker junger Mann bekommt seit einem Hustenanfall immer schlechter Luft. Auf dem Weg in den RTW wird er blau und sackt zusammen.',
        beginn: 'beobachtet', rhythmus: 'PEA', ursache: 'spannungspneu', belege: ['lunge', 'hals'], tipp: 'Hört einmal beide Seiten der Lunge ab.',
        verlauf: { ursacheNoetig: true }, ekg: { rhythmus: 'sinustachy', hf: 126 },
        fragen: {
            davor: 'Eine Freundin: „Er hat nur gehustet, dann stach es links. Die Luft wurde immer knapper.“',
            krank: 'Eine Freundin: „Er ist eigentlich gesund.“',
            mittel: 'Eine Freundin: „Er nimmt nichts.“'
        },
        sehen: {
            lunge: 'Links ist nichts zu hören. Rechts klingt es normal.', hals: 'Die Halsvenen sind prall gefüllt.',
            haut: 'Lippen blau, Haut blass. Beide Pupillen gleich.', beine: 'Beide Beine sind gleich dick.',
            blutung: 'Keine Blutung zu finden.', werte: 'Blutzucker 101 mg/dl, Temperatur 36,8 °C.'
        },
        tun: { ich: 'Links ist nichts zu hören: Ich entlaste den Brustkorb links.', an: '{n}, entlaste den Brustkorb links!', ok: 'Links entlasten. Mache ich.' },
        behandlung: 'Luft entweicht hörbar. Der Brustkorb hebt sich wieder auf beiden Seiten.',
        gelernt: 'Ein geordneter Rhythmus ohne Puls heißt PEA. Hier rettet nur, wer die Ursache findet und behebt.',
        varianten: [
            {
                fragen: { davor: 'Eine Freundin: „Er hat nur gehustet, dann stach es rechts. Die Luft wurde immer knapper.“' },
                sehen: { lunge: 'Rechts ist nichts zu hören. Links klingt es normal.' },
                tun: { ich: 'Rechts ist nichts zu hören: Ich entlaste den Brustkorb rechts.', an: '{n}, entlaste den Brustkorb rechts!', ok: 'Rechts entlasten. Mache ich.' }
            },
            { ivFehlversuche: 1 }
        ]
    },
    {
        id: 'gips', fuer: ['notsan'], titel: 'Atemnot nach dem Beinbruch', ort: 'Schlafzimmer', wer: 'Frau, 45 Jahre', figur: 'frau', w: true,
        lage: 'Seit drei Wochen trägt sie einen Gips. Heute wollte sie zum ersten Mal ohne Krücken gehen. Plötzlich bekam sie keine Luft mehr. Vor euren Augen wird sie bewusstlos.',
        beginn: 'beobachtet', rhythmus: 'PEA', ursache: 'embolie', lageBeleg: true, belege: ['davor', 'beine', 'krank', 'mittel', 'hals'], tipp: 'Was ist mit ihrem Bein?',
        verlauf: { rosc: false, uebergabe: true }, ekg: { rhythmus: 'sinustachy', hf: 118 }, hoechstdauer: 780,
        fragen: {
            davor: 'Ihre Schwester: „Sie ist aufgestanden, dann hat sie nach Luft gerungen und sich an die Brust gefasst.“',
            krank: 'Ihre Schwester: „Nichts, nur der Beinbruch vor drei Wochen.“',
            mittel: 'Ihre Schwester: „Die Pille und eine Spritze am Tag. Die Spritze hat sie oft vergessen.“'
        },
        sehen: {
            lunge: 'Beide Seiten klingen gleich und frei.', hals: 'Die Halsvenen sind deutlich gefüllt.',
            haut: 'Blass, Lippen blau. Beide Pupillen gleich.', beine: 'Gips am linken Unterschenkel. Der Oberschenkel darüber ist dick und gespannt.',
            blutung: 'Keine Blutung zu finden.', werte: 'Blutzucker 110 mg/dl, Temperatur 37,1 °C.'
        },
        lyse: 'Das passt zu einer Lungenembolie. Ich gebe ein Mittel, das das Gerinnsel auflöst. Ihr drückt weiter, das dauert jetzt.',
        gelernt: 'Bei einer Lungenembolie kann die Notärztin das Gerinnsel auflösen. Danach wird oft noch 60 bis 90 Minuten weiter reanimiert.',
        varianten: [
            { verlauf: { asyAb: 300 } },
            { sehen: { beine: 'Gips am rechten Unterschenkel. Der Oberschenkel darüber ist dick und gespannt.' }, ivFehlversuche: 1 }
        ]
    },
    {
        id: 'supermarkt', fuer: ['rs'], titel: 'Zusammenbruch an der Kasse', ort: 'Supermarkt', wer: 'Frau, 66 Jahre', figur: 'seniorin', w: true,
        lage: 'Ihr kommt gerade von einem Krankentransport und werdet angehalten: Eine Frau liegt neben der Kasse. Niemand drückt.',
        beginn: 'finden', rhythmus: 'VF', ursache: 'infarkt', belege: ['davor', 'krank', 'haut'],
        atmung: 'Einmal schnappt sie nach Luft. Dann bewegt sich der Brustkorb nicht mehr.',
        verlauf: { roscSchock: 3 }, ekg: { rhythmus: 'sinus', hf: 84 },
        fragen: {
            davor: 'Kassiererin: „Sie hat sich an die Brust gefasst und ist umgefallen. Vor zwei, drei Minuten.“',
            krank: 'Kassiererin: „Sie kauft hier oft ein. Sie hat mal von ihrem Herzen erzählt.“',
            mittel: 'Kassiererin: „Das weiß ich nicht.“'
        },
        sehen: {
            lunge: 'Beide Seiten heben sich gleich.', hals: 'Die Halsvenen sind unauffällig.', haut: 'Blass und feucht.',
            beine: 'Beide Beine sind gleich dick.', blutung: 'Keine Blutung zu finden.', werte: 'Blutzucker 119 mg/dl, Temperatur 36,2 °C.'
        },
        gelernt: 'Der AED sagt dir, wann geschockt wird. Du sorgst dafür, dass sofort weitergedrückt wird.',
        varianten: [
            { verlauf: { nachSchock: { 1: 'ASY' } } },
            { verlauf: { roscSchock: 5 }, mund: 'Im Mund ist Erbrochenes.' }
        ]
    }
];

// Eine Szene für die Rolle und die Variante (0 = Grundfall). fragen, sehen und verlauf werden ergänzt, alles andere ersetzt.
function szene(id, rolle, nr) {
    const s = SZENEN.find(x => x.id === id); if (!s) return null;
    const v = nr ? (s.varianten || [])[nr - 1] || {} : {}, f = Object.assign({}, s, v);
    ['fragen', 'sehen', 'verlauf'].forEach(k => { f[k] = Object.assign({}, s[k], v[k]); });
    if (rolle === 'rs') { if (s.lageRs) f.lage = s.lageRs; if (s.gelerntRs) f.gelernt = s.gelerntRs; }
    f.variante = nr || 0;
    return f;
}

const ReaDaten = { LAENDER, LAND_SONST, AUFGABEN, NOTRUF_RS, VEKTOR_FEST, URSACHEN, BEHANDLUNG, FRAGEN, SEHEN, RHYTHMUS_NAME, MERKSATZ, SZENEN, szene };
if (typeof module !== 'undefined' && module.exports) module.exports = ReaDaten; else global.ReaDaten = ReaDaten;
})(typeof window !== 'undefined' ? window : globalThis);
