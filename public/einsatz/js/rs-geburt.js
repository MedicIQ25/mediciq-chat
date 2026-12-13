// ==========================================================================================
// medicIQ – Einsatz-Simulator Rettungssanitäter: Thema „Geburt & Gyn“ (Kategorie gyn)
// ==========================================================================================
// Ablauf, Texte und Bewertung der Maßnahmen rund um Schwangerschaft und Geburt. rs-engine.js ruft
// diese Funktionen NUR im Thema 'gyn' auf – alle anderen Fälle laufen unverändert.
// Inhalte nach RS-Lektion 27 (Gynäkologische Notfälle und Geburtshilfe) und den BPR; Medikamente
// gibt ausschließlich der Notarzt.
//
// Feld `gyn` im Fall:
//   ssw          Schwangerschaftswoche (ab ca. 20. SSW gilt: nie flach auf den Rücken)
//   geburt       true = Geburt läuft (Kopf sichtbar): Geburtsverlauf mit Neugeborenem
//   krampfSek    Krampfanfall läuft bei Eintreffen, endet nach so vielen Sekunden (Eklampsie)
//   rueckenlage  Wirkung der Lagerung: { rr, dia, hr } = Werte, auf die sich der Kreislauf in
//                Linksseitenlage erholt; schritt = Erholung, abfall = Verschlechterung in Rückenlage
//                (je 2-Sekunden-Takt)
//   sofortLinks  true = Linksseitenlage muss in den ersten 2 Minuten kommen (Vena-cava-Kompression)
// ==========================================================================================

const GYN_WEHE_ABSTAND_MS = 60000;      // Wehen etwa jede Minute
const GYN_KOPF_AUTO_MS = 150000;        // ohne Anleitung wird der Kopf nach ca. 2,5 min geboren
const GYN_KIND_AUTO_MS = 40000;         // ... und das Kind ca. 40 s nach dem Kopf
const GYN_PLAZENTA_MS = 240000;         // Plazenta kommt ca. 4 min nach dem Kind
const GYN_ABNABELN_MIN_S = 50;          // vitale Neugeborene etwa 1 min nach der Geburt abnabeln
const GYN_WAERME_MAX_S = 90;            // danach kühlt das nasse Neugeborene merklich aus

function gynCfg() { return (p.activeCase && p.activeCase.gyn) || {}; }

// --- Geburtsfenster (geburt-fenster.js) ---
// Bei laufender Geburt (gyn.geburt) wird die Geburt im eigenen Fenster begleitet. Die Einzelknöpfe
// mit fenster: true sind dann ausgeblendet; das Fenster meldet die erledigten Schritte als die
// bisherigen Tokens zurück, damit requiredActions/contraActions unverändert werten.
const GYN_FENSTER_MAP = { kopf_angesehen: 'kopf_sichtbar', vaginal: 'vaginal_unters', vorbereitet: 'geburt_vorbereiten', mitpressen: 'mitpressen',
    kopf_kontrolliert: 'kopf_fuehren', gezogen: 'kind_ziehen', nb_warm: 'nb_waerme', abgesaugt: 'nb_absaugen', apgar: 'apgar',
    abgenabelt: 'abnabeln', blutung: 'blutung_pp', plazenta: 'plazenta' };
