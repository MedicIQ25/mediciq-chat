// Gemeinsamer Schutz der KI-Endpunkte (chat, chat-assistant, tts), damit niemand von aussen auf Kosten
// von medicIQ OpenAI nutzen kann – gleiches Muster wie netlify/functions/_shared/kiSchutz.js im Repo
// medicIQ-notsan-engine:
// - CORS nur fuer die medicIQ-Seiten
// - Login-Pflicht ueber den Memberstack-Token (requireMember)
// - Tageslimit pro Mitglied im Netlify-Blob-Speicher "ki-nutzung" (kein weiterer Dienst noetig):
//   ein Eintrag { tag, n } je Funktion und Mitglied, der am naechsten Tag (deutsche Zeit) neu zaehlt.
//   Ohne Speicher (lokal, Stoerung) wird nicht begrenzt – die Login-Pflicht bleibt.
//   Grenzen in Netlify aenderbar: KI_TAGESLIMIT_CHAT, KI_TAGESLIMIT_TTS.

const { requireMember } = require('./memberAuth');

const ERLAUBTE_URSPRUENGE = ['https://www.mediciq.de', 'https://mediciq.de', 'https://mediciq.webflow.io'];

const GRENZEN = { chat: 80, tts: 200 };

const MELDUNG = {
    chat: n => `Du hast heute schon ${n} Fragen an den KI-Assistenten gestellt – mehr geht pro Tag nicht. Morgen bin ich wieder für dich da!`,
    tts: n => `Heute wurden schon ${n} Texte vorgelesen – das Tageslimit ist erreicht. Morgen geht es weiter.`
};

// Fremde Seiten bekommen www.mediciq.de zurueck – dann blockiert der Browser die Antwort
function kiHeaders(event) {
    const herkunft = (event.headers && (event.headers.origin || event.headers.Origin)) || '';
    return {
        'Access-Control-Allow-Origin': ERLAUBTE_URSPRUENGE.includes(herkunft) ? herkunft : ERLAUBTE_URSPRUENGE[0],
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Vary': 'Origin',
        'Content-Type': 'application/json'
    };
}

function tagesGrenze(art) {
    const wert = Number(process.env['KI_TAGESLIMIT_' + art.toUpperCase()]);
    return Number.isFinite(wert) && wert > 0 ? wert : GRENZEN[art];
}

// Datum in deutscher Zeit (JJJJ-MM-TT), damit der Zaehler um Mitternacht hier neu beginnt
function heute() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
}

function speicher(event) {
    try {
        const blobs = require('@netlify/blobs');
        try { blobs.connectLambda(event); } catch (e) { /* lokal ohne Netlify */ }
        // Ohne consistency 'strong': nach connectLambda fehlt in Lambda-Funktionen die uncachedEdgeURL, dann
        // scheitert jeder Zugriff und das Tageslimit fällt still aus (medicIQ-notsan-engine efa4f9e/73d50b4).
        // Der Zähler kann dadurch an anderen Standorten bis zu 60 s alt sein; für ein Tageslimit reicht das.
        return blobs.getStore({ name: 'ki-nutzung' });
    } catch (e) {
        console.error('KI-Tageslimit: Blob-Speicher nicht verfügbar:', e.message);
        return null;
    }
}

// Zaehlt einen Aufruf; false, wenn die Tagesgrenze schon erreicht ist
async function zaehlen(store, art, memberId, grenze) {
    if (!store) return true;
    try {
        const tag = heute();
        const schluessel = art + '/' + memberId;
        const stand = (await store.get(schluessel, { type: 'json' })) || {};
        const n = stand.tag === tag ? stand.n : 0;
        if (n >= grenze) return false;
        await store.setJSON(schluessel, { tag, n: n + 1 });
        return true;
    } catch (e) {
        console.error('KI-Tageslimit: Zähler nicht verfügbar:', e.message);
        return true;
    }
}

// Vor jedem KI-Aufruf: null, wenn es weitergehen darf, sonst die fertige Fehlerantwort (401 oder 429)
async function kiPruefen(event, headers, art) {
    const auth = await requireMember(event);
    if (!auth.authorized) {
        return { statusCode: auth.statusCode, headers, body: JSON.stringify({ error: auth.error }) };
    }
    const grenze = tagesGrenze(art);
    if (!(await zaehlen(speicher(event), art, auth.memberId, grenze))) {
        return { statusCode: 429, headers, body: JSON.stringify({ error: MELDUNG[art](grenze) }) };
    }
    return null;
}

module.exports = { kiHeaders, kiPruefen, tagesGrenze, ERLAUBTE_URSPRUENGE };
