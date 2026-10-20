/* Test der Login-Pflicht und des Tageslimits der KI-Endpunkte chat, tts und chat-assistant
 * (gemeinsame Logik in netlify/functions/_shared/kiSchutz.js und memberAuth.js):
 * - ohne Token oder mit ungültigem Token: 401, OpenAI wird nicht aufgerufen
 * - mit gültigem Token: 200 und die Antwort der KI
 * - CORS nur für www.mediciq.de, mediciq.de und mediciq.webflow.io (fremde Seiten bekommen www.mediciq.de),
 *   der Browser darf den Authorization-Header schicken
 * - Tageslimit pro Mitglied (429), andere Mitglieder und der nächste Tag zählen neu,
 *   ohne Blob-Speicher wird nicht begrenzt
 * - zu lange Eingaben werden gekürzt, bevor sie an OpenAI gehen
 * - echte Token-Prüfung mit @memberstack/admin: selbst signierte Tokens gegen einen nachgebauten
 *   Schlüsselserver – Token einer fremden Memberstack-App (anderes "aud"), falscher Aussteller,
 *   abgelaufen oder falsch signiert: 401
 * OpenAI und der Netlify-Blob-Speicher werden nachgebaut. Aufruf: node scripts/ki-login-test.js
 */
const path = require('path');
const http = require('http');
const Module = require('module');

let fehler = 0;
const pruefe = (bed, m) => { if (!bed) { fehler++; console.log('  FEHLER ' + m); } };

process.env.OPENAI_API_KEY = 'sk-test';
process.env.KI_TAGESLIMIT_CHAT = '3';
delete process.env.MEMBERSTACK_APP_ID;

// Memberstack: im Modus "nachgebaut" gehört der Token "t-<id>" zum Mitglied <id>, im Modus "echt"
// prüft die echte Bibliothek (Signatur, Aussteller, Ablauf, App-ID)
let memberstackModus = 'nachgebaut';
const audiences = [];
const fakeMemberstack = {
    verifyToken: async ({ token, audience }) => {
        audiences.push(audience);
        if (!token.startsWith('t-')) throw new Error('ungültig');
        return { id: token.slice(2) };
    }
};
// Nachgebauter Blob-Speicher (ein gemeinsamer Inhalt für alle getStore-Aufrufe). Wie der echte Client nach
// connectLambda scheitert er bei consistency 'strong' an jedem Zugriff.
const BLOBS = new Map();
let blobsKaputt = false;
const fakeBlobs = {
    connectLambda: () => {},
    getStore: ({ name, consistency }) => {
        const kaputt = () => blobsKaputt || consistency === 'strong';
        return {
            get: async (k) => { if (kaputt()) throw new Error('Störung'); return BLOBS.has(name + ':' + k) ? JSON.parse(BLOBS.get(name + ':' + k)) : null; },
            setJSON: async (k, v) => { if (kaputt()) throw new Error('Störung'); BLOBS.set(name + ':' + k, JSON.stringify(v)); }
        };
    }
};
const laden = Module._load;
const echtesMemberstack = require('@memberstack/admin');
Module._load = function (anfrage, ...rest) {
    if (anfrage === '@memberstack/admin') return { init: (k) => memberstackModus === 'echt' ? echtesMemberstack.init(k) : fakeMemberstack };
    if (anfrage === '@netlify/blobs') return fakeBlobs;
    return laden.call(this, anfrage, ...rest);
};