// Geräusche aus dem ElevenLabs-Auftrag (von Daniel ausgewählt)
const GYN_TOENE = { wehe: asset('geraeusche/wehe_atmen.mp3'), presswehe: asset('geraeusche/presswehe.mp3'), schrei: asset('geraeusche/neugeborenes_schrei.mp3') };
function gynFensterAktiv() { return !!(window.GeburtFenster && p.activeCase && p.activeCase.gyn && p.activeCase.gyn.geburt); }
function gynKnopfSichtbar(a) {
    if (a.token === 'geburt_fenster') return gynFensterAktiv();
    if (a.fenster && gynFensterAktiv()) return false;
    return true;
}
function gynFensterStarten(spaet) {
    const g = p.gyn;
    if (!g || !gynFensterAktiv()) return;
    if (g.fenster) { addToLog('ℹ️ Die Geburt ist abgeschlossen – das Geburtsprotokoll steht im Einsatzprotokoll.'); return; }
    if (currentPatientSound) currentPatientSound.pause();
    GeburtFenster.oeffnen({
        rolle: 'rs', sitzung: g.fensterSitzung, fall: p.activeCase, spaet: !!spaet,
        erledigt: { kopf_angesehen: done('kopf_sichtbar') },
        geschlecht: 'Mädchen', mutterpass: finding('mutterpass', ''),
        toene: GYN_TOENE, stumm: () => isMuted,
        onPause: () => {
            g.fensterGeparkt = Date.now();
            if (p.activeCase.patientSound) playPatientSound(p.activeCase.patientSound);
        },
        onEnde: gynFensterEnde
    });
}
function gynFensterEnde(erg) {
    const g = p.gyn;
    if (!g) return;
    g.fenster = erg;
    erg.schritte.forEach(k => { const t = GYN_FENSTER_MAP[k]; if (t) markDone(t); });
    // Kunstfehler im Fenster zählen wie der Klick auf den Einzelknopf
    ['kind_ziehen', 'vaginal_unters', 'nb_absaugen'].forEach(t => {
        if (done(t) && (p.activeCase.contraActions || []).some(c => c.token === t) && !p.evaluation.contraDone.includes(t)) p.evaluation.contraDone.push(t);
    });
    if (erg.schritte.includes('gezogen')) addToLog('🛑 <span class="critical">KUNSTFEHLER: Niemals am Kopf des Kindes ziehen – Verletzungsgefahr für die Halswirbelsäule des Neugeborenen! Die Drehung abwarten und den Kopf nur führen.</span>');
    if (erg.kind.geboren) {
        g.geburt = 'geboren'; g.geborenZeit = Date.now(); g.nbWarmZeit = Date.now(); g.plazentaGeboren = true;
        g.abgenabelt = !!erg.kind.abgenabelt;
        p.activeCase.patientSound = '';
        if (currentPatientSound) currentPatientSound.pause();
        p.hr = Math.max(90, p.hr - 8);
        if (erg.mutter.atonie && !erg.mutter.behandelt) { p.hr += 15; p.rr_sys -= 15; p.rr_dia -= 8; }
    }
    const zeilen = erg.protokoll.map(e => `<div class="${e.art ? 'gf-p-' + e.art : ''}">[${e.zeit}] ${e.text.replace(/🛑/g, '⚠️')}</div>`).join('');
    addToLog(`🤰 <strong>Geburt begleitet</strong> – Maßstab: ${erg.regel.name}. <details><summary>Geburtsprotokoll ansehen</summary>${zeilen}</details>`);
    if (erg.hinweise.length) addToLog(`💡 <span class="info">Hinweise zur Geburt: ${erg.hinweise.map(escHtml).join(' · ')}</span>`);
    updateUI(); refreshTab();
}
function gynSek(seit) { return seit ? (Date.now() - seit) / 1000 : 0; }
function gynGeboren() { return !!(p.gyn && p.gyn.geburt === 'geboren'); }

function gynStart(c) {
    const cfg = c.gyn || {};
    const jetzt = Date.now();
    p.gyn = {
        links: false, linksZeit: null,
        // Geburt: 'kopf_sichtbar' → 'kopf_geboren' → 'geboren'
        geburt: cfg.geburt ? 'kopf_sichtbar' : null,
        naechsteWehe: jetzt + 20000, kopfZeit: null, geborenZeit: null,
        vorbereitet: false, unvorbereitet: false, rtwVorGeburt: false,
        nbWarmZeit: null, nbKalt: false, abgesaugt: false, apgar: [],
        abgenabelt: false, abnabelnZuFrueh: false, abnabelnFalsch: null,
        plazentaGeboren: false,
        fenster: null, fensterSitzung: jetzt, fensterGeparkt: 0,
        // Krampfanfall (Eklampsie)
        krampf: !!cfg.krampfSek, krampfBis: cfg.krampfSek ? jetzt + cfg.krampfSek * 1000 : null,
        krampfEnde: null, zweiterKrampf: false
    };
    // Während des Anfalls ist keine Seitenlage möglich – die Atemweg-Warnung kommt erst danach
    if (p.gyn.krampf) p.warnedOnce.airway_gcs = true;
    if (window.GeburtFenster) GeburtFenster.zuruecksetzen();
}

