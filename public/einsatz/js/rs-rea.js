// ==========================================================================================
// Reanimation: Anschluss von rea/js/rea-daten.js, rea-kern.js und rea-fenster.js an den RS-Simulator (rs-engine.js, rs-ui.js)
// ==========================================================================================
// Gleiches Muster wie js/rea-anschluss.js im NotSan-Simulator. Fehlt eine Datei oder steht window.REA_TEST = { aus: true },
// läuft alles wie bisher über #arrest-hud. p.rea gibt es nur, wenn das Fenster lief.
window.ReaAnschluss = (() => {
    'use strict';
    const HIN = { hypokaliaemie: 'kalium', hypothermie: 'temperatur' };
    const imKern = u => u === 'thrombose' ? (/embolie/i.test(p.activeCase.diagnosis) ? 'embolie' : 'infarkt') : HIN[u] || u;
    // Mögliche Ursachen wie beim gleichen Krankheitsbild im NotSan-Simulator (dort revCause). In den RS-Fällen steht nur zehnmal eine.
    const URSACHEN = {
        rs_acs_hwi_01: ['infarkt'], rs_copd_01: ['hypoxie'], rs_oedem_01: ['hypoxie'], rs_ana_01: ['hypoxie', 'hypovolaemie'], rs_hyper_01: ['kalium', 'hypovolaemie'], rs_exsikkose_01: ['hypovolaemie'],
        rs_c2_01: ['intoxikation', 'hypoxie'], rs_hypo_int_01: ['kalium'], rs_hypo_neuro: ['kalium'], rs_pneumonie_01: ['hypoxie'], rs_gastro_01: ['hypovolaemie'], rs_aorta_01: ['herzbeutel', 'hypovolaemie'],
        rs_hitze_01: ['temperatur'], rs_ileus_01: ['hypovolaemie'], rs_icb_01: ['hypoxie'], rs_opiat_01: ['hypoxie', 'intoxikation'], rs_co_01: ['intoxikation', 'hypoxie'], rs_sepsis_01: ['hypovolaemie']
    };
    const BODEN = { strasse: 'stein', verkehrsunfall: 'stein', baustelle: 'stein', skaterpark: 'stein', garten: 'gras', wald: 'gras', sport: 'gras', reitstall: 'gras', bad: 'fliese', kueche: 'fliese', wartezimmer: 'fliese', supermarkt: 'fliese', pflegeheim: 'fliese' };
    const BUCHSTABE = { atemweg: 'A' }, GEWICHT = { schlecht: 20, mittel: 10 }; // Punktabzug je Zeile (Daniel, 22.12.2026)
    const ABBRUCH = 40; // vorzeitig beendet: Abzug in jeder Teilnote A bis E, so viel wie ein nicht gerufener Notarzt (freigegeben am 23.12.2026)
    const FIGUR = { jugendliche: 'frau', jugendlicher: 'mann' };
    let laeuft = false, fenster = null;
    const el = id => document.getElementById(id), zeige = (id, an) => el(id)?.classList.toggle('hidden', !an), test = () => window.REA_TEST || {};
    // Handgriffe dauern im Fenster so lange wie in echt. Darum braucht der Notarzt hier mindestens 4 Minuten, nicht 2:30 wie im übrigen Einsatz.
    const nefDauer = () => Math.max(240, (window.RS_NA_DELAY_MS || p.activeCase.naDelayMs || NA_DELAY_MS) / 1000);

    function schliessen() { if (fenster) fenster.schliessen(); fenster = null; if (laeuft) vollbild(false); laeuft = false; el('rea-overlay')?.remove(); }
    // Sagt der Webseite Bescheid, damit sie am Handy so lange ihre Kopfleiste ausblendet. Ohne den Baustein dort passiert nichts.
    function vollbild(an) { try { if (window.parent !== window) window.parent.postMessage({ type: 'SIMULATOR_VOLLBILD', an }, '*'); } catch (e) { /* egal */ } }
    function aktiv() { return !!window.ReaFenster && !!window.ReaKern && !test().aus && !andereRegeln(p.activeCase); }
    // Diese Patienten werden anders reanimiert. Bis das Fenster das kann, bleibt für sie das bisherige Feld: Kinder, Schwangere (alle vier Fälle
    // spät in der Schwangerschaft), Verletzte (erst die Blutung stoppen) und Unterkühlte. Der Stromunfall ist ein gewöhnlicher Stillstand.
    function andereRegeln(c) { return isPaed() || isGyn() || (p.activeCategory === 'trauma' && c.id !== 'rs_strom_01') || flag('trauma') || p.temp < 35; }
    function mitHilfe() { try { return (JSON.parse(localStorage.getItem('mq_rea_uebung')) || {}).hilfe !== false; } catch (e) { return true; } }
    function starten() {
        if (!aktiv()) return false;
        if (!p.isArrest || laeuft) return true;
        closeAFModal(); closeAnsageModal(); currentLungSound?.pause();
        document.querySelectorAll('[id$="-modal"]').forEach(m => m.classList.add('hidden')); // nur ausblenden: schließen schreibt gut
        zeige('progress-container', false);
        massnahmenLauf++; p.helperBusyWith = null;
        einsatzRuhen();
        laeuft = true; vollbild(true);
        const huelle = document.createElement('div');
        huelle.id = 'rea-overlay'; huelle.style.cssText = 'position:fixed;inset:0;height:100dvh;z-index:10050'; huelle.dataset.thema = 'dunkel'; // der RS-Simulator kennt nur dunkel
        document.body.appendChild(huelle);
        let erster = null;                                  // „Noch einmal“ im Fenster ist Übung: Es zählt der erste Durchgang
        fenster = ReaFenster.oeffnen(Object.assign(lage(), {
            ziel: huelle, bilder: asset(''), einsatz: true, hilfe: mitHilfe(), stumm: isMuted, vorfuehrung: !!test().vorfuehrung,
            onEnde: (a, r) => { erster = erster || r; }, onTon: stumm => { if (stumm !== isMuted) toggleMute(); },
            onZurueck: () => { const r = erster || fenster.kern; if (laeuft) { schliessen(); eintragen(r); } }
        }));
        return true;
    }
    // Was der Einsatz schon weiß, in den Worten des Falls. Nie die Diagnose mitgeben.
    const punkt = t => /[.!?“']$/.test(t) ? t : t + '.', ohneKlammern = t => String(t || '').replace(/\s*\([^)]*\)/g, '').replace(/([.!?])\.(?=\s|$)/g, '$1');
    const gross = t => t && t[0].toUpperCase() + t.slice(1);
    // Antwort auf eine Frage: zu Hause die Angehörigen, bei der Arbeit die Kollegen, sonst eine Begleitung. Auf der Straße kennt ihn niemand (wie askSampler).
    function auskunft(c, b) {
        const roh = String(c.sampler && c.sampler[b] || '').trim();
        if (!/[a-zäöü]{3}/i.test(roh) || /^unbekannt$/i.test(roh)) return undefined;
        const satz = punkt(b === 'P' && /^gesund$/i.test(roh) ? 'Keine, bisher gesund' : roh);
        if (p.samplerCaptured && p.samplerCaptured[b]) return satz;
        const wer = c.sceneCategory === 'pflegeheim' ? 'Pflegekraft' : { home: 'Angehörige', work: 'Kollegen', public: 'Begleitung' }[c.env];
        return wer && `${wer}: „${satz}“`;
    }
    function befunde(c) {
        const f = c.findings || {}, x = String(f['X-Check'] || '').replace(/^.*->\s*Hier:\s*/, '');
        // Klammern sind Merkhilfen zum Krankheitsbild. Angaben zur Atmung fallen weg: Der Patient atmet nicht mehr.
        const lunge = ohneKlammern(f.Lunge).split(/(?<=[.!?])\s+|,\s*(?=aber\b)/).filter(t => t && !/atmung|atemexkursion|hyperventil|tachypnoe|\bAF\b|SpO/i.test(t)).join(' ');
        return {
            lunge: punkt(lunge || 'Vesikuläratmen beidseits, keine Nebengeräusche'), // Standardsatz des Simulators
            hals: gross(punkt(String(f.hautstatus || '').split(/[.,]\s*/).find(t => /halsvene/i.test(t)) || '').replace(/^\.$/, '')) || undefined,
            haut: [ohneKlammern(f.hautstatus), /stecknadel/i.test(f.Neuro || '') ? 'Beide Pupillen sind stecknadelkopfgroß.' : ''].filter(Boolean).join(' ') || undefined,
            blutung: /^keine\.?$/i.test(x) || !x ? 'Keine Blutung zu finden.' : x,
            werte: `Blutzucker ${Math.round(p.bz)} mg/dl, Temperatur ${String(Math.round(p.temp * 10) / 10).replace('.', ',')} °C.`
        };
    }
    function imMund(c) {
        const m = String((c.findings || {}).Mund || '');
        return p.mouthCleared || c.mouthState !== 'fluid' ? null : /speichel/i.test(m) ? 'Im Mund steht viel Speichel.' : /blut/i.test(m) ? 'Im Mund ist Blut.' : 'Im Mund ist Erbrochenes.';
    }
    // Bild der geschlossenen Augen. Im Einsatz lädt es erst, wenn der Patient blinzelt (GCS 15) oder bewusstlos ist (GCS bis 8).
    // Ohne das Nachladen lägen alle dazwischen mit offenen Augen da.
    function augenZu() { const n = el('patient-augen-zu'); ensureLayerSrc(n); return n?.getAttribute('src'); }
    function lage() {
        const c = p.activeCase, w = c.sex === 'w', alter = c.ageUnit === 'M' ? 0 : Number(c.age) || 0, zuletzt = (p.reaListe || []).slice(-1)[0], gefunden = flag('startInArrest') && !zuletzt, gefragt = p.samplerCaptured || {};
        const ursachen = URSACHEN[c.id] || (c.revCause ? [imKern(c.revCause)] : []), fragen = { davor: auskunft(c, 'E'), krank: auskunft(c, 'P'), mittel: auskunft(c, 'M') };
        const bekannt = { davor: gefragt.E, krank: gefragt.P, mittel: gefragt.M, lunge: done('Lunge'), hals: done('hautstatus'), haut: done('hautstatus') && (done('Neuro') || !/stecknadel/i.test((c.findings || {}).Neuro || '')),
            blutung: done('X-Check') || done('blutungsraeume'), werte: p.discovered.bz && p.discovered.temp };
        return {
            rolle: 'rs',
            fall: { titel: 'Kreislaufstillstand', wer: `${alter < 18 ? (w ? 'Jugendliche' : 'Jugendlicher') : w ? 'Frau' : 'Mann'}${alter ? `, ${alter} Jahre` : ''}`,
                lage: gefunden ? `${w ? 'Sie' : 'Er'} liegt reglos da, als ihr ankommt.` : `Während ihr ${w ? 'sie' : 'ihn'} versorgt, reagiert ${w ? 'sie' : 'er'} plötzlich nicht mehr.`,
                boden: p.inRTW ? 'fliese' : BODEN[c.sceneCategory], figur: FIGUR[p.figurName] || p.figurName, w, mund: imMund(c), beginn: gefunden ? 'finden' : 'beobachtet', rhythmus: p.rhythm, ursachen,
                // Im Einsatz ist das Team selbst der RTW und fordert nur den Notarzt nach (auf der Übungsseite kommt es mit dem KTW)
                selbstRtw: true,
                // Naloxon nur bei Opiaten, Glukose bei Unterzucker, Kühlen bei Überhitzung, sonst früh melden. Was der RS nicht darf, macht das Notarzt-Team.
                anders: { intoxikation: c.id === 'rs_opiat_01' ? 'naloxon' : 'melden', kalium: p.bz < 60 ? 'glukose' : null, temperatur: p.temp >= 39 ? 'kuehlen' : null },
                lageBeleg: !gefunden, verlauf: {}, nefDauer: nefDauer(), ekg: { rhythmus: 'sinus', hf: 84 }, fragen, sehen: befunde(c), sehenSonst: 'Dazu gibt es hier keinen Befund.' },
            figurBilder: { koerper: el('patient-body')?.getAttribute('src'), augenZu: augenZu() },
            vorhanden: { pads: p.pads, bvm: p.bvm, sga: !!zuletzt && zuletzt.sga, kapno: !!zuletzt && zuletzt.kapno, zugang: zuletzt && zuletzt.zugang, vorbereitet: done('iv_vorbereiten'), befunde: Object.keys(bekannt).filter(k => bekannt[k]),
                nefGerufen: p.naCalled, nefAnkunft: p.naCalled ? Math.max(0, (p.naArrivalAt - p.ruhtSeit) / 1000) : undefined,
                // Ist der Notarzt schon da, gibt es keine zweite Übergabe. Was behandelt ist, bleibt behandelt.
                nefDa: p.naOnScene, ursache: zuletzt && zuletzt.geheilt.find(u => ursachen.includes(u)) }
        };
    }
    function eintragen(r) {
        const z = r.zustand, rosc = z.phase === 'rosc', dauerMs = Math.round(z.t * 1000), uhr = ReaKern.uhr;
        // Was vor der Reanimation am Gesicht saß und jetzt abgenommen wird (für den Satz in der Akte)
        const ab = z.beatmung && p.o2Active ? p.pendingO2Device || 'Sauerstoffmaske' : '';
        if (!z.ende && !rosc) r.beenden('uebergabe');
        const a = r.auswertung(), erg = { ende: rosc ? 'rosc' : 'uebergabe', dauerMs, schocks: z.schocks, auswertung: a, zugang: z.zugang, sga: z.beatmung === 'sga', kapno: z.kapno != null, geheilt: z.behandelt.filter(b => b.ok).map(b => b.id), protokoll: z.ereignisse.map(x => `[${uhr(x.t)}] ${x.text}`),
            kennzahlen: { druckAnteil: Math.round(r.druckAnteil() * 100), laengstePause: a.laengste, kontrollen: z.kontrollen, hilfe: !!r.hilfe },
            kurztext: `${rosc ? 'Kreislauf zurück' : 'Ende ohne Kreislauf'} nach ${uhr(z.t)} Minuten, ${z.schocks} ${z.schocks === 1 ? 'Schock' : 'Schocks'}${z.nef.da != null || p.naOnScene ? ', Notarzt vor Ort' : ''}.`,
            // „noch offen“ (dazu kam es nicht mehr) kostet nichts, das vorzeitige Ende selbst viel. Sonst brächte früh Aufhören mehr Punkte als Weitermachen.
            fehler: a.zeilen.filter(x => GEWICHT[x.stufe]).map(x => ({ text: `Reanimation, ${x.titel}: ${x.text}`, w: GEWICHT[x.stufe], l: BUCHSTABE[x.id] || 'C', schwer: x.stufe === 'schlecht' }))
                .concat(a.regulaer ? [] : { text: 'Reanimation vorzeitig beendet. Im Einsatz wird weitergedrückt, bis der Kreislauf zurück ist oder die Notärztin entscheidet.', w: ABBRUCH, l: 'uebergreifend', schwer: true }) };
        // 1. Zeit: erst die echte Fensterdauer (einsatzWeiter), dann die gespielte Zeit
        einsatzWeiter();
        p.evaluation.startTime -= dauerMs;
        p.evaluation.reaDauerMs = (p.evaluation.reaDauerMs || 0) + dauerMs;
        if (p.naCalled) { p.naCallTime -= dauerMs; p.naArrivalAt -= dauerMs; }
        else if (z.nef.gerufen != null) { p.naCalled = true; p.naCallTime = Date.now() - Math.round((z.t - z.nef.gerufen) * 1000); p.naArrivalAt = p.naCallTime + nefDauer() * 1000; markDone('call_nef'); }
        if (z.nef.da != null && !p.naOnScene) naArrive(true);
        updateNaBadge();
        // 2. Zustand
        p.rea = erg; (p.reaListe = p.reaListe || []).push(erg);
        if (z.pads != null) { p.pads = true; p.isDressedUpper = false; hideLayer('layer-pullover'); showLayer('layer-pads'); markDone('entkleiden_oben'); }
        if (z.kontrollen) markDone('aed_analyse');
        if (z.schocks) markDone('aed_schock');
        if (z.mundT != null) markDone('mundraum');
        if (z.mundFrei != null) { if (z.mundT != null && imMund(p.activeCase)) markDone('absaugen'); p.mouthCleared = true; }
        if (z.vorbereitet != null || z.zugang) markDone('iv_vorbereiten');
        if (z.beatmung) { p.ventilated = true; p.mouthCleared = true; markDone('o2_applied'); markDone('bvm'); }
        // Der Beutel löst Sauerstoffbrille und Maske ab, wie bei der Maßnahme „Beatmungsbeutel“ im Einsatz (startBVM)
        if (z.beatmung) { ['layer-o2-brille', 'layer-o2-maske', 'layer-o2-reservoir'].forEach(hideLayer); p.o2Active = false; }
        // Was im Fenster untersucht wurde, gilt auch im Einsatz
        const B = z.befunde;
        [[B.blutung, 'X-Check', 'blutungsraeume'], [B.lunge, 'Lunge'], [B.haut, 'hautstatus', 'Neuro'], [B.werte, 'BZ', 'temperatur']].forEach(([da, ...tokens]) => { if (da) tokens.forEach(t => markDone(t)); });
        if (B.werte) { p.discovered.bz = true; p.discovered.temp = true; }
        p.shocksDelivered = z.schocks;
        addToLog(`<strong>Reanimation</strong>: ${erg.kurztext}${ab ? ` ${ab} abgenommen, beatmet wird mit Sauerstoff.` : ''} <details><summary>Reanimationsprotokoll ansehen</summary>${protokollHtml(erg)}</details>`);
        // 3. Weiter
        if (rosc) { triggerROSC(); p.hr = 84; if (z.beatmung) { p.bvm = true; p.oxygenBoost = 1.5; showLayer('patient-bvm'); } }
        else acknowledgeCaseEnd(z.nef.da != null || p.naOnScene ? '' : 'Das Team reanimiert weiter, bis der Notarzt da ist. Dein Einsatz endet hier mit der Übergabe.');
        updateUI(); refreshTab();
    }
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const protokollHtml = erg => erg.protokoll.map(z => `<div>${esc(z.replace(/\u{1F6D1}|\u274C/gu, '').replace(/KUNSTFEHLER|FATALER/g, 'Fehler').replace('LEITSTELLE:', 'Leitstelle:'))}</div>`).join('');
    function bewerten(push) { p.reaListe.forEach(e => e.fehler.forEach(f => push(f.text, f.w, f.l, f.schwer))); }
    function kurz() { const r = p.rea; return { ende: r.ende, anzahl: p.reaListe.length, dauerSek: Math.round(r.dauerMs / 1000), schocks: r.schocks, kennzahlen: r.kennzahlen }; }
    function auswertungHtml(druck) {
        const STUFE = { gut: ['gut', '#1e8449'], mittel: ['geht besser', '#9a5b00'], schlecht: ['üben', '#b3261e'], offen: ['noch offen', '#4d6f70'] }, linie = druck ? '#ddd' : 'rgba(255,255,255,0.14)';
        return p.reaListe.map((e, i) => `<div class="eval-block" style="padding:15px; border-left:4px solid #179299; border-radius:8px; text-align:left; background:rgba(23,146,153,0.10);${druck ? ' color:#222;' : ''}">
            <h4 style="margin:0 0 6px;">Reanimation${p.reaListe.length > 1 ? ' ' + (i + 1) : ''}</h4><p style="margin:0 0 8px;">${esc(e.kurztext)} ${esc(e.auswertung.warum)}</p>
            ${e.auswertung.zeilen.map(z => `<p style="margin:6px 0 0; padding-top:6px; border-top:1px solid ${linie};"><span style="background:${STUFE[z.stufe][1]}; color:#fff; font-weight:bold; font-size:0.8rem; padding:2px 7px; border-radius:4px;">${STUFE[z.stufe][0]}</span> <strong>${esc(z.titel)}</strong>: ${esc(z.text)}${z.quelle ? ` <span style="font-size:0.85rem;">Regel: ${esc(z.quelle)}</span>` : ''}</p>`).join('')}
            <details${druck ? ' open' : ''} style="margin-top:10px;"><summary>Protokoll der Reanimation</summary>${protokollHtml(e)}</details></div>`).join('');
    }
    vollbild(false); // falls der Simulator davor mitten in einer Reanimation neu geladen wurde
    return { aktiv, starten, schliessen, zuruecksetzen: schliessen, bewerten, kurz, auswertungHtml, _lage: lage, _fenster: () => fenster };
})();
