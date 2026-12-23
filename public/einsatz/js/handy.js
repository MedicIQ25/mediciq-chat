// C5 Etappe 5: RS-Simulator am Handy – wie js/handy.js im NotSan-Simulator (Daniels Wahl 18.12.2026, F2 a).
// Baut die Reiterleiste unten (Patient · Maßnahmen · Akte · Übergabe), den Streifen mit dem letzten
// Akteneintrag und den Hinweis für Handy quer. Ändert nichts an Fällen, Bewertung oder Ergebnis: Es schaltet
// nur per data-ansicht, welcher Bereich sichtbar ist. Die Regeln dazu stehen in handy.css und greifen nur
// unter 740 px Breite – am PC und Tablet bleiben Leiste und Streifen unsichtbar.
(function () {
    const sim = document.getElementById('sim-interface');
    if (!sim) return;
    const handy = window.matchMedia('(max-width: 739px)');
    const ICON = {
        patient: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3.5"/><path d="M5 21c.8-4 3.6-6.5 7-6.5s6.2 2.5 7 6.5"/></svg>',
        massnahmen: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
        akte: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
        uebergabe: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h12M12 6l6 6-6 6"/></svg>'
    };
    const nav = document.createElement('nav');
    nav.id = 'handy-nav';
    nav.setAttribute('aria-label', 'Ansicht');
    nav.innerHTML = [['patient', 'Patient'], ['massnahmen', 'Maßnahmen'], ['akte', 'Akte'], ['uebergabe', 'Übergabe']]
        .map(([k, t]) => `<button type="button" data-ziel="${k}">${ICON[k]}<span>${t}</span>${k === 'akte' ? '<span class="zahl" aria-label="neue Einträge"></span>' : ''}</button>`)
        .join('');
    const letzter = document.createElement('div');
    letzter.id = 'handy-letzter';
    letzter.setAttribute('role', 'status');
    letzter.setAttribute('aria-live', 'polite');
    sim.append(letzter, nav);

    const quer = document.createElement('div');
    quer.id = 'handy-quer';
    quer.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>'
        + '<b>Bitte das Handy hochkant halten.</b><span>Der Einsatz läuft weiter.</span>';
    document.body.append(quer);

    const zahl = nav.querySelector('.zahl');
    let ungelesen = 0;
    function markiere(ziel) {
        nav.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', false));
        const knopf = nav.querySelector(`[data-ziel="${ziel}"]`);
        if (knopf) knopf.setAttribute('aria-current', 'page');
    }
    function zeige(ansicht) {
        sim.dataset.ansicht = ansicht;
        markiere(ansicht);
        if (ansicht === 'akte') {
            ungelesen = 0;
            zahl.textContent = '';
            const log = document.getElementById('summary-content');
            if (log) requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
        }
    }
    nav.addEventListener('click', e => {
        const b = e.target.closest('button[data-ziel]');
        if (!b) return;
        if (b.dataset.ziel === 'uebergabe') {
            // Übergabe = Reiter „Übergabe“ der Maßnahmen (Zielklinik, SINNHAFT)
            zeige('massnahmen');
            if (typeof window.switchTab === 'function') window.switchTab('HANDOVER');
            markiere('uebergabe');
            return;
        }
        zeige(b.dataset.ziel);
    });
    letzter.addEventListener('click', () => zeige('akte'));

    // Neuer Akteneintrag: im Streifen zeigen, Zähler am Reiter „Akte“ erhöhen
    const log = document.getElementById('summary-content');
    // Die Anzahl der Einträge vergleichen, nicht die eingefügten Knoten zählen – so zählt jeder neue Eintrag einzeln,
    // auch wenn mehrere auf einmal kommen, und ein neuer Einsatz (Akte geleert) setzt sauber zurück.
    let bekannt = 0;
    if (log) new MutationObserver(() => {
        const anzahl = log.querySelectorAll('.log-entry').length;
        const neu = Math.max(0, anzahl - bekannt);
        bekannt = anzahl;
        const e = log.querySelector('.log-entry:last-of-type');
        if (!e) { letzter.textContent = ''; delete letzter.dataset.text; return; }
        const text = e.textContent.replace(/\s+/g, ' ').trim();
        if (text !== letzter.dataset.text) {
            letzter.dataset.text = text;
            // eigene Zeile darin: So schneidet „höchstens zwei Zeilen“ sauber ab. Aufklappbares (Protokoll) gehört nicht in den Streifen.
            const kurz = e.cloneNode(true), zeile = document.createElement('span');
            kurz.querySelectorAll('details').forEach(d => d.remove());
            zeile.textContent = kurz.textContent.replace(/\s+/g, ' ').trim().replace(/^\[\d\d:\d\d\]\s*/, '');
            letzter.replaceChildren(zeile);
        }
        if (neu && handy.matches && sim.dataset.ansicht !== 'akte') {
            ungelesen += neu;
            zahl.textContent = ungelesen > 9 ? '9+' : String(ungelesen);
        }
    }).observe(log, { childList: true, subtree: true });

    // Kreislaufstillstand: das Reanimationsfeld liegt im Maßnahmen-Bereich, also dorthin wechseln
    const hud = document.getElementById('arrest-hud');
    if (hud) new MutationObserver(() => {
        if (handy.matches && !hud.classList.contains('hidden')) zeige('massnahmen');
    }).observe(hud, { attributes: true, attributeFilter: ['class'] });

    // Ein Klick auf einen ABCDE-Reiter (z. B. aus einem Fenster heraus) zeigt die Maßnahmen
    const tabs = document.getElementById('nav-tabs');
    if (tabs) tabs.addEventListener('click', e => {
        if (!handy.matches || !e.target.closest('button')) return;
        if (sim.dataset.ansicht !== 'massnahmen') zeige('massnahmen');
        else markiere('massnahmen');
    });

    // Monitor: Erscheint oder verschwindet die Zeile mit den Reanimations-Uhren, ändert sich die Höhe der Kurvenfläche –
    // dann die Kurve neu einpassen (initEKG nimmt am Handy die Höhe aus dem Layout), sonst wäre sie gestaucht
    const kurve = document.getElementById('ekgCanvas');
    if (kurve && window.ResizeObserver) {
        let warte = null;
        new ResizeObserver(() => {
            clearTimeout(warte);
            warte = setTimeout(() => {
                if (!handy.matches || typeof initEKG !== 'function' || typeof p === 'undefined' || !p.activeCase) return;
                if (kurve.clientHeight > 20 && Math.abs(kurve.clientHeight - kurve.height) > 2) initEKG();
            }, 150);
        }).observe(kurve);
    }

    // Neuer Einsatz: mit dem Patienten beginnen
    if (typeof window.startMission === 'function') {
        const start = window.startMission;
        window.startMission = function () {
            ungelesen = 0;
            zahl.textContent = '';
            letzter.textContent = '';
            delete letzter.dataset.text;
            zeige('patient');
            const ergebnis = start.apply(this, arguments);
            // Die Leitstellenmeldung steht beim Start schon im Streifen – sie zählt nicht als ungelesen
            setTimeout(() => { ungelesen = 0; zahl.textContent = ''; }, 0);
            return ergebnis;
        };
    }
    zeige('patient');
})();