// Maßnahmen, die gerade nicht durchführbar sind (Meldung statt Ausführung)
function gynBlockiert(t) {
    const g = p.gyn;
    if (!g) return null;
    if (g.krampf && ['ssl', 'linksseitenlage', 'guedel', 'wendel', 'esmarch'].includes(t)) {
        return `⚠️ <span class="warn">Während des Krampfanfalls nicht möglich: Die Patientin vor Verletzungen schützen, nicht festhalten, nichts in den Mund schieben. Sobald der Anfall endet: Seitenlage links und Atemwege freihalten.</span>`;
    }
    return null;
}

// Linksseitenlage (bzw. Kippung nach links) wirkt: untere Hohlvene entlastet
function gynLinks(an) {
    const g = p.gyn;
    if (!g) return;
    g.links = an;
    if (an && !g.linksZeit) g.linksZeit = Date.now();
}

// Texte und Wirkung der Maßnahmen mit onlyFor: 'gyn'
function gynAction(t, action) {
    const g = p.gyn || {};
    const cfg = gynCfg();
    const nochNicht = { text: 'Das Kind ist noch nicht geboren.', skipMark: true };
    switch (t) {
        case 'call_hebamme':
            g.hebamme = true;
            return { text: 'Leitstelle: Eine Hebamme (bzw. ein Geburtshelfer) wird verständigt und kommt dazu.' };
        case 'mutterpass':
            return { text: finding('mutterpass', 'Mutterpass eingesehen, Kindsbewegungen erfragt – keine Auffälligkeiten.') };
        case 'sterile_vorlage':
            return { text: 'Sterile Vorlage locker vor die Scheide gelegt, Beine geschlossen (Fritsch-Lagerung) – nichts eingeführt. So lässt sich der Blutverlust abschätzen.' };
        case 'tamponade':
            return { text: '⛔ Falsch: Bei vaginaler Blutung wird nicht austamponiert – nur eine sterile Vorlage locker vorlegen (Fritsch-Lagerung).', cls: 'critical' };
        case 'vaginal_unters':
            return { text: '⛔ Falsch: Keine vaginale Untersuchung durch den Rettungsdienst – sie kann eine schwere Blutung auslösen. Nur von außen ansehen.', cls: 'critical' };
        case 'linksseitenlage': {
            const vorher = p.position;
            p.position = 'links';
            gynLinks(true);
            if (p.gcs <= 12) {
                p.airwayManaged = true; markDone('ssl');
                return { text: 'Stabile Seitenlage auf der linken Seite – Atemwege frei, und die Gebärmutter drückt nicht mehr auf die untere Hohlvene.' };
            }
            return { text: vorher === 'links' ? 'Liegt bereits auf der linken Seite.' : 'Auf die linke Seite gelagert (bzw. Rückenlage mit Kippung nach links, Polster unter die rechte Hüfte) – die untere Hohlvene wird entlastet.' };
        }
        case 'uterus_links':
            gynLinks(true);
            return { text: 'Gebärmutter von Hand nach links geschoben – das entlastet die Hohlvene, ist aber nur eine Überbrückung, bis die Patientin auf der linken Seite liegt.' };
        case 'reizabschirmung':
            g.reizarm = true;
            p.stressFactor = Math.max(1.0, p.stressFactor - 0.2);
            return { text: cfg.krampfSek
                ? 'Licht gedämpft, Fernseher aus, Angehörige ruhig eingebunden, ohne Hektik gearbeitet – Licht, Lärm und Unruhe können neue Anfälle auslösen.'
                : 'Ruhige, abgeschirmte Umgebung geschaffen.' };

        // ---------------- Geburt ----------------
        case 'kopf_sichtbar':
            if (!cfg.geburt) return { text: finding('kopf_sichtbar', 'Kein kindlicher Kopf sichtbar – es läuft keine Geburt.') };
            if (g.geburt === 'kopf_sichtbar') return { text: 'In der Wehe ist der kindliche Kopf in der Scheidenöffnung sichtbar: Die Geburt steht unmittelbar bevor. Kein Transport mehr – Geburt vor Ort vorbereiten.', cls: 'warn' };
            if (g.geburt === 'kopf_geboren') return { text: 'Der Kopf ist bereits geboren.' };
            return { text: 'Das Kind ist bereits geboren.' };
        case 'geburt_vorbereiten':
            if (!cfg.geburt) return { text: 'Material gerichtet – eine Geburt steht hier nicht an.' };
            if (gynGeboren()) return { text: 'Das Kind ist bereits geboren – das Material kommt zu spät.' };
            g.vorbereitet = true;
            return { text: 'Geburt vorbereitet: saubere Unterlagen unter das Becken, warme trockene Tücher, 2 sterile Nabelklemmen und eine sterile Schere griffbereit, Raum warm (Fenster zu, Heizung hoch).' };
        case 'mitpressen':
            if (!cfg.geburt) return { text: 'Es läuft keine Geburt.', skipMark: true };
            if (g.geburt === 'kopf_sichtbar') {
                gynKopfGeboren();
                return { text: 'Du leitest an: in der Wehe Kinn auf die Brust, Kniekehlen greifen und kräftig mitpressen, in der Wehenpause durchatmen. Mit dieser Wehe wird der Kopf geboren.' };
            }
            return { text: g.geburt === 'kopf_geboren' ? 'Der Kopf ist geboren – jetzt die Drehung des Kopfes abwarten.' : 'Das Kind ist bereits geboren.' };
        case 'kopf_fuehren':
            if (!cfg.geburt) return { text: 'Es läuft keine Geburt.', skipMark: true };
            if (g.geburt === 'kopf_sichtbar') return { text: 'Der Kopf ist noch nicht geboren – Wehe abwarten und beim Mitpressen anleiten.', skipMark: true };
            if (g.geburt === 'kopf_geboren') {
                gynKindGeboren(true);
                return { text: 'Du wartest die Drehung des Kopfes ab, senkst ihn leicht (vordere Schulter) und hebst ihn dann leicht an (hintere Schulter) – ohne Zug. Das Kind ist geboren, Uhrzeit notiert. Es schreit kräftig.', cls: 'ok' };
            }
            return { text: 'Das Kind ist bereits geboren.' };
        case 'kind_ziehen':
            return { text: '🛑 KUNSTFEHLER: Niemals am Kopf des Kindes ziehen – Verletzungsgefahr für die Halswirbelsäule des Neugeborenen! Die Drehung abwarten und den Kopf nur führen.', cls: 'critical' };
        case 'nb_waerme':
            if (!gynGeboren()) return { text: 'Das Kind ist noch nicht geboren – Tücher schon vorwärmen.', skipMark: true };
            if (!g.nbWarmZeit) {
                g.nbWarmZeit = Date.now();
                if (gynSek(g.geborenZeit) > GYN_WAERME_MAX_S) g.nbKalt = true;
            }
            return { text: 'Neugeborenes sofort mit warmen Tüchern abgetrocknet (regt auch die Atmung an), nasse Tücher entfernt, warm eingewickelt, Kopf bedeckt und der Mutter auf den Bauch gelegt.' };
        case 'nb_absaugen':
            if (!gynGeboren()) return nochNicht;
            g.abgesaugt = true;
            return { text: 'Nicht nötig: Ein Neugeborenes, das atmet und schreit, wird nicht routinemäßig abgesaugt – das kann über einen Vagusreiz die Herzfrequenz senken.', cls: 'warn' };
        case 'apgar': return gynApgar();
        case 'abnabeln': return gynAbnabeln();
        case 'blutung_pp':
            if (!cfg.geburt) return { text: 'Es läuft keine Geburt – hier nicht zutreffend.', skipMark: true };
            if (!gynGeboren()) return { text: 'Fruchtwasser klar, keine auffällige Blutung.', skipMark: true };
            return { text: 'Blutverlust bisher ca. 250 ml – im normalen Rahmen (bis etwa 500 ml). Gebärmutter von außen fest tastbar. Weiter beobachten: Ab etwa 500 ml (bzw. ab 300 ml mit Puls über 100 oder RR systolisch unter 100) Notarzt und Gebärmutter von außen anreiben.' };
        case 'plazenta':
            if (!cfg.geburt) return { text: 'Es läuft keine Geburt – hier nicht zutreffend.', skipMark: true };
            if (!gynGeboren()) return { text: 'Erst nach der Geburt des Kindes.', skipMark: true };
            if (g.plazentaGeboren) return { text: 'Plazenta in einem Beutel gesichert – sie kommt mit in die Klinik und wird dort auf Vollständigkeit geprüft.' };
            g.plazentaMitnehmen = true;
            return { text: 'Die Nachgeburt wird nicht abgewartet und nicht an der Nabelschnur gezogen. Kommt sie unterwegs, wird sie in einem Beutel mit in die Klinik genommen.' };
    }
    return {};
}