// Nachgebautes OpenAI: merkt sich jede Anfrage
const openaiAnfragen = [];
let openaiStatus = 200;
global.fetch = async (url, optionen) => {
    if (!String(url).startsWith('https://api.openai.com/')) throw new Error('unerwarteter Aufruf ' + url);
    const body = JSON.parse(optionen.body);
    openaiAnfragen.push(body);
    if (openaiStatus !== 200) return { ok: false, status: openaiStatus, text: async () => '{"error":{"message":"Rate limit"}}' };
    if (String(url).endsWith('/v1/responses')) return { ok: true, status: 200, json: async () => ({ id: 'r1', status: 'completed', output: [{ type: 'output_text', text: { value: 'Antwort des Assistenten' } }] }) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Das Herz pumpt **Blut**.' } }] }) };
};
// Nachgebaute Sprachausgabe von OpenAI (tts nutzt https.request statt fetch)
const ttsAnfragen = [];
require('https').request = (url, optionen, rueckruf) => {
    if (url !== 'https://api.openai.com/v1/audio/speech') throw new Error('unerwarteter Aufruf ' + url);
    const { EventEmitter } = require('events');
    const req = new EventEmitter();
    let body = '';
    req.write = (d) => { body += d; };
    req.end = () => {
        ttsAnfragen.push(JSON.parse(body));
        const res = new EventEmitter();
        rueckruf(res);
        res.emit('data', Buffer.from('MP3'));
        res.emit('end');
    };
    return req;
};

const W = path.join(__dirname, '..', 'netlify', 'functions');
const chat = require(path.join(W, 'chat')).handler;
const tts = require(path.join(W, 'tts')).handler;
const assistent = require(path.join(W, 'chat-assistant')).handler;
process.env.OPENAI_ASSISTANT_ID = 'asst_test';
const { APP_ID } = require(path.join(W, '_shared', 'memberAuth'));

const anfrage = (token, body, herkunft, methode) => {
    const headers = { origin: herkunft || 'https://mediciq.webflow.io' };
    if (token) headers.authorization = 'Bearer ' + token;
    return { httpMethod: methode || 'POST', headers, body: JSON.stringify(body) };
};

// Echte Token-Prüfung: Memberstack holt seine Schlüssel per http.get von member-jwt.s3-website-…;
// diese Anfrage geht hier an einen lokalen Server mit eigenem Schlüssel
async function schluesselserver() {
    const jose = require('jose');
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    const fremd = await jose.generateKeyPair('RS256');
    const jwk = Object.assign(await jose.exportJWK(publicKey), { kid: 'test-1', alg: 'RS256', use: 'sig' });
    const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ keys: [jwk] })); });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const lokal = 'http://127.0.0.1:' + server.address().port + '/';
    const echtGet = http.get;
    http.get = (url, ...rest) => echtGet(String(url).startsWith('http://member-jwt.s3-website-us-east-1.amazonaws.com') ? lokal : url, ...rest);
    const token = async (aenderung = {}) => {
        const z = Object.assign({ aud: APP_ID, iss: 'https://api.memberstack.com', exp: '1h', schluessel: privateKey }, aenderung);
        let jwt = new jose.SignJWT({ id: 'mem_echt', type: 'member' }).setProtectedHeader({ alg: 'RS256', kid: 'test-1' })
            .setIssuedAt().setIssuer(z.iss).setAudience(z.aud);
        if (z.exp) jwt = jwt.setExpirationTime(z.exp);
        return jwt.sign(z.schluessel);
    };
    return { token, fremderSchluessel: fremd.privateKey, schliessen: () => { http.get = echtGet; server.close(); } };
}

