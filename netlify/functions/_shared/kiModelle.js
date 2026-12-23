// Die Namen der KI-Modelle von OpenAI und die passenden Felder dazu stehen NUR in dieser Datei –
// gleiches Muster wie netlify/functions/_shared/kiModelle.js im Repo medicIQ-notsan-engine.
//
// OpenAI schaltet ab: tts-1-hd am 06.01.2027, gpt-4o-mini am 14.01.2027.
// Liste: https://developers.openai.com/api/docs/deprecations – bitte einmal im Monat nachsehen.
//
// In Netlify änderbar (Umgebungsvariable setzen und danach neu veröffentlichen; leer = Vorgabe):
//   KI_MODELL_TEXT    KI-Assistent auf /rs-tutor (chat). Vorgabe: gpt-6-luna.
//                     Zurück zum alten Modell mit gpt-4o-mini (geht nur bis 13.01.2027).
//   KI_DENKSTUFE      wie viel ein neues Modell vor der Antwort nachdenkt: none, low, medium, high.
//                     Vorgabe: none (schnell und günstig).
//   KI_MODELL_STIMME  Vorlesestimme (tts). Vorgabe: tts-1-hd. Keine Seite ruft tts mehr auf. Einen einfachen
//                     Ersatz gibt es ab dem 06.01.2027 nicht, dann meldet tts einen verständlichen Fehler.
// Gibt es ein eingetragenes Textmodell nicht mehr, nimmt der Server von selbst die Vorgabe.
//
// Zeitgrenze: Netlify bricht eine Funktion nach 60 Sekunden ab (docs.netlify.com, 22.12.2026; in
// netlify.toml nicht änderbar). "sekunden" ist die Grenze je Aufruf einschließlich Wiederholung.

const VORGABE = { text: 'gpt-6-luna', stimme: 'tts-1-hd', denkstufe: 'none' };

const CHAT_URL = 'https://api.openai.com/v1/chat/completions';

// Alte Modelle kennen temperature und max_tokens, neue stattdessen reasoning_effort und max_completion_tokens
const ALTES_MODELL = /^(ft:)?(gpt-3|gpt-4|chatgpt-4)/;

// Denkt ein Modell vorher nach, zählt das zur Antwortlänge. Ohne diese Reserve käme die Antwort leer an.
const DENK_RESERVE = 25000;

// Diese Felder dürfen fehlen, wenn ein Modell sie nicht kennt
const VERZICHTBAR = ['temperature', 'max_tokens', 'max_completion_tokens'];

const variable = name => String(process.env[name] || '').trim();
const textModell = () => variable('KI_MODELL_TEXT') || VORGABE.text;
const stimmeModell = () => variable('KI_MODELL_STIMME') || VORGABE.stimme;
const denkstufe = () => variable('KI_DENKSTUFE').toLowerCase() || VORGABE.denkstufe;

// laenge: so viele Tokens darf die Antwort eines neuen Modells höchstens haben (100 Tokens sind etwa 70 Wörter)
// alt: Felder, die bisher an gpt-4o-mini gingen – ein Zurückstellen ergibt genau den alten Aufruf
function chatFelder(modell, { messages, laenge, alt }) {
    const felder = { model: modell, messages };
    if (ALTES_MODELL.test(modell)) return Object.assign(felder, alt);
    const stufe = denkstufe();
    return Object.assign(felder, {
        reasoning_effort: stufe,
        max_completion_tokens: laenge + (stufe === 'none' ? 0 : DENK_RESERVE)
    });
}

// OpenAI lehnt ein Feld ab (HTTP 400): dieselbe Anfrage ohne dieses Feld; null, wenn es daran nicht liegt
function ohneAbgelehntesFeld(felder, fehler) {
    const meldung = (fehler.param || '') + ' ' + (fehler.message || '');
    const neu = Object.assign({}, felder);
    if (neu.reasoning_effort && /reasoning/.test(meldung)) {
        if (neu.reasoning_effort !== 'none') { delete neu.reasoning_effort; return neu; }
        // "none" kennt das Modell nicht: wenig nachdenken lassen und dafür Platz schaffen
        neu.reasoning_effort = 'low';
        if (neu.max_completion_tokens) neu.max_completion_tokens += DENK_RESERVE;
        return neu;
    }
    const feld = VERZICHTBAR.find(f => f in neu && new RegExp('\\b' + f + '\\b').test(meldung));
    if (!feld) return null;
    delete neu[feld];
    return neu;
}

function bisFrist(ende, aufruf) {
    const stopp = new AbortController();
    let uhr;
    const frist = new Promise((_, ablehnen) => {
        uhr = setTimeout(() => {
            stopp.abort();
            ablehnen(Object.assign(new Error('keine Antwort in der vorgesehenen Zeit'), { zeitUm: true }));
        }, Math.max(0, ende - Date.now()));
    });
    return Promise.race([Promise.resolve().then(() => aufruf(stopp.signal)), frist]).finally(() => clearTimeout(uhr));
}

// Modell abgeschaltet oder in der Variablen falsch geschrieben
const modellFehlt = fehler => fehler.status === 404 || fehler.code === 'model_not_found' || fehler.param === 'model' || /invalid model/i.test(fehler.message);

async function chatSenden(felder, signal) {
    const antwort = await fetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify(felder),
        signal
    });
    if (antwort.ok === false) {
        let f = {};
        try { f = JSON.parse(await antwort.text()).error || {}; } catch (e) { /* ohne Einzelheiten */ }
        throw Object.assign(new Error(f.message || 'HTTP ' + antwort.status), { status: antwort.status, code: f.code, param: f.param });
    }
    const daten = await antwort.json();
    const text = String(daten?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('unbrauchbare Antwort: leer');
    return text;
}

// Text von der KI, mit Zeitgrenze und einem zweiten Versuch bei einer Störung. Wirft, wenn nichts Brauchbares kommt.
async function chatAntwort({ messages, laenge, alt, sekunden }) {
    const ende = Date.now() + sekunden * 1000;
    let anfrage = chatFelder(textModell(), { messages, laenge, alt });
    let zweiterVersuch = true;
    for (;;) {
        try {
            const aktuell = anfrage;
            return await bisFrist(ende, signal => chatSenden(aktuell, signal));
        } catch (fehler) {
            const status = fehler.status;
            const rest = ende - Date.now();
            console.error('KI-Aufruf ' + anfrage.model + ':', status || '', fehler.code || '', String(fehler.message).slice(0, 300));
            if (fehler.zeitUm || rest < 1000) throw fehler;

            // mit der Vorgabe weiter
            if (modellFehlt(fehler) && anfrage.model !== VORGABE.text) {
                anfrage = chatFelder(VORGABE.text, { messages, laenge, alt });
                continue;
            }
            const angepasst = status === 400 ? ohneAbgelehntesFeld(anfrage, fehler) : null;
            if (angepasst) { anfrage = angepasst; continue; }

            // Störung, Überlastung oder leere Antwort: einmal kurz warten und neu fragen
            const stoerung = !status || status === 408 || status === 409 || status === 429 || status >= 500;
            if (!stoerung || !zweiterVersuch || rest < 3000) throw fehler;
            zweiterVersuch = false;
            await new Promise(weiter => setTimeout(weiter, 600));
        }
    }
}

module.exports = { chatAntwort, stimmeModell };
