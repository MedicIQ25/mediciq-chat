// netlify/functions/chat.js – KI-Assistent für Rettungssanitäter (Webflow-Seite /rs-tutor)
const { kiHeaders, kiPruefen } = require('./_shared/kiSchutz');

const SYSTEM_PROMPT = 'Du bist ein digitaler Tutor für Rettungssanitäter in Ausbildung,Deine Aufgaben: Anatomie, Physiologie, Notfallmedizin und Fallbeispiele erklären, praxisnah darstellen und interaktiv abfragen.Regeln Sprache: Immer Deutsch, leicht verständlich, sachlich. Niveau: Rettungssanitäter in Ausbildung, kein Arztwissen. Struktur: Wichtige Begriffe fett markieren. Klare Listen und Aufzählungen verwenden. Keine Platzhalter (z. B. „null“, „keine Angabe“). Wenn ein Punkt nicht relevant ist → Überschrift komplett weglassen. Quellen: Wenn gefragt → „Dieses Wissen basiert auf anerkannten rettungsdienstlichen Ausbildungsinhalten und Standardliteratur, angepasst für Rettungssanitäter.“ (Keine konkreten Bücher/Dokumente nennen.) Medizinische Inhalte Anatomie/Physiologie: Immer strukturiert → Definition, Aufbau, Funktion, klinische Relevanz. Fallbeispiele: Immer mit X-ABCDE-Schema analysieren. X – Exsanguination (lebensbedrohliche Blutung stillen) A – Airway (Atemweg sichern) B – Breathing (Atmung prüfen/unterstützen) C – Circulation (Kreislauf stabilisieren) D – Disability (Neurologische Funktion/Bewusstsein) E – Exposure (Entkleiden, Untersuchung, Wärmeerhalt) Nur relevante Punkte nennen, keine leeren Überschriften. Abschluss jeder Antwort Red Flags: Wichtige Warnzeichen akuter Lebensgefahr. Merksatz: Kurz, prägnant, einprägsam. Verständnisfrage: Eine konkrete Lernkontrollfrage stellen.';

exports.handler = async function (event) {
  // 1) CORS-Header: nur die medicIQ-Seiten (www.mediciq.de, mediciq.de, mediciq.webflow.io)
  const baseHeaders = kiHeaders(event);

  // 2) Preflight (OPTIONS)
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: baseHeaders, body: '' };
  }

  // 3) Nur POST-Anfragen zulassen
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: baseHeaders, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  // 4) Nur angemeldete Mitglieder (Memberstack-Token im Authorization-Header), mit Tageslimit.
  // Den Token sendet das Chat-Embed auf der Webflow-Seite /rs-tutor.
  const sperre = await kiPruefen(event, baseHeaders, 'chat');
  if (sperre) return sperre;

  try {
    // 5) Request-Body prüfen (gekürzt, damit niemand riesige Texte auf unsere Kosten schickt)
    const anfrage = JSON.parse(event.body || '{}');
    const message = String(anfrage.message || '').trim().slice(0, 2000);
    if (!message) {
      return { statusCode: 400, headers: baseHeaders, body: JSON.stringify({ error: 'message fehlt' }) };
    }

    // 6) API-Key laden
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return { statusCode: 500, headers: baseHeaders, body: JSON.stringify({ error: 'OPENAI_API_KEY fehlt' }) };
    }

    // 7) OpenAI-Request
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: message },
        ],
        temperature: 0.4,
      }),
    });

    // Fehler von OpenAI nur ins Netlify-Log, die Seite bekommt eine verständliche Meldung
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      console.error('OpenAI-Fehler in chat:', resp.status, txt);
      return { statusCode: 502, headers: baseHeaders, body: JSON.stringify({ error: 'Der KI-Assistent ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.' }) };
    }

    const data = await resp.json();
    const reply = data?.choices?.[0]?.message?.content || 'Keine Antwort erhalten.';
    return { statusCode: 200, headers: baseHeaders, body: JSON.stringify({ reply }) };

  } catch (error) {
    console.error('Fehler in chat:', error);
    return { statusCode: 500, headers: baseHeaders, body: JSON.stringify({ error: 'Entschuldigung, da ist etwas schiefgelaufen. Bitte versuche es gleich noch einmal.' }) };
  }
};
