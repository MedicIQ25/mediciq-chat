/* Durchlauf des Geburtsfensters (js/geburt-fenster.js) für die Browsertests beider Simulatoren.
 * Spielt eine Geburt über die echten Knöpfe durch. Das Fenster muss schon offen sein.
 * Vorher window.GEBURT_TEST = { tempo, variante } setzen, damit der Ablauf vorhersehbar ist.
 *
 * Uhr: Das Fenster rechnet mit echter Zeit (Zeitraffer tempo, nach der Geburt läuft die Kinder-Uhr dreifach).
 * Damit das Ergebnis nicht davon abhängt, wie schnell der Rechner klickt, steht die Fenster-Uhr (z.tempo = 0)
 * während des ganzen Durchlaufs. Sie läuft nur, während der Test auf etwas wartet (bis(): nächste Wehe,
 * Vorbereitung fertig, Kopf geboren, Kinder-Uhr bei x s …), und hält im selben Augenblick wieder an, in dem
 * das erreicht ist – das Nachsehen und Anhalten geschieht im Browser in einem Schritt. Geklickt wird also immer
 * bei stehender Uhr: in der Wehe, vor der Krone, bei 0 s nach der Geburt usw. Zwei Haltepunkte (Setter auf dem
 * Zustand) halten die Uhr außerdem genau dann an, wenn der Kopf 50 % erreicht bzw. das Kind geboren ist.
 * Langsame Klicks (das Fenster zeichnet im kopflosen Chromium nur wenige Bilder pro Sekunde) kosten so nur Zeit.
 * js/geburt-fenster.js bleibt unverändert.
 *
 * plan: { rs, kopf: 'damm'|'fuehr'|'keine', schulter: 'senken'|'abwarten', lage, cm, kl,
 *         nabel: true/false, loesen: true/false, frueh: true/false (zu früh abnabeln),
 *         absaugen, zug (an der Nabelschnur ziehen), ziehen (am Kind ziehen), transport, spaetWarm }
 * Die Datei ist in beiden Repos gleich (medicIQ-notsan-engine/scripts, mediciq-chat/scripts).
 */
