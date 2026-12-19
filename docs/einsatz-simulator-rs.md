# Einsatz-Simulator Rettungssanitäter

Der neue RS-Simulator liegt unter `public/einsatz/` und ist nach dem Deploy unter
`https://ornate-chimera-b77016.netlify.app/einsatz/` erreichbar. Der bisherige Fallbeispiel-Simulator
(`public/index.html`) bleibt unverändert unter `/` erreichbar, bis du in Webflow umstellst.

## Verhältnis zum NotSan-Simulator

Der RS-Simulator ist eine **eigenständige Kopie** der Einsatz-Engine des Notfallsanitäter-Simulators
(Repo `medicIQ-notsan-engine`). Im NotSan-Repo wurde **nichts** geändert. Bilder und Töne liegen als
eigene, komprimierte Kopien in `public/einsatz/assets/` (WebP statt PNG: ca. 2 MB statt 337 MB).
Änderungen am RS-Simulator wirken sich deshalb nie auf den NotSan-Simulator aus – und umgekehrt.

## Dateien

| Datei | Inhalt |
|---|---|
| `public/einsatz/index.html` | Seite: Patient, Monitor, Patientenakte, Maßnahmen-Tabs, Untersuchungsfenster |
| `public/einsatz/style.css` | Optik (wie NotSan) plus Smartphone-Layout |
| `public/einsatz/handy.css` | Handy-Ansicht unter 740 px (C5, Dez. 2026): Monitor oben fest, Reiter unten, Fenster als Blatt von unten, quer „Bitte hochkant halten“ |
| `public/einsatz/js/handy.js` | Reiter unten (Patient · Maßnahmen · Akte · Übergabe), Streifen mit dem letzten Akteneintrag, Zähler ungelesener Einträge |
| `public/einsatz/js/ton.js` | Töne am iPhone/iPad: Lautstärken werden eingehalten, Monitorton auch bei Lautlos-Schalter (`?ton=ios` stellt das am PC nach) |
| `public/einsatz/js/geburt-fenster.js` | Geburtsfenster (gemeinsames Modul mit NotSan, dort `js/geburt-fenster.js`) |
| `webflow/fallbeispiele-simulator.html` | Kopie des Code-Embeds auf der Webflow-Seite `/fallbeispiele` |
| `public/einsatz/js/rs-actions.js` | **Maßnahmenkatalog** (nur RS-Kompetenz) und Konstanten |
| `public/einsatz/js/rs-cases.js` | **89 Fälle** (Internistisch 20, Neurologisch 20, Trauma 25, Pädiatrie 20, Geburt & Gyn 4) |
| `public/einsatz/js/rs-engine.js` | Ablauf, Vitalwerte-Verlauf, Notarzt, AED-Reanimation, Bewertung, SINNHAFT |
| `public/einsatz/js/rs-figuren.js` | Patientenfiguren (Frau, Schwangere, Seniorin/Senior, Säugling, Kleinkind, Schulkind) – fehlt ein Bild, bleibt das bisherige |
| `public/einsatz/js/rs-geburt.js` | Thema „Geburt & Gyn“: Geburtsverlauf, Neugeborenes, Eklampsie, Linksseitenlage, Bewertung |
| `public/einsatz/js/rs-ui.js` | Monitor-Kurven, Töne, interaktive Untersuchungen, PDF-Protokoll |
| `public/einsatz/rs-result-handler.js` | Speichert Ergebnisse in Memberstack (für die Webflow-Seite) |

## Was ist anders als beim NotSan-Simulator?

- **Maßnahmen:** keine Medikamente, kein i.v./i.o., keine Intubation/SGA, kein CPAP, keine
  Thoraxentlastung. Dafür RS-Maßnahmen wie Notarzt-/Feuerwehr-/Polizei-Nachforderung,
  Schutzausrüstung, Esmarch, Rückenschläge/Heimlich, Zum-Husten-Ermutigen, Chest Seal,
  Atemtechnik, kalte Luft (Pseudokrupp), Puls tasten, RR beidseits, EKG-Monitoring,
  12-Kanal-EKG schreiben & übermitteln, Zugang/Infusion **für den NA vorbereiten**, Glukose oral
  (nur wach & schluckfähig), Meningismus, qSOFA, Kühlen, Spülen, Augen abdecken, Amputat sichern,
  Polstern in vorgefundener Stellung, Helmabnahme u.a.
- **Notarzt:** Die Nachforderung ist ein zentraler Bewertungspunkt. Nach ca. 2,5 Minuten trifft der
  Notarzt ein, übernimmt fallabhängig die ärztliche Therapie (z.B. Glukose i.v., Naloxon,
  Entlastungspunktion, Analgesie) und der Patient stabilisiert sich.
- **Reanimation:** mit AED (Pads kleben, Analyse, Schock nur wenn empfohlen), Herzdruckmassage
  und Beatmung selbst oder durch den Helfer; bei Kindern Hinweis auf 5 initiale Beatmungen/15:2.
- **Pädiatrie** als eigene Kategorie.
- **Automatische Pause** (C5): Anruf, App-Wechsel oder Sperrbildschirm halten den Einsatz an – Uhr,
  Notarzt-Anfahrt, RR-Abstand, REA- und Geburtszeiten laufen erst weiter, wenn die Seite wieder sichtbar ist.
