// netlify/functions/tts.js
const https = require('https');
const { kiHeaders, kiPruefen } = require('./_shared/kiSchutz');
const { stimmeModell } = require('./_shared/kiModelle');

exports.handler = async (event) => {
  // CORS nur für die medicIQ-Seiten; Fehler kommen als JSON, die Sprachausgabe als MP3
  const headers = kiHeaders(event);
  const audioHeaders = Object.assign({}, headers, { "Content-Type": "audio/mpeg" });

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  // Nur angemeldete Mitglieder (Memberstack-Token im Authorization-Header), mit Tageslimit.
  // Der alte Fallbeispiel-Simulator (public/app.js) sendet keinen Token – sein Vorlese-Knopf bleibt dann still.
  const sperre = await kiPruefen(event, headers, 'tts');
  if (sperre) return sperre;

  try {
    // Hier lesen wir jetzt auch die "voice" (Stimme) aus, die die App schickt
    const anfrage = JSON.parse(event.body || '{}');
    // gekürzt, damit niemand riesige Texte auf unsere Kosten vorlesen lässt
    const text = String(anfrage.text || '').trim().slice(0, 1500);

    if (!text) return { statusCode: 400, headers, body: JSON.stringify({ error: "Text fehlt" }) };

    // Standard-Fallback, falls keine Stimme gewählt wurde
    const selectedVoice = String(anfrage.voice || "onyx").slice(0, 20);
    const apiKey = process.env.OPENAI_API_KEY;

    return new Promise((resolve, reject) => {
        const req = https.request('https://api.openai.com/v1/audio/speech', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            }
        }, (res) => {
            const chunks = [];
            res.on('data', d => chunks.push(d));
            res.on('end', () => {
                const buffer = Buffer.concat(chunks);
                // Fehler von OpenAI (z. B. Modell abgeschaltet) nicht als MP3 weitergeben
                if (res.statusCode >= 400) {
                    console.error('OpenAI-Fehler in tts:', res.statusCode, buffer.toString('utf8').slice(0, 300));
                    resolve({ statusCode: 502, headers, body: JSON.stringify({ error: 'Die Vorlesestimme geht gerade nicht.' }) });
                    return;
                }
                resolve({
                    statusCode: 200,
                    headers: audioHeaders,
                    body: buffer.toString('base64'),
                    isBase64Encoded: true
                });
            });
        });

        req.on('error', (e) => {
            console.error('Fehler in tts:', e.message);
            resolve({ statusCode: 500, headers, body: JSON.stringify({ error: 'Die Vorlesestimme geht gerade nicht.' }) });
        });

        // Der Modellname steht in _shared/kiModelle.js
        req.write(JSON.stringify({
            model: stimmeModell(),
            input: text,
            voice: selectedVoice,
            speed: 1.05 // Ein Hauch schneller (5%) wirkt oft natürlicher und spart Zeit
        }));
        req.end();
    });

  } catch (error) {
    console.error('Fehler in tts:', error.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Die Vorlesestimme geht gerade nicht.' }) };
  }
};