function gynKopfGeboren() {
    const g = p.gyn;
    if (!g || g.geburt !== 'kopf_sichtbar') return;
    g.geburt = 'kopf_geboren'; g.kopfZeit = Date.now();
    if (!g.vorbereitet) {
        g.unvorbereitet = true;
        addToLog(`⚠️ <span class="warn">Der Kopf ist geboren – aber Tücher, Nabelklemmen und Schere liegen noch nicht bereit!</span>`);
    }
}

function gynKindGeboren(gefuehrt) {
    const g = p.gyn;
    if (!g || g.geburt === 'geboren') return;
    if (g.geburt === 'kopf_sichtbar') gynKopfGeboren();
    g.geburt = 'geboren'; g.geborenZeit = Date.now();
    if (!g.vorbereitet) g.unvorbereitet = true;
    p.hr = Math.max(90, p.hr - 8);
    if (!gefuehrt) addToLog(`👶 <strong>Mit der nächsten Wehe dreht sich der Kopf zur Seite, die Schultern folgen – das Kind ist geboren.</strong> Es schreit kräftig.`);
    addToLog(`ℹ️ <span class="info">Jetzt: Neugeborenes abtrocknen und warm halten, nach 1 Minute APGAR und Abnabeln.</span>`);
}

function gynApgar() {
    const g = p.gyn;
    if (!gynGeboren()) return { text: 'Das Kind ist noch nicht geboren.', skipMark: true };
    const sek = gynSek(g.geborenZeit);
    if (sek < GYN_ABNABELN_MIN_S) return { text: 'Der erste APGAR-Wert wird 1 Minute nach der Geburt erhoben – noch kurz warten.', skipMark: true };
    const warm = !!g.nbWarmZeit;
    const minute = sek >= 600 ? 10 : sek >= 300 ? 5 : 1;
    const tonus = warm ? 2 : 1;
    const haut = warm && minute >= 5 ? 2 : 1;
    const summe = 2 + 2 + tonus + haut + 2;
    g.apgar.push({ minute, summe });
    let text = `APGAR nach ${minute} Minute${minute > 1 ? 'n' : ''}: Atmung 2 (kräftig, schreit) · Puls 2 (über 100/min) · Muskeltonus ${tonus} (${tonus === 2 ? 'aktive Bewegungen' : 'etwas schlaff'}) · Hautfarbe ${haut} (${haut === 2 ? 'rosig' : 'Körper rosig, Hände und Füße bläulich'}) · Reflexerregbarkeit 2 (schreit kräftig) = <strong>${summe} Punkte</strong> – unauffällig (7–10).`;
    if (minute < 10) text += ' Wiederholen nach 5 und 10 Minuten.';
    if (!warm) text += ' <span class="warn">Das Kind ist noch nass und kühlt aus – sofort abtrocknen und warm einwickeln!</span>';
    return { text };
}

