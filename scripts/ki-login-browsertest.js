/* Klicktest des KI-Assistenten auf /rs-tutor (Playwright/Chromium) mit echter CORS-Prüfung durch den Browser:
 * Die veröffentlichte Seite wird von https://mediciq.webflow.io/rs-tutor (oder MQ_BASIS) geholt, also das
 * Chat-Embed genau so, wie Webflow es ausliefert. Der Browser öffnet sie unter ihrer echten Adresse, die –
 * wie die Netlify-Adresse ornate-chimera-b77016.netlify.app – per --host-resolver-rules auf einen lokalen
 * HTTPS-Server zeigt. Dort läuft der NEUE Funktionscode aus netlify/functions/chat.js. So macht der Browser
 * die CORS-Vorabanfrage (wegen des Authorization-Headers) wirklich selbst. Bewusst ohne page.route: sobald
 * Playwright Anfragen abfängt, beantwortet es CORS-Vorabanfragen selbst und der Browser prüft nichts.
 * Nachgebaut sind nur Memberstack (static.memberstack.com zeigt ebenfalls auf den lokalen Server, der Token
 * kommt aus window.__mqToken) und OpenAI.
 * Geprüft wird:
 * - angemeldet: Frage per Klick und per Enter senden, Antwort erscheint; der Browser fragt per Vorabanfrage,
 *   ob Authorization erlaubt ist; jede Frage geht genau einmal an die Funktion (der alte Chat-Code im
 *   Seiten-Footer schickt nichts doppelt) und trägt "Authorization: Bearer <Token>"
 * - Tageslimit: die nächste Frage zeigt die Limit-Meldung
 * - ohne Login: Hinweis "Bitte melde dich an", OpenAI wird nicht gefragt
 * - Übergang: mit der bisher veröffentlichten Funktion (CORS erlaubt nur Content-Type, kein Login) blockiert
 *   der Browser die Anfrage mit Token; das Embed fragt dann einmal ohne Token, die Antwort erscheint
 * Aufruf (Playwright 1.63.0 passend zu chromium-1243, openssl im PATH):
 *   NODE_PATH=<ordner>/node_modules node scripts/ki-login-browsertest.js
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const Module = require('module');
const { execFileSync } = require('child_process');

function playwright() {
    try { return require('playwright'); } catch (e) { /* global */ }
    const global = execFileSync('npm', ['root', '-g'], { shell: true }).toString().trim();
    return require(path.join(global, 'playwright'));
}

const QUELLE = (process.env.MQ_BASIS || 'https://mediciq.webflow.io').replace(/\/$/, '') + '/rs-tutor';
const SEITE = 'https://mediciq.webflow.io/rs-tutor';
const NETLIFY_HOST = 'ornate-chimera-b77016.netlify.app';
const MEMBERSTACK_HOST = 'static.memberstack.com';

let fehler = 0;
const pruefe = (bed, m) => { if (!bed) { fehler++; console.log('  FEHLER ' + m); } };

// Netlify-Funktion mit nachgebautem Memberstack (Token "t-<id>"), OpenAI und Blob-Speicher
process.env.OPENAI_API_KEY = 'sk-test';
process.env.KI_TAGESLIMIT_CHAT = '3';
const BLOBS = new Map();
const laden = Module._load;
Module._load = function (anfrage, ...rest) {
    if (anfrage === '@memberstack/admin') return { init: () => ({ verifyToken: async ({ token }) => { if (!token.startsWith('t-')) throw new Error('ungültig'); return { id: token.slice(2) }; } }) };
    if (anfrage === '@netlify/blobs') return { connectLambda: () => {}, getStore: () => ({
        get: async k => BLOBS.has(k) ? JSON.parse(BLOBS.get(k)) : null, setJSON: async (k, v) => { BLOBS.set(k, JSON.stringify(v)); } }) };
    return laden.call(this, anfrage, ...rest);
};
const openai = [];
const fetchEcht = global.fetch;
global.fetch = async (url, optionen) => {
    if (!String(url).startsWith('https://api.openai.com/')) return fetchEcht(url, optionen);
    openai.push(JSON.parse(optionen.body));
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Antwort vom **Test-Assistenten**.' } }] }) };
};
const chat = require(path.join(__dirname, '..', 'netlify', 'functions', 'chat')).handler;

