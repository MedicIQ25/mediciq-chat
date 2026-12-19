// C5 (Simulator am Handy, Etappe 5 RS): Ton am iPhone und iPad – wie js/ton.js im NotSan-Simulator.
// Safari auf iOS macht drei Dinge anders als andere Browser:
//  1. Ein Ton spielt nur, wenn er direkt aus einem Tippen heraus startet. Geräusche, die der Ablauf von selbst
//     startet (Stöhnen nach einer Maßnahme, Wehen im Geburtsfenster), blieben stumm.
//  2. audio.volume wird ignoriert: die leise Umgebung (0,08) liefe in voller Lautstärke und übertönte alles.
//  3. Der Lautlos-Schalter macht WebAudio (das Monitor-Piepen) stumm.
// Deshalb nur auf iOS: je Tonspur EIN festes Audio-Element, das beim ersten Tippen entsperrt wird (ein entsperrtes
// Element darf Safari danach jederzeit abspielen). Die Lautstärke läuft über einen GainNode (audio.volume bleibt
// als Wert erhalten), und die Audio-Sitzung steht auf „playback“ (wie bei einem Video).
// Der RS-Simulator hat kein Mikrofon – die Umschaltung für Aufnahmen aus dem NotSan-Simulator fehlt hier bewusst.
// Auf allen anderen Geräten ist simAudio(spur, datei) genau new Audio(datei) – dort bleibt alles wie bisher.
// Zum Prüfen am PC: ?ton=ios schaltet den iOS-Weg ein.
(function () {
    const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let erzwungen = false;
    try { erzwungen = new URLSearchParams(location.search).get('ton') === 'ios'; } catch (e) { /* egal */ }
    if (!IOS && !erzwungen) {
        // je Spur das zuletzt erzeugte Element merken – die automatische Pause (rs-ui.js) hält damit alle Töne an
        const letzte = {};
        window.simAudio = (spur, datei) => (letzte[spur] = new Audio(datei));
        window.simAudio.laufende = () => Object.values(letzte).filter(a => a && !a.paused);
        return;
    }

    // Wie ein Video: Ton auch bei eingeschaltetem Lautlos-Schalter (Safari 17+)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* ältere Safari */ }

    const SPUREN = ['umgebung', 'patient', 'lunge', 'geburt'];
    const STILLE = (() => {   // 0,1 s Stille als WAV (8 kHz, 8 bit) zum Entsperren
        const n = 800, puffer = new ArrayBuffer(44 + n), v = new DataView(puffer);
        const schreibe = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        schreibe(0, 'RIFF'); v.setUint32(4, 36 + n, true); schreibe(8, 'WAVE'); schreibe(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
        v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); schreibe(36, 'data');
        v.setUint32(40, n, true);
        for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
        return URL.createObjectURL(new Blob([puffer], { type: 'audio/wav' }));
    })();

    let kontext = null, alleEntsperrt = false;
    const spuren = {};
    SPUREN.forEach(name => {
        const el = new Audio();
        const s = { el, entsperrt: false, gain: null, lautstaerke: 1 };
        // Hat das Element einmal gespielt (auch die Stille beim Entsperren), darf Safari es jederzeit wieder abspielen
        el.addEventListener('playing', () => { s.entsperrt = true; });
        // volume läuft über den GainNode, sobald die Spur am Kontext hängt; vorher wird der Wert nur gemerkt
        Object.defineProperty(el, 'volume', {
            configurable: true,
            get: () => s.lautstaerke,
            set: wert => {
                s.lautstaerke = Math.min(1, Math.max(0, Number(wert) || 0));
                if (s.gain) s.gain.gain.value = s.lautstaerke;
            }
        });
        spuren[name] = s;
    });

    function anschliessen(s) {
        if (s.gain || !kontext) return;
        try {
            const gain = kontext.createGain();
            gain.gain.value = s.lautstaerke;
            kontext.createMediaElementSource(s.el).connect(gain);
            gain.connect(kontext.destination);
            s.gain = gain;
        } catch (e) { /* ohne Lautstärkeregelung weiter */ }
    }

    function kontextStarten() {
        try {
            if (!kontext) {
                const K = window.AudioContext || window.webkitAudioContext;
                if (K) kontext = new K();
            }
            if (kontext && kontext.state !== 'running') kontext.resume().catch(() => {});
        } catch (e) { kontext = null; }
    }

    // Bei jedem Tippen, bis alles bereit ist: Kontext starten, Spuren anschließen, stille Spuren entsperren.
    // Eine Spur, die schon eine echte Datei hat, wird nicht angefasst (sie zählt als entsperrt, sobald sie spielt).
    function entsperren() {
        kontextStarten();
        SPUREN.forEach(name => {
            const s = spuren[name], el = s.el;
            anschliessen(s);
            if (s.entsperrt) return;
            const src = el.getAttribute('src');
            if (src && src !== STILLE) return;
            try {
                el.muted = true;
                el.src = STILLE;
                const versuch = el.play();
                const fertig = () => { if (el.getAttribute('src') === STILLE) el.pause(); el.muted = false; };
                if (versuch && versuch.then) versuch.then(fertig).catch(() => { el.muted = false; });
                else fertig();
            } catch (e) { el.muted = false; }
        });
        alleEntsperrt = SPUREN.every(n => spuren[n].entsperrt && spuren[n].gain) && kontext && kontext.state === 'running';
    }
    const TIPPEN = ['touchend', 'pointerup', 'click', 'keydown'];
    TIPPEN.forEach(t => window.addEventListener(t, () => {
        if (!alleEntsperrt) entsperren();
        else if (kontext.state !== 'running') kontext.resume().catch(() => {});   // nach Anruf oder App-Wechsel
    }, true));
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && kontext && kontext.state !== 'running') kontext.resume().catch(() => {});
    });

    // Für Tests und Fehlersuche am Gerät: Zustand des Kontexts und der Spuren
    function status() {
        const s = { kontext: kontext ? kontext.state : 'keiner', spuren: {} };
        SPUREN.forEach(n => { s.spuren[n] = { entsperrt: spuren[n].entsperrt, lautstaerke: !!spuren[n].gain }; });
        return s;
    }

    // Ersatz für new Audio(datei): immer dasselbe Element der Spur, frisch eingestellt
    window.simAudio = function (spur, datei) {
        const s = spuren[spur];
        if (!s) return new Audio(datei);
        const el = s.el;
        try { el.pause(); } catch (e) { /* egal */ }
        el.onended = el.onerror = null;
        el.loop = false;
        el.muted = false;
        el.volume = 1;
        if (datei) el.src = datei; else el.removeAttribute('src');
        return el;
    };
    window.simAudio.status = status;
    window.simAudio.laufende = () => SPUREN.map(n => spuren[n].el).filter(el => !el.paused);
})();