function gynAbnabeln() {
    const g = p.gyn;
    if (!gynGeboren()) return { text: 'Das Kind ist noch nicht geboren.', skipMark: true };
    if (g.abgenabelt) return { text: 'Bereits abgenabelt.' };
    g.abgenabelt = true;
    const zuFrueh = gynSek(g.geborenZeit) < GYN_ABNABELN_MIN_S;
    if (zuFrueh) g.abnabelnZuFrueh = true;
    const ziel = p.pendingTarget;
    let text, cls = '';
    if (ziel === 'richtig') {
        text = 'Abgenabelt: erste Klemme ca. 15–20 cm vom Nabel, zweite ca. 5 cm weiter Richtung Mutter, dazwischen mit der sterilen Schere durchtrennt. Klemme am Kind auf Nachblutung kontrolliert.';
    } else {
        g.abnabelnFalsch = p.pendingTargetLabel || 'falsche Position';
        text = `Klemmen gesetzt (${escHtml(g.abnabelnFalsch)}) und durchtrennt – <span class="warn">so nicht: Die erste Klemme gehört ca. 15–20 cm vom Nabel, die zweite ca. 5 cm weiter, dazwischen wird durchtrennt.</span>`;
    }
    if (zuFrueh) { text += ' <span class="warn">Zu früh: Ein vitales Neugeborenes wird erst nach etwa 1 Minute abgenabelt (ein nicht atmendes sofort).</span>'; cls = ''; }
    return { text, cls };
}

