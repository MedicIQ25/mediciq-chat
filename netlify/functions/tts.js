// netlify/functions/tts.js
const https = require('https');
const { kiHeaders, kiPruefen } = require('./_shared/kiSchutz');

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
                resolve({
                    statusCode: 200,
                    headers: audioHeaders,
                    body: buffer.toString('base64'),
                    isBase64Encoded: true
                });
            });
        });

        req.on('error', (e) => {
            resolve({ statusCode: 500, headers, body: JSON.stringify({ error: e.message }) });
        });

        // Wir nutzen das Modell "tts-1" (High Speed) statt "tts-1-hd" (High Quality, aber langsam)
        req.write(JSON.stringify({
            model: "tts-1-hd",
            input: text,
            voice: selectedVoice,
            speed: 1.05 // Ein Hauch schneller (5%) wirkt oft natürlicher und spart Zeit
        }));
        req.end();
    });

  } catch (error) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: error.message }) };
  }
};
