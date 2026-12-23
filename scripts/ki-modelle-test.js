/* Test der KI-Modelle im RS-Bereich (netlify/functions/_shared/kiModelle.js) mit einem nachgebauten OpenAI:
 * - jedes Modell bekommt nur Felder, die es kennt; Zurückstellen per Netlify-Variable ergibt den alten Aufruf
 * - abgeschaltetes Modell in der Variablen: der Server nimmt von selbst die Vorgabe
 * - Störung, leere Antwort, Zeitüberschreitung: zweiter Versuch, sonst ein verständlicher Text ohne Rohtext
 * - tts: ein Fehler von OpenAI kommt als Fehler an, nicht als kaputte MP3
 * - Modellnamen stehen nur in kiModelle.js
 * Es wird nichts bei OpenAI aufgerufen. Aufruf: node scripts/ki-modelle-test.js
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

let fehler = 0, geprueft = 0;
const gleich = (ist, soll, m) => {
    geprueft++;
    if (JSON.stringify(ist) === JSON.stringify(soll)) return;
    fehler++;
    console.log('  FEHLER ' + m + ': ' + JSON.stringify(ist) + ' statt ' + JSON.stringify(soll));
};

process.env.OPENAI_API_KEY = 'sk-test';
const einstellen = werte => { ['KI_MODELL_TEXT', 'KI_MODELL_STIMME', 'KI_DENKSTUFE'].forEach(v => delete process.env[v]); Object.assign(process.env, werte || {}); };

// Login und Tageslimit sind hier kein Thema (siehe ki-login-test.js)
const laden = Module._load;
Module._load = function (anfrage, ...rest) {
    if (anfrage === '@memberstack/admin') return { init: () => ({ verifyToken: async () => ({ id: 'mem_test', exp: Math.floor(Date.now() / 1000) + 3600 }) }) };
    if (anfrage === '@netlify/blobs') return { connectLambda: () => {}, getStore: () => ({ get: async () => null, setJSON: async () => {} }) };
    return laden.call(this, anfrage, ...rest);
};
// Zeitgrenzen im Test hundertmal so schnell
const echteUhr = global.setTimeout;
global.setTimeout = (f, ms, ...rest) => echteUhr(f, ms >= 4000 ? ms / 100 : ms, ...rest);
console.error = () => {};

// Nachgebautes OpenAI, streng wie das echte: fremde Felder geben HTTP 400, abgeschaltete Modelle HTTP 404
const anfragen = [], stoerungen = [], abgeschaltet = new Set(), ohneNone = new Set();
global.fetch = async (url, optionen) => {
    if (url !== 'https://api.openai.com/v1/chat/completions') throw new Error('unerwarteter Aufruf ' + url);
    const felder = JSON.parse(optionen.body);
    anfragen.push(felder);
    const antwort = (status, inhalt) => ({ ok: status < 400, status, json: async () => inhalt, text: async () => JSON.stringify(inhalt) });
    const ablehnen = (status, message, param, code) => antwort(status, { error: { message, param: param || null, code: code || null } });
    const s = stoerungen.shift();
    if (s && s.haengt) return new Promise((_, nein) => optionen.signal.addEventListener('abort', () => nein(new Error('abgebrochen'))));
    if (s && s.status) return ablehnen(s.status, s.meldung || 'geheimer Rohtext von OpenAI');
    if (abgeschaltet.has(felder.model)) return ablehnen(404, 'The model does not exist', null, 'model_not_found');
    const erlaubt = /^gpt-4/.test(felder.model) ? ['model', 'messages', 'temperature', 'max_tokens'] : ['model', 'messages', 'reasoning_effort', 'max_completion_tokens'];
    const fremd = Object.keys(felder).find(f => !erlaubt.includes(f));
    if (fremd) return ablehnen(400, "Unsupported parameter: '" + fremd + "' is not supported with this model.", fremd);
    if (felder.reasoning_effort === 'none' && ohneNone.has(felder.model)) return ablehnen(400, "Unsupported value: 'reasoning_effort' does not support 'none' with this model.", 'reasoning_effort');
    return antwort(200, { choices: [{ message: { content: s && s.leer ? '' : 'Das Herz pumpt **Blut**.' } }] });
};
// tts nutzt https.request
const tts = { status: 200, inhalt: 'MP3', anfragen: [] };
require('https').request = (url, optionen, rueckruf) => {
    const { EventEmitter } = require('events');
    const req = new EventEmitter();
    req.write = d => tts.anfragen.push(JSON.parse(d));
    req.end = () => { const res = Object.assign(new EventEmitter(), { statusCode: tts.status }); rueckruf(res); res.emit('data', Buffer.from(tts.inhalt)); res.emit('end'); };
    return req;
};

const F = path.join(__dirname, '..', 'netlify', 'functions');
(async () => {
    const chat = require(path.join(F, 'chat')).handler;
    const vorlesen = require(path.join(F, 'tts')).handler;
    const rufe = async (f, body) => {
        anfragen.length = 0;
        const r = await f({ httpMethod: 'POST', headers: { origin: 'https://www.mediciq.de', authorization: 'Bearer t' }, body: JSON.stringify(body) });
        stoerungen.length = 0;
        gleich(/geheimer Rohtext|does not exist|Unsupported/.test(r.body), false, 'Rohtext von OpenAI darf nicht zum Schüler');
        return { status: r.statusCode, daten: r.isBase64Encoded ? Buffer.from(r.body, 'base64').toString() : JSON.parse(r.body), felder: anfragen.slice() };
    };
    const ohneText = f => { const g = Object.assign({}, f); delete g.messages; return g; };
    const FRAGE = { message: 'Was ist ein Schock?' };
    const AUS = 'Der KI-Assistent ist gerade nicht erreichbar. Bitte versuche es in ein paar Minuten noch einmal.';
    let r;

    console.log('RS-Tutor: Felder je Modell');
    einstellen();
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.daten.reply], [200, 'Das Herz pumpt **Blut**.'], 'Antwort mit der Vorgabe');
    gleich(ohneText(r.felder[0]), { model: 'gpt-6-luna', reasoning_effort: 'none', max_completion_tokens: 2500 }, 'Vorgabe: Felder des neuen Modells');
    einstellen({ KI_MODELL_TEXT: 'gpt-4o-mini' });
    r = await rufe(chat, FRAGE);
    gleich([r.status, ohneText(r.felder[0])], [200, { model: 'gpt-4o-mini', temperature: 0.4 }], 'zurückgestellt: genau die alten Felder');
    abgeschaltet.add('gpt-4o-mini');
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.map(f => f.model)], [200, ['gpt-4o-mini', 'gpt-6-luna']], 'altes Modell abgeschaltet, Variable vergessen: Server nimmt die Vorgabe');
    abgeschaltet.clear();
    einstellen({ KI_MODELL_TEXT: 'gpt 6 luna' });
    stoerungen.push({ status: 400, meldung: 'invalid model ID' });
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.map(f => f.model)], [200, ['gpt 6 luna', 'gpt-6-luna']], 'Tippfehler in der Variablen: Server nimmt die Vorgabe');
    einstellen({ KI_DENKSTUFE: 'medium' });
    r = await rufe(chat, FRAGE);
    gleich(ohneText(r.felder[0]), { model: 'gpt-6-luna', reasoning_effort: 'medium', max_completion_tokens: 27500 }, 'mit Nachdenken: Platz für Denk-Tokens');
    einstellen({ KI_MODELL_TEXT: 'gpt-9-a' }); ohneNone.add('gpt-9-a');
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.map(f => [f.reasoning_effort, f.max_completion_tokens])], [200, [['none', 2500], ['low', 27500]]], 'Modell ohne Denkstufe none');

    console.log('RS-Tutor: Störungen');
    einstellen();
    stoerungen.push({ status: 500 });
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.length], [200, 2], 'einmal gestört: zweiter Versuch klappt');
    stoerungen.push({ status: 503 }, { status: 503 });
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.daten.error, r.felder.length], [502, AUS, 2], 'zweimal gestört: verständlicher Text');
    stoerungen.push({ leer: true });
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.length], [200, 2], 'leere Antwort: noch einmal gefragt');
    stoerungen.push({ leer: true }, { leer: true });
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.daten.error], [502, AUS], 'zweimal leer: verständlicher Text');
    stoerungen.push({ haengt: true });
    const start = Date.now();
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.daten.error, Date.now() - start < 1000], [502, AUS, true], 'keine Antwort: verständlicher Text nach 30 s (im Test 0,3 s)');

    delete process.env.OPENAI_API_KEY;
    r = await rufe(chat, FRAGE);
    gleich([r.status, r.felder.length, /OPENAI/.test(r.daten.error)], [500, 0, false], 'Schlüssel fehlt in Netlify: kein technischer Text beim Schüler');
    process.env.OPENAI_API_KEY = 'sk-test';

    console.log('tts (ruft keine Seite mehr auf)');
    r = await rufe(vorlesen, { text: 'Hallo' });
    gleich([r.status, r.daten, tts.anfragen[0].model], [200, 'MP3', 'tts-1-hd'], 'bis zur Abschaltung wie bisher');
    tts.status = 404; tts.inhalt = '{"error":{"message":"geheimer Rohtext von OpenAI"}}';
    r = await rufe(vorlesen, { text: 'Hallo' });
    gleich([r.status, r.daten.error], [502, 'Die Vorlesestimme geht gerade nicht.'], 'nach der Abschaltung: Fehlertext statt kaputter MP3');

    console.log('Modellnamen nur an einer Stelle');
    fs.readdirSync(F, { recursive: true }).filter(d => /\.js$/.test(d) && !/kiModelle\.js$/.test(d)).forEach(d => {
        const zeile = fs.readFileSync(path.join(F, d), 'utf8').split('\n').findIndex(z => /["'`](gpt-|whisper|tts-1|o\d)/.test(z));
        gleich(zeile, -1, d + ' Zeile ' + (zeile + 1) + ' nennt ein Modell, das gehört nach _shared/kiModelle.js');
    });

    console.log(fehler ? fehler + ' Fehler' : 'Alles in Ordnung (' + geprueft + ' Prüfungen)');
    process.exit(fehler ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