// So verhält sich die bisher veröffentlichte Funktion (Stand 240c099): CORS erlaubt nur Content-Type, kein Login
async function alteFunktion({ httpMethod, headers }) {
    const h = { 'Access-Control-Allow-Origin': headers.origin, 'Access-Control-Allow-Methods': 'POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    if (httpMethod === 'OPTIONS') return { statusCode: 204, headers: h, body: '' };
    return { statusCode: 200, headers: h, body: JSON.stringify({ reply: 'Antwort der alten Funktion.' }) };
}

const MEMBERSTACK_STUB = `window.$memberstackDom = {
    getMemberCookie: async () => window.__mqToken || null,
    getCurrentMember: async () => ({ data: null }),
    getMemberJSON: async () => ({ data: {} }),
    updateMemberJSON: async () => ({}), updateMember: async () => ({}),
    onAuthChange: () => ({ unsubscribe() {} }), openModal: async () => ({})
};`;

// Lokaler HTTPS-Server für beide Adressen (selbst signiertes Zertifikat, der Browser ignoriert die Warnung)
const zustand = { funktion: chat, anfragen: [], vorab: [] };
async function server(seitenHtml) {
    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'mq-cors-'));
    const key = path.join(ordner, 'key.pem');
    const cert = path.join(ordner, 'cert.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
        '-subj', '/CN=mq-test', '-addext', 'subjectAltName=DNS:mediciq.webflow.io,DNS:' + NETLIFY_HOST + ',DNS:' + MEMBERSTACK_HOST], { stdio: 'ignore' });
    const s = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
        const host = String(req.headers.host || '').split(':')[0];
        if (host === 'mediciq.webflow.io' && req.url.startsWith('/rs-tutor')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(seitenHtml);
        }
        if (host === MEMBERSTACK_HOST) {
            res.writeHead(200, { 'Content-Type': 'text/javascript' });
            return res.end(MEMBERSTACK_STUB);
        }
        if (host !== NETLIFY_HOST || !req.url.startsWith('/.netlify/functions/chat')) { res.writeHead(404); return res.end(); }
        let body = '';
        req.on('data', d => { body += d; });
        req.on('end', async () => {
            if (req.method === 'OPTIONS') zustand.vorab.push(req.headers['access-control-request-headers'] || '');
            else zustand.anfragen.push({ authorization: req.headers.authorization || null, body: JSON.parse(body || '{}') });
            const r = await zustand.funktion({ httpMethod: req.method, headers: req.headers, body });
            res.writeHead(r.statusCode, r.headers);
            res.end(r.body);
        });
    });
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    return { port: s.address().port, schliessen: () => { s.close(); fs.rmSync(ordner, { recursive: true, force: true }); } };
}

async function neueSeite(browser, token, funktion = chat) {
    Object.assign(zustand, { funktion, anfragen: [], vorab: [] });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const seitenfehler = [];
    page.on('pageerror', e => seitenfehler.push(e.message));
    await page.addInitScript(t => { window.__mqToken = t; }, token);
    return { context, page, seitenfehler };
}

// Seite laden und den Cookie-Hinweis wie ein Nutzer mit "Ablehnen" schließen
async function oeffne(page) {
    await page.goto(SEITE, { waitUntil: 'load' });
    const ablehnen = page.locator('#cc-reject');
    try { await ablehnen.waitFor({ state: 'visible', timeout: 4000 }); await ablehnen.click(); } catch (e) { /* kein Hinweis */ }
}

// Frage stellen (per Klick oder Enter) und auf die nächste Antwort- oder Fehlerblase warten
async function fragen(page, frage, perEnter) {
    const vorher = await page.locator('#chat-messages .bubble.ai, #chat-messages .bubble.error').count();
    await page.fill('#chat-input', frage);
    if (perEnter) await page.press('#chat-input', 'Enter'); else await page.click('#chat-send');
    await page.waitForFunction(n => document.querySelectorAll('#chat-messages .bubble.ai, #chat-messages .bubble.error').length > n, vorher, { timeout: 15000 });
    await page.waitForTimeout(300); // falls doch eine zweite Anfrage käme
    const blase = page.locator('#chat-messages .bubble.ai, #chat-messages .bubble.error').last();
    return { text: (await blase.textContent()).trim(), fehler: /error/.test(await blase.getAttribute('class')) };
}