// Hinweise zu allgemeinen Maßnahmen bei Schwangeren
function gynNachMassnahme(t, text, skipMark) {
    const g = p.gyn;
    const cfg = gynCfg();
    if (!g) return { text, skipMark };
    const ab20 = (cfg.ssw || 0) >= 20;
    if (t === 'ssl') {
        if (p.position === 'ssl') {
            gynLinks(true); markDone('linksseitenlage');
            text += ' Bei Schwangeren immer auf die <strong>linke</strong> Seite – das entlastet die untere Hohlvene.';
        } else text = 'Die Patientin ist wach und braucht keine stabile Seitenlage – bei Schwangeren genügt die Linksseitenlage (C).';
    }
    if (['flach', 'schocklage', 'okh', 'knierolle'].includes(t) && p.position !== 'links') {
        gynLinks(false);
        if (ab20 && (t === 'flach' || t === 'schocklage' || t === 'knierolle')) {
            text += ' <span class="warn">⚠️ Ab etwa der 20. SSW nie flach auf den Rücken: Die Gebärmutter drückt auf die untere Hohlvene – Linksseitenlage bzw. Kippung nach links!</span>';
        } else if (ab20 && t === 'okh') {
            text += ' <span class="info">Bei Schwangeren zusätzlich nach links kippen (Linksseitenlage).</span>';
        }
    }
    if (t === 'toggle_rtw' && cfg.geburt && !gynGeboren()) {
        g.rtwVorGeburt = true;
        text += ' <span class="warn">⚠️ Der Kopf ist sichtbar – die Geburt findet vor Ort statt (in der Wohnung meist besser als im engen RTW).</span>';
    }
    if (t === 'betreuung') text = 'Du sprichst ruhig mit der Patientin und erklärst jeden Schritt. Sie wirkt etwas ruhiger.';
    return { text, skipMark };
}