async function geburtDurchspielen(page, plan) {
    const Z = () => page.evaluate(() => {
        const z = GeburtFenster._zustand();
        return { phase: z.phase, wehe: z.zyklus < 6, fort: z.fortschritt, press: z.pressDieseWehe, kopf: z.kopfGeboren, gedreht: z.gedreht,
            vorne: z.vorne, kind: z.kindGeboren, weheNr: z.weheNr, nb: GeburtFenster._nbSek(), gefunden: z.nabelGefunden, form: z.form, frage: !!z.frage,
            schritte: Array.from(z.schritte), prep: z.prep, fertig: z.fertig, atonie: z.m.atonieAb };
    });
    // großzügige Zeitgrenze: Die Uhr steht beim Klicken, ein langsamer Klick ändert am Ergebnis nichts
    const klick = async id => { await page.click(`#gf-aktionen [data-a="${id}"]`, { timeout: 30000 }); };
    const warte = (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 20 });

    // ---------- Uhr des Fensters
    const TEMPO = await page.evaluate(() => (window.GEBURT_TEST && window.GEBURT_TEST.tempo) || GeburtFenster._zustand().tempo || 1);
    const HAND_AB = 50;   // Hand an Damm bzw. Kopf: unter der Krone (60), über 45 (darunter „schneidet noch nicht durch“)
    await page.evaluate(() => {
        GeburtFenster._zustand().tempo = 0;
        // Bedingungen, bis zu denen bis() die Uhr laufen lässt (z = Zustand des Fensters, a = Wert aus dem Test)
        window.__gfBis = {
            wehe: z => z.zyklus < 5.5,                                          // in einer Wehe, nicht ganz am Ende
            vorbereitet: (z, id) => z.prep[id] || z.phase !== 2,
            kopfDurchtritt: (z, hand) => z.kopfGeboren ? 'kopf'
                : hand !== null && z.fortschritt >= hand ? 'hand'
                : z.fortschritt < 60 && z.zyklus < 5.5 && !z.pressDieseWehe ? 'pressen' : false,
            kopf: z => z.kopfGeboren,
            gedreht: z => z.gedreht,
            vorne: z => z.vorne,
            naechsteWehe: (z, nr) => z.weheNr > nr && z.zyklus < 5.5,
            kinderUhr: (z, sek) => GeburtFenster._nbSek() >= sek
        };
    });
    // Uhr laufen lassen, bis die Bedingung erfüllt ist; dann steht sie wieder (Rückgabe: Wert der Bedingung)
    const bis = async (name, arg = null) => (await warte(([n, a, t]) => {
        const z = GeburtFenster._zustand(), r = window.__gfBis[n](z, a);
        z.tempo = r ? 0 : t;
        return r;
    }, [name, arg, TEMPO])).jsonValue();
    // Haltepunkt: hält die Uhr an, sobald das Fenster das Feld auf mindestens „ab“ setzt – im selben Augenblick
    // (Setter), nicht erst beim nächsten Nachsehen des Tests. Gilt einmal, danach ist das Feld wieder normal.
    const haltepunkt = (feld, ab) => page.evaluate(([f, a]) => {
        const z = GeburtFenster._zustand();
        const anhalten = v => { z.tempo = 0; Object.defineProperty(z, f, { value: v, writable: true, enumerable: true, configurable: true }); };
        if (z[f] >= a) return anhalten(z[f]);
        let wert = z[f];
        Object.defineProperty(z, f, { enumerable: true, configurable: true, get: () => wert, set: v => { if (v >= a) anhalten(v); else wert = v; } });
    }, [feld, ab]);
    // in einer Wehe klicken (die Uhr steht dabei in der Wehe), bis sich der Zustand ändert
    const inDerWehe = async (id, fertig) => {
        for (let i = 0; i < 12; i++) {
            await bis('wehe');
            await klick(id);
            if (await page.evaluate(fertig)) return true;
        }
        throw new Error(`Knopf ${id} wirkte nicht`);
    };

    // ---------- 1 Lage
    if ((await Z()).phase === 1) {
        await inDerWehe('ansehen', () => GeburtFenster._zustand().schritte.has('kopf_angesehen'));
        await klick('mutterpass');
        await klick('wehen');
        await klick(plan.transport ? 'transport' : 'vorOrt');
    }
    // ---------- 2 Vorbereiten
    if ((await Z()).phase === 2) {
        const liste = ['raum', 'ruhe', 'unterlage', 'tuecher', 'besteck', 'nbmat'].concat(plan.rs ? [] : ['iv']);
        for (const id of liste) {
            if ((await Z()).phase !== 2) break;
            if ((await Z()).prep[id]) continue;
            await klick(id);
            await bis('vorbereitet', id);
        }
        if ((await Z()).phase === 2) { await klick('lage_' + (plan.lage || 'steinschnitt')); await klick('bereit'); }
    }
    // ---------- 3 Geburt des Kopfes
    // In jeder Wehe zum Pressen anleiten. Bei 50 % steht die Uhr (Haltepunkt): Hand an Damm bzw. Kopf legen
    // (gedrückt halten), dann bis zur Geburt des Kopfes laufen lassen. Bei kopf 'keine' kommt der Kopf ungebremst.
    const hand = plan.kopf !== 'keine' ? HAND_AB : null;
    if (hand !== null && !(await Z()).kopf) await haltepunkt('fortschritt', hand);
    for (let runde = 0; runde < 300; runde++) {
        const wo = await bis('kopfDurchtritt', hand);
        if (wo === 'kopf') break;
        if (wo === 'pressen') { await klick('pressen'); continue; }
        const b = await page.locator(`#gf-aktionen [data-halten="${plan.kopf}"]`).boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await warte(h => GeburtFenster._zustand().halten === h, plan.kopf);
        await bis('kopf');
        await page.mouse.up();
        break;
    }
    // Sicherheitsnetz: Kommt das Kind irgendwann von selbst, steht die Uhr ab diesem Augenblick
    await haltepunkt('kindGeboren', true);
    if (plan.ziehen) await klick('ziehen');
    // ---------- Nabelschnur und Schultern
    if (plan.nabel) {
        await klick('nabel');
        if ((await Z()).gefunden && plan.loesen !== false) await klick('nabel_loesen');
    }
    if (plan.schulter === 'abwarten') {
        await klick('abwarten');
        await bis('vorne');
    } else {
        await bis('gedreht');
        await inDerWehe('senken', () => GeburtFenster._zustand().vorne);
    }
    await bis('naechsteWehe', (await Z()).weheNr);
    if (!(await Z()).kind) await inDerWehe('heben', () => GeburtFenster._zustand().kindGeboren);
    // ---------- 4/5 Neugeborenes und Mutter (die Uhr steht, Kinder-Uhr bei 0 s)
    const nbBis = sek => bis('kinderUhr', sek);
    const apgar = async m => {
        await klick('apgar');
        await warte(() => GeburtFenster._zustand().form === 'apgar');
        const soll = await page.evaluate(x => GeburtFenster._apgarSoll(x), m);
        const ids = ['haut', 'puls', 'grim', 'akt', 'atm'];
        for (let i = 0; i < 5; i++) await klick(`ap_${ids[i]}_${plan.apgarFalsch && i === 0 ? (soll[i] + 1) % 3 : soll[i]}`);
        await klick('apgar_ok');
    };
    const abnabeln = async () => {
        await klick('abnabeln');
        await klick('ab_cm_' + (plan.cm || '1520'));
        await klick('ab_kl_' + (plan.kl || '5'));
        await klick('abnabeln_ok');
    };
    await klick('uhrzeit');
    if (plan.frueh && plan.spaetWarm) await abnabeln();
    if (plan.spaetWarm) await nbBis(95);
    await klick('trocknen');
    await klick('einwickeln');
    if (!plan.rs) await klick('spo2');
    await klick('anlegen');
    if (plan.absaugen) await klick('absaugen');
    if (plan.frueh && !plan.spaetWarm) await abnabeln();
    await nbBis(56);
    await apgar(1);
    if (!plan.frueh) await abnabeln();
    await klick('fundus');
    await klick('blutung');
    if (!plan.rs) await klick('oxytocin');
    await klick('fritsch');
    if (plan.zug) await klick('plazenta_zug');
    await nbBis(70);   // den Zeitsprung gibt es erst ab 70 s (und nach dem Abnabeln)
    await klick('vorspulen');
    if ((await Z()).atonie !== null && !plan.atonieLassen) await klick('anreiben');
    await apgar(5);
    await klick('plazenta');
    await klick('vorspulen');
    await apgar(10);
    await klick('abschliessen');
    if ((await Z()).frage) await klick('frage_ende');
    return page.evaluate(() => GeburtFenster.ergebnis());
}

module.exports = { geburtDurchspielen };