- **Geburt & Gyn** als eigene Kategorie mit eigenem Tab „🤱 Geburt“ (Notgeburt, Eklampsie, Blutung in der
  Spätschwangerschaft, Vena-cava-Kompressionssyndrom). Die Maßnahmen dieses Themas (`onlyFor: 'gyn'`) erscheinen
  in den übrigen Fällen nicht und werden dort nicht gewertet.
- **Bewertung:** xABCDE-Teilnoten wie beim NotSan-Simulator, dazu fallentscheidende RS-Maßnahmen
  und Kontraindikationen je Fall, Verdachtsdiagnose, Zielklinik und Notarzt-Indikation.
  Die Auswertung zeigt zusätzlich die **Musterlösung** des Falls.

## Einbau in Webflow

1. Branch mergen und von Netlify deployen lassen.
2. Auf der Webflow-Seite `/fallbeispiele` (RS) den Code des Code-Embeds mit dem iFrame `mq-rs-iframe` durch den
   Inhalt von `webflow/fallbeispiele-simulator.html` ersetzen und die Seite veröffentlichen. Das Embed dahinter
   („Jetzt üben“, setzt `?fall=`) bleibt unverändert.
   Am Handy (unter 740 px) füllt der Simulator genau den Platz zwischen Kopfleiste und unterem Rand bzw.
   Testzugang-Leiste; Fußbereich und Cookie-Knopf sind auf dieser Seite am Handy ausgeblendet, die Seite
   selbst rollt nicht. Ab 740 px bleibt alles wie vorher.

3. `rs-result-handler.js` akzeptiert Ergebnisse von `https://ornate-chimera-b77016.netlify.app`
   und aus jedem eingebetteten `/einsatz/`-iFrame der Seite.

### Zurück zum alten Simulator

Der alte Fallbeispiel-Simulator bleibt unter `https://ornate-chimera-b77016.netlify.app/` erhalten.
Zum Zurückstellen im Code-Embed der Webflow-Seite `/fallbeispiele` wieder diesen Code eintragen
und die Seite veröffentlichen:

```html
<iframe 
  id="ekgFrame"
  src="https://ornate-chimera-b77016.netlify.app?v=3" 
  style="width: 100%; border:none; min-height:800px; transition: height 0.3s;" 
  scrolling="no">
</iframe>

<script>
  window.addEventListener('message', function(e) {
    if (e.data.type === 'setHeight') {
      const frame = document.getElementById('ekgFrame');
      if(frame) frame.style.height = e.data.height + 'px';
    }
  }, false);
</script>
```

## Ergebnisse im Dashboard

Nach jedem Einsatz sendet der Simulator `postMessage({ typ: 'RS_SIMULATOR_ERGEBNIS', ergebnisse })`
an die Webflow-Seite. `rs-result-handler.js` speichert das im Member-JSON unter **`simulatorRS`**
(eigener Schlüssel, die NotSan-Daten unter `simulator` bleiben unberührt):
`faelle`, Prozentwerte `x`–`e` und `gesamt` (letzte 100), `verlauf` (letzte 50 Einsätze mit Fall,
Diagnose, Ergebnis, Dauer) und `fehlerLog` (letzte 5).

Das RS-Dashboard (`/dashboard`) zeigt die Werte so an:

- `public/einsatz/rs-dashboard.js` setzt oben in die Hauptspalte das Panel **„Einsatz-Simulator“**:
  Anzahl Einsätze, Ø Ergebnis, bestanden (ab 50 %), xABCDE-Balken mit größter Baustelle, die letzten
  5 Einsätze und die zuletzt häufigsten Fehler. Eingebunden im Dashboard-Code-Embed (der mit
  `#mq-dashboard`) ganz unten per
  `<script src="https://ornate-chimera-b77016.netlify.app/einsatz/rs-dashboard.js" defer></script>`.
- Im selben Embed zählen „Fälle gelöst (Praxis)“, der KI-Aktionsplan (Praxis), die Prüfungsreife und
  das Abzeichen „Retter“ jetzt die Einsätze aus `simulatorRS` zusammen mit den alten Fällen (`cases`).

## Fälle bearbeiten

Alle Fälle stehen lesbar in `public/einsatz/js/rs-cases.js` (Kopfkommentar erklärt die Felder).
Direktstart eines bestimmten Falls zum Testen oder für den Unterricht:
`https://ornate-chimera-b77016.netlify.app/einsatz/?fall=rs_stroke_01`

Welche Figur ein Fall zeigt, steht in `js/rs-figuren.js` (optional Feld `figur` im Fall, sonst nach Geschlecht und
Alter). Die Bilder gehören nach `public/einsatz/assets/` (`patient-frau.webp`, `patient-schwangere.webp`,
`patient-schwangere-oben.webp`/`-unten.webp`, `patient-seniorin.webp`, `patient-senior.webp`, `kind-saeugling.webp`,
`kind-kleinkind.webp`, `kind-schulkind.webp`); solange eine Datei fehlt, bleibt das bisherige Bild.

Kinder-Fälle zeigen eine eigene Kinder-Illustration; die Ebenen (Sauerstoffmaske, Schienen …)
gibt es bisher nur für den Erwachsenen-Körper. Die Maßnahmen erscheinen bei Kindern daher nur in
der Patientenakte.