// 2-Sekunden-Takt (nach den allgemeinen Vitalwerten)
function gynTick() {
    const g = p.gyn;
    if (!g) return;
    const cfg = gynCfg();
    const c = p.activeCase;
    const jetzt = Date.now();

    // --- Krampfanfall (Eklampsie) ---
    if (g.krampf) {
        // während des Anfalls: kein Atemweg-Abzug der Engine (Seitenlage unmöglich), stattdessen
        // langsamer Sättigungsabfall
        const ohneSchutz = !(p.position === 'ssl' || p.airwayManaged || p.bvm);
        if (ohneSchutz && p.gcs <= 8) p.spo2 += 0.5;
        p.spo2 -= 0.15; p.gcs = 3; p.af = 8; p.hr = Math.max(p.hr, 128);
        if (jetzt >= g.krampfBis) {
            g.krampf = false; g.krampfEnde = jetzt;
            p.gcs = 7; p.af = 18; p.hr = 120;
            p.warnedOnce.airway_gcs = false;
            addToLog(`ℹ️ <strong>Der Krampfanfall hört auf.</strong> Die Patientin ist tief schläfrig, reagiert nur auf Schmerzreiz, Atmung schnarchend.`);
        }
    } else if (cfg.krampfSek) {
        if (p.gcs > 13) p.gcs = 13;           // bleibt nach dem Anfall schläfrig
        // ohne Reizabschirmung kann ein weiterer Anfall folgen
        if (!g.zweiterKrampf && !g.reizarm && !p.naOnScene && g.krampfEnde && gynSek(g.krampfEnde) > 150) {
            g.zweiterKrampf = true; g.krampf = true; g.krampfBis = jetzt + 30000;
            p.warnedOnce.airway_gcs = true;
            addToLog(`🚨 <span class="critical">Erneuter Krampfanfall! Licht, Lärm und Hektik können bei Eklampsie weitere Anfälle auslösen – Reizabschirmung!</span>`);
        }
    }

    // --- Lagerung: Rückenlage drückt die Hohlvene ab, Linksseitenlage entlastet ---
    const r = cfg.rueckenlage;
    if (r && !p.isArrest) {
        const schritt = r.schritt || 0.5;
        if (g.links) {
            if (p.rr_sys < r.rr) p.rr_sys = Math.min(r.rr, p.rr_sys + schritt * 1.4);
            if (p.rr_dia < r.dia) p.rr_dia = Math.min(r.dia, p.rr_dia + schritt);
            if (p.hr > r.hr) p.hr = Math.max(r.hr, p.hr - schritt * 1.2);
        } else if (['none', 'flach', 'schocklage', 'knierolle'].includes(p.position)) {
            const abfall = r.abfall || 0.05;
            p.rr_sys -= abfall; p.rr_dia -= abfall * 0.6; p.hr += abfall;
        }
    }

    // --- Geburt im Geburtsfenster: es öffnet sich nach 2,5 min (bzw. 1 min nach dem Verlassen) von selbst ---
    if (cfg.geburt && gynFensterAktiv()) {
        if (!g.fenster && !GeburtFenster.istOffen()) {
            const faellig = g.fensterGeparkt ? jetzt - g.fensterGeparkt > 60000 : gynSek(p.evaluation.startTime) * 1000 >= GYN_KOPF_AUTO_MS;
            if (faellig) {
                addToLog('🚨 <span class="critical">Die Patientin schreit: „Es kommt!“ – der Kopf schneidet durch.</span>');
                gynFensterStarten(true);
            } else if (jetzt >= g.naechsteWehe) {
                g.naechsteWehe = jetzt + GYN_WEHE_ABSTAND_MS;
                addToLog('💢 <strong>Wehe:</strong> Die Patientin stöhnt und presst mit, in der Wehe wird der kindliche Kopf sichtbar.');
            }
        }
    } else if (cfg.geburt && g.geburt !== 'geboren') {
        if (jetzt >= g.naechsteWehe) {
            g.naechsteWehe = jetzt + GYN_WEHE_ABSTAND_MS;
            addToLog(g.geburt === 'kopf_sichtbar'
                ? '💢 <strong>Wehe:</strong> Die Patientin stöhnt und presst mit, in der Wehe wird der kindliche Kopf sichtbar.'
                : '💢 <strong>Wehe:</strong> Der Kopf dreht sich zur Seite.');
        }
        const sek = gynSek(c && p.evaluation.startTime);
        if (g.geburt === 'kopf_sichtbar' && sek * 1000 >= GYN_KOPF_AUTO_MS) {
            addToLog('👶 <strong>Mit der nächsten Wehe wird der Kopf geboren.</strong>');
            gynKopfGeboren();
        } else if (g.geburt === 'kopf_geboren' && jetzt - g.kopfZeit >= GYN_KIND_AUTO_MS) {
            gynKindGeboren(false);
        }
    }
    if (gynGeboren()) {
        if (!g.nbWarmZeit && gynSek(g.geborenZeit) > GYN_WAERME_MAX_S && !g.nbKalt) {
            g.nbKalt = true;
            addToLog(`⚠️ <span class="warn">Das Neugeborene ist noch nass und kühlt aus – abtrocknen, warm einwickeln, Kopf bedecken!</span>`);
        }
        if (!g.plazentaGeboren && gynSek(g.geborenZeit) * 1000 >= GYN_PLAZENTA_MS) {
            g.plazentaGeboren = true;
            addToLog(`ℹ️ <strong>Die Plazenta wird spontan geboren.</strong> Blutung danach mäßig, Gebärmutter fest.`);
        }
    }
}