(async () => {
    const seitenHtml = await (await fetchEcht(QUELLE + '?t=' + Date.now())).text();
    pruefe(seitenHtml.includes('getMemberCookie'), 'die veröffentlichte Seite muss den Token holen (getMemberCookie)');
    const lokal = await server(seitenHtml);
    const regeln = ['mediciq.webflow.io', NETLIFY_HOST, MEMBERSTACK_HOST].map(h => 'MAP ' + h + ' 127.0.0.1:' + lokal.port).join(',');
    const browser = await playwright().chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--host-resolver-rules=' + regeln] });
    try {
        console.log('angemeldet');
        let { context, page, seitenfehler } = await neueSeite(browser, 't-mem_klick');
        await oeffne(page);
        let a = await fragen(page, 'Was ist ein Schock?');
        pruefe(!a.fehler && /Antwort vom Test-Assistenten/.test(a.text), 'Antwort muss erscheinen: ' + a.text);
        pruefe(zustand.vorab.some(v => /authorization/i.test(v)), 'der Browser muss per Vorabanfrage fragen, ob Authorization erlaubt ist: ' + zustand.vorab.join(' | '));
        pruefe(zustand.anfragen.length === 1, 'genau eine Anfrage pro Frage (Klick): ' + zustand.anfragen.length);
        pruefe(zustand.anfragen[0] && zustand.anfragen[0].authorization === 'Bearer t-mem_klick', 'Token muss mitgehen: ' + JSON.stringify(zustand.anfragen));
        pruefe(zustand.anfragen[0] && zustand.anfragen[0].body.message === 'Was ist ein Schock?', 'Frage muss ankommen');
        a = await fragen(page, 'Und ein Kollaps?', true);
        pruefe(!a.fehler && /Antwort vom Test-Assistenten/.test(a.text), 'Antwort per Enter muss erscheinen: ' + a.text);
        pruefe(zustand.anfragen.length === 2 && zustand.anfragen[1].authorization === 'Bearer t-mem_klick', 'genau eine Anfrage pro Frage (Enter): ' + zustand.anfragen.length);
        pruefe(await page.locator('#chat-messages .msg').count() === 0, 'der alte Chat-Code im Seiten-Footer darf nichts anzeigen');
        pruefe(openai.length === 2, 'OpenAI genau zweimal gefragt: ' + openai.length);
        pruefe(seitenfehler.length === 0, 'keine Skriptfehler auf der Seite: ' + seitenfehler.join(' | '));

        console.log('Tageslimit');
        a = await fragen(page, 'Dritte Frage');
        pruefe(!a.fehler, '3. Frage geht noch: ' + a.text);
        const vorLimit = openai.length;
        a = await fragen(page, 'Vierte Frage');
        pruefe(a.fehler && /heute schon 3 Fragen/.test(a.text), 'Limit-Meldung muss erscheinen: ' + a.text);
        pruefe(openai.length === vorLimit, 'nach dem Limit wird OpenAI nicht gefragt');
        await context.close();

        console.log('ohne Login');
        ({ context, page, seitenfehler } = await neueSeite(browser, null));
        await oeffne(page);
        const vorher = openai.length;
        a = await fragen(page, 'Was ist ein Schock?');
        pruefe(a.fehler && /Bitte melde dich an/.test(a.text), 'Hinweis zum Anmelden muss erscheinen: ' + a.text);
        pruefe(zustand.anfragen.length === 1 && zustand.anfragen[0].authorization === null, 'genau eine Anfrage ohne Token: ' + JSON.stringify(zustand.anfragen));
        pruefe(openai.length === vorher, 'ohne Login wird OpenAI nicht gefragt');
        pruefe(seitenfehler.length === 0, 'keine Skriptfehler auf der Seite: ' + seitenfehler.join(' | '));
        await context.close();

        console.log('Übergang: alte Funktion');
        ({ context, page, seitenfehler } = await neueSeite(browser, 't-mem_klick', alteFunktion));
        await oeffne(page);
        a = await fragen(page, 'Was ist ein Schock?');
        pruefe(!a.fehler && /Antwort der alten Funktion/.test(a.text), 'Antwort der alten Funktion muss erscheinen: ' + a.text);
        pruefe(zustand.vorab.some(v => /authorization/i.test(v)), 'erst wird mit Token gefragt (Vorabanfrage mit Authorization): ' + zustand.vorab.join(' | '));
        pruefe(zustand.anfragen.length === 1 && zustand.anfragen[0].authorization === null, 'bei der alten Funktion kommt genau eine Anfrage an, ohne Token: ' + JSON.stringify(zustand.anfragen));
        await context.close();
    } finally {
        await browser.close();
        lokal.schliessen();
    }
    console.log(fehler ? fehler + ' Fehler' : 'Alles in Ordnung');
    process.exit(fehler ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