(async () => {
    console.log('chat');
    let r = await chat(anfrage(null, { message: 'Was ist ein Schock?' }));
    pruefe(r.statusCode === 401, 'ohne Token muss 401 kommen: ' + r.statusCode + ' ' + r.body);
    pruefe((JSON.parse(r.body).error || '').includes('einloggen'), 'Fehlermeldung ohne Token: ' + r.body);
    r = await chat(anfrage('falsch', { message: 'Was ist ein Schock?' }));
    pruefe(r.statusCode === 401, 'mit ungültigem Token muss 401 kommen: ' + r.statusCode);
    r = await chat({ httpMethod: 'POST', headers: { origin: 'https://mediciq.webflow.io', authorization: 'Basic abc' }, body: '{}' });
    pruefe(r.statusCode === 401, 'ohne "Bearer" muss 401 kommen: ' + r.statusCode);
    pruefe(openaiAnfragen.length === 0, 'ohne gültigen Login darf OpenAI nicht gefragt werden');

    r = await chat(anfrage('t-mem_a', { message: 'Was ist ein Schock?' }));
    pruefe(r.statusCode === 200, 'mit Token muss 200 kommen: ' + r.statusCode + ' ' + r.body);
    pruefe(JSON.parse(r.body).reply === 'Das Herz pumpt **Blut**.', 'Antwort der KI muss ankommen: ' + r.body);
    pruefe(openaiAnfragen.length === 1 && openaiAnfragen[0].messages[1].content === 'Was ist ein Schock?', 'Frage muss an OpenAI gehen');
    pruefe(openaiAnfragen[0].messages[0].content.startsWith('Du bist ein digitaler Tutor für Rettungssanitäter'), 'System-Text für den RS-Tutor muss bleiben');
    pruefe(audiences.length > 0 && audiences.every(a => a === 'app_cmfmhnj92003v0wsgay1bdpn0'), 'Token muss gegen die App-ID von medicIQ geprüft werden: ' + audiences.join(','));

    console.log('chat: Eingaben und Methoden');
    const n = openaiAnfragen.length;
    r = await chat(anfrage('t-mem_eingabe', { message: '   ' }));
    pruefe(r.statusCode === 400 && openaiAnfragen.length === n, 'leere Nachricht: 400 ohne OpenAI: ' + r.statusCode);
    r = await chat(anfrage('t-mem_eingabe', { message: 'x'.repeat(10000) }));
    pruefe(r.statusCode === 200 && openaiAnfragen[openaiAnfragen.length - 1].messages[1].content.length === 2000, 'lange Nachricht muss auf 2000 Zeichen gekürzt werden');
    r = await chat(anfrage(null, {}, null, 'OPTIONS'));
    pruefe(r.statusCode === 204, 'OPTIONS (Preflight) ohne Token: 204: ' + r.statusCode);
    r = await chat(anfrage('t-mem_eingabe', {}, null, 'GET'));
    pruefe(r.statusCode === 405, 'GET: 405: ' + r.statusCode);
    openaiStatus = 429;
    r = await chat(anfrage('t-mem_eingabe', { message: 'Hallo' }));
    pruefe(r.statusCode === 502 && /nicht erreichbar/.test(JSON.parse(r.body).error) && !/Rate limit/.test(r.body), 'OpenAI-Fehler: 502 mit verständlicher Meldung ohne Rohtext: ' + r.statusCode + ' ' + r.body);
    openaiStatus = 200;

    console.log('chat: CORS');
    for (const h of ['https://www.mediciq.de', 'https://mediciq.de', 'https://mediciq.webflow.io']) {
        r = await chat(anfrage(null, {}, h, 'OPTIONS'));
        pruefe(r.headers['Access-Control-Allow-Origin'] === h, 'CORS für ' + h + ': ' + r.headers['Access-Control-Allow-Origin']);
    }
    for (const h of ['https://ornate-chimera-b77016.netlify.app', 'https://boese.example']) {
        r = await chat(anfrage(null, {}, h, 'OPTIONS'));
        pruefe(r.headers['Access-Control-Allow-Origin'] === 'https://www.mediciq.de', 'fremde Seite ' + h + ' bekommt www.mediciq.de: ' + r.headers['Access-Control-Allow-Origin']);
    }
    pruefe(/Authorization/.test(r.headers['Access-Control-Allow-Headers']), 'Authorization muss erlaubt sein: ' + r.headers['Access-Control-Allow-Headers']);
    pruefe(r.headers.Vary === 'Origin', 'Vary: Origin muss gesetzt sein');

    console.log('chat: Tageslimit');
    BLOBS.clear();
    for (let i = 1; i <= 3; i++) {
        r = await chat(anfrage('t-mem_limit', { message: 'Frage ' + i }));
        pruefe(r.statusCode === 200, 'Frage ' + i + ' von 3 muss gehen: ' + r.statusCode);
    }
    const vorLimit = openaiAnfragen.length;
    r = await chat(anfrage('t-mem_limit', { message: 'Frage 4' }));
    pruefe(r.statusCode === 429, '4. Frage am Tag: 429: ' + r.statusCode);
    pruefe(/heute schon 3 Fragen/.test(JSON.parse(r.body).error), 'Limit-Meldung: ' + r.body);
    pruefe(openaiAnfragen.length === vorLimit, 'nach dem Limit darf OpenAI nicht gefragt werden');
    r = await chat(anfrage('t-mem_anders', { message: 'Frage 1' }));
    pruefe(r.statusCode === 200, 'anderes Mitglied darf weiter fragen: ' + r.statusCode);
    BLOBS.set('ki-nutzung:chat/mem_limit', JSON.stringify({ tag: '2000-01-01', n: 99 }));
    r = await chat(anfrage('t-mem_limit', { message: 'neuer Tag' }));
    pruefe(r.statusCode === 200, 'am nächsten Tag zählt es neu: ' + r.statusCode);
    blobsKaputt = true;
    r = await chat(anfrage('t-mem_limit', { message: 'Störung' }));
    pruefe(r.statusCode === 200, 'ohne Blob-Speicher wird nicht begrenzt: ' + r.statusCode);
    r = await chat(anfrage(null, { message: 'Störung' }));
    pruefe(r.statusCode === 401, 'ohne Blob-Speicher bleibt die Login-Pflicht: ' + r.statusCode);
    blobsKaputt = false;

    console.log('chat: echte Token-Prüfung (@memberstack/admin)');
    memberstackModus = 'echt';
    const s = await schluesselserver();
    try {
        r = await chat(anfrage(await s.token(), { message: 'echt' }));
        pruefe(r.statusCode === 200, 'gültiger Token von medicIQ: 200: ' + r.statusCode + ' ' + r.body);
        const faelle = [
            ['Token einer fremden Memberstack-App', { aud: 'app_fremde_app' }],
            ['falscher Aussteller', { iss: 'https://boese.example' }],
            ['abgelaufener Token', { exp: Math.floor(Date.now() / 1000) - 60 }],
            ['Token ohne Ablaufdatum', { exp: null }],
            ['falsch signierter Token', { schluessel: s.fremderSchluessel }]
        ];
        for (const [name, aenderung] of faelle) {
            r = await chat(anfrage(await s.token(aenderung), { message: 'echt' }));
            pruefe(r.statusCode === 401, name + ': 401: ' + r.statusCode + ' ' + r.body);
        }
    } finally {
        s.schliessen();
        memberstackModus = 'nachgebaut';
    }

    console.log('tts');
    r = await tts(anfrage(null, { text: 'Hallo', voice: 'nova' }));
    pruefe(r.statusCode === 401 && ttsAnfragen.length === 0, 'tts ohne Token: 401 ohne OpenAI: ' + r.statusCode);
    pruefe(r.headers['Content-Type'] === 'application/json', 'tts-Fehler kommen als JSON');
    r = await tts(anfrage('falsch', { text: 'Hallo' }));
    pruefe(r.statusCode === 401 && ttsAnfragen.length === 0, 'tts mit ungültigem Token: 401: ' + r.statusCode);
    r = await tts(anfrage('t-mem_tts', { text: 'Hallo', voice: 'nova' }));
    pruefe(r.statusCode === 200 && r.isBase64Encoded && Buffer.from(r.body, 'base64').toString() === 'MP3', 'tts mit Token: 200 und MP3: ' + r.statusCode);
    pruefe(r.headers['Content-Type'] === 'audio/mpeg' && r.headers['Access-Control-Allow-Origin'] === 'https://mediciq.webflow.io', 'tts: MP3-Header und CORS nur medicIQ');
    pruefe(ttsAnfragen[0] && ttsAnfragen[0].input === 'Hallo' && ttsAnfragen[0].voice === 'nova', 'tts: Text und Stimme gehen an OpenAI');
    r = await tts(anfrage('t-mem_tts', { text: 'y'.repeat(9000) }));
    pruefe(r.statusCode === 200 && ttsAnfragen[ttsAnfragen.length - 1].input.length === 1500, 'tts: langer Text auf 1500 Zeichen gekürzt');
    r = await tts(anfrage(null, {}, 'https://boese.example', 'OPTIONS'));
    pruefe(r.statusCode === 204 && r.headers['Access-Control-Allow-Origin'] === 'https://www.mediciq.de', 'tts: fremde Seite bekommt kein CORS mehr (bisher *)');

    console.log('chat-assistant');
    const vorAssistent = openaiAnfragen.length;
    r = await assistent(anfrage(null, { message: 'Hallo' }));
    pruefe(r.statusCode === 401 && openaiAnfragen.length === vorAssistent, 'chat-assistant ohne Token: 401 ohne OpenAI: ' + r.statusCode);
    r = await assistent(anfrage('t-mem_assistent', { message: 'Hallo' }));
    pruefe(r.statusCode === 200 && JSON.parse(r.body).reply === 'Antwort des Assistenten', 'chat-assistant mit Token: 200: ' + r.statusCode + ' ' + r.body);

    console.log(fehler ? fehler + ' Fehler' : 'Alles in Ordnung');
    process.exit(fehler ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