// Zusätzliche Punkte für die Auswertung (nur im Thema 'gyn')
function gynScoreEvents(push) {
    const g = p.gyn;
    if (!g) return;
    const cfg = gynCfg();
    if (cfg.geburt && g.fenster) {
        g.fenster.fehler.forEach(f => push(f.text, f.w, f.l));
        if (g.rtwVorGeburt) push('Mit sichtbarem Kopf in den RTW verlegt – die Geburt findet vor Ort statt.', 20, 'SZENE');
    } else if (cfg.geburt) {
        if (g.unvorbereitet && done('geburt_vorbereiten')) push('Geburt erst vorbereitet, als das Kind schon kam (warme Tücher, 2 sterile Nabelklemmen, sterile Schere).', 15, 'E');
        if (g.rtwVorGeburt) push('Mit sichtbarem Kopf in den RTW verlegt – die Geburt findet vor Ort statt.', 20, 'SZENE');
        if (g.abnabelnZuFrueh) push('Zu früh abgenabelt – bei vitalen Neugeborenen etwa 1 Minute warten.', 10, 'C');
        if (g.abnabelnFalsch) push('Nabelklemmen falsch gesetzt – richtig: ca. 15–20 cm vom Nabel, zweite Klemme ca. 5 cm weiter, dazwischen durchtrennen.', 15, 'C');
        if (g.nbKalt && g.nbWarmZeit) push('Neugeborenes zu spät abgetrocknet und gewärmt (Auskühlung).', 15, 'E');
        if (g.abgesaugt) push('Vitales Neugeborenes routinemäßig abgesaugt – nicht nötig (Vagusreiz, Herzfrequenz kann sinken).', 10, 'A');
    }
    if (cfg.krampfSek && g.zweiterKrampf) push('Erneuter Krampfanfall – Reizabschirmung fehlte bzw. kam zu spät.', 10, 'D');
    if (cfg.sofortLinks && g.linksZeit) {
        if ((g.linksZeit - p.evaluation.startTime) > 120000) push('Linksseitenlage zu spät (> 2 min) – bei Vena-cava-Kompression sofort umlagern.', 15, 'C');
        if (!(p.lastRRTime > g.linksZeit)) push('Blutdruck nach dem Umlagern nicht erneut kontrolliert.', 15, 'C');
    }
}
