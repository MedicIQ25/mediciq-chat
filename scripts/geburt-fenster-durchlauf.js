/* Durchlauf des Geburtsfensters (js/geburt-fenster.js) für die Browsertests beider Simulatoren.
 * Spielt eine Geburt über die echten Knöpfe durch. Das Fenster muss schon offen sein.
 * Vorher window.GEBURT_TEST = { tempo, variante } setzen, damit der Ablauf vorhersehbar ist.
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
    const klick = async id => { await page.click(`#gf-aktionen [data-a="${id}"]`, { timeout: 5000 }); };
    const warte = (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 20 });
    const inWehe = () => warte(() => GeburtFenster._zustand().zyklus < 5.5);
    // klickt in der Wehe, bis sich der Zustand ändert (in der Pause bewirken manche Knöpfe nichts)
    const inDerWehe = async (id, fertig) => {
        for (let i = 0; i < 12; i++) {
            await inWehe();
            await klick(id);
            if (await page.evaluate(fertig)) return true;
            await page.waitForTimeout(80);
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
            await warte(i => GeburtFenster._zustand().prep[i] || GeburtFenster._zustand().phase !== 2, id);
        }
        if ((await Z()).phase === 2) { await klick('lage_' + (plan.lage || 'steinschnitt')); await klick('bereit'); }
    }
    // ---------- 3 Geburt des Kopfes
    for (let runde = 0; runde < 4000; runde++) {
        const s = await Z();
        if (s.kopf) break;
        if (s.fort < 60) {
            if (s.wehe && !s.press) await klick('pressen').catch(() => {});
            else await page.waitForTimeout(30);
            continue;
        }
        if (plan.kopf === 'keine') { await page.waitForTimeout(50); continue; }
        await inWehe();
        const b = await page.locator(`#gf-aktionen [data-halten="${plan.kopf}"]`).boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await warte(() => GeburtFenster._zustand().kopfGeboren);
        await page.mouse.up();
    }
    if (plan.ziehen) await klick('ziehen');
    // ---------- Nabelschnur und Schultern
    if (plan.nabel) {
        await klick('nabel');
        if ((await Z()).gefunden && plan.loesen !== false) await klick('nabel_loesen');
    }
    if (plan.schulter === 'abwarten') {
        await klick('abwarten');
        await warte(() => GeburtFenster._zustand().vorne);
    } else {
        await warte(() => GeburtFenster._zustand().gedreht);
        await inDerWehe('senken', () => GeburtFenster._zustand().vorne);
    }
    const nr = (await Z()).weheNr;
    await warte(n => GeburtFenster._zustand().weheNr > n, nr);
    if (!(await Z()).kind) await inDerWehe('heben', () => GeburtFenster._zustand().kindGeboren);
    // ---------- 4/5 Neugeborenes und Mutter
    const nbBis = sek => warte(x => GeburtFenster._nbSek() >= x, sek);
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
    await page.waitForTimeout(150);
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
