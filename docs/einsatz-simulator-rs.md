# Einsatz-Simulator Rettungssanitäter

Der neue RS-Simulator liegt unter `public/einsatz/` und ist nach dem Deploy unter
`https://ornate-chimera-b77016.netlify.app/einsatz/` erreichbar. Der alte Fallbeispiel-Simulator
(`public/index.html`) liegt noch im Ordner, ist aber nicht mehr erreichbar: `netlify.toml` leitet `/`,
`/index.html` und jede unbekannte Adresse nach `/einsatz/` um (302, seit Runde 3 vom 23.12.2026).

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
| `public/einsatz/rea/` | **Reanimation als eigenes Fenster** und die Übungsseite „Reanimation üben“ (gemeinsam mit NotSan, siehe unten) |
| `public/einsatz/js/rs-rea.js` | Anschluss der Reanimation an den Einsatz: Lage hin, Ergebnis zurück |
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
  Entlastungspunktion, Analgesie) und der Patient stabilisiert sich. Bei 80 der 89 Einsätze ist er Pflicht, siehe
  „Wann der Notarzt Pflicht ist“.
- **Reanimation:** mit AED (Pads kleben, Analyse, Schock nur wenn empfohlen) in einem eigenen Fenster, siehe
  „Reanimation“. Kinder, Verletzte, Schwangere und Unterkühlte haben noch das bisherige Feld mit Herzdruckmassage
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

## Wann der Notarzt Pflicht ist

Pflicht bedeutet `naRequired: true` im Fall. Gezählt am 23.12.2026:

| Thema | Pflicht | Ohne Pflicht |
|---|---|---|
| Internistisch | 19 | 1: `rs_hypo_int_01` (je nach Lage) |
| Neurologisch | 15 | 5: `rs_tia_01`, `rs_tga_01`, `rs_psych_01`, `rs_psych_krampf`, `rs_ms_01` |
| Trauma | 24 | 1: `rs_commotio_01` |
| Pädiatrie | 19 | 1: `rs_misshandlung_01` |
| Geburt & Gyn | 3 | 1: `rs_gyn_04` |
| **Zusammen** | **80** | **9** |

- **Note:** Fehlt der Notarzt bei einem Pflicht-Einsatz, sind höchstens 67 % möglich, kommt der Ruf erst nach mehr als
  5 Minuten, höchstens 88 %. Ohne Pflicht kostet der Ruf nichts, in der Auswertung steht nur ein Hinweis.
- **Je nach Lage:** Steht `call_nef` in den `requiredActions` eines Einsatzes ohne Pflicht, ist der Notarzt einer von
  mehreren richtigen Wegen. Das gibt es bisher nur bei der Unterzuckerung im Supermarkt (Glukose in den Mund oder Notarzt).
- **Neu seit dem 23.12.2026 (von Daniel freigegeben):** Pflicht sind jetzt auch der Stromschlag in der Küche
  (`rs_strom_01`), der Fahrradsturz mit 10 Jahren (`rs_sht_kind_01`), die Migräne am Arbeitsplatz (`rs_migraene_01`) und
  der Bluthochdruck in der Arztpraxis (`rs_rr_01`). Beim Vorhofflimmern im Büro (`rs_vhf_01`) bleibt er Pflicht, das
  Valsalva-Manöver ist gestrichen. Die Psychose in der Fußgängerzone (`rs_psych_01`) bleibt ohne Pflicht: „Polizei
  dazurufen. Notarzt, wenn er sich nicht beruhigen lässt.“
- **Neu seit Runde 3 (23.12.2026, von Daniel freigegeben):** Pflicht sind auch die vier Einsätze mit starken Schmerzen
  Metallsplitter im Auge (`rs_auge_01`), Hundebiss (`rs_biss_01`), Grünholzbruch (`rs_gruenholz_01`) und
  Blinddarmentzündung beim Kind (`rs_appendizitis_kind`). Was der Notarzt laut `naText` tut, wirkt jetzt überall:
  Schmerz sinkt in Schmerzskala und OPQRST, das Stöhnen hört auf, der Blutdruck fällt langsam in etwa drei Minuten.
- **Beim Ändern:** `naRequired`, `fourS.support`, `lernziel`, `naText` und `naEffects` müssen zusammenpassen.

## Reanimation

Bricht ein Patient zusammen, öffnet `js/rs-rea.js` das Fenster aus `rea/`. Üben kann man es auch ohne Einsatz: Knopf
„Reanimation üben“ auf der Startseite (`rea/index.html`).

- **Dateien:** `rea/js`, `rea/*.css` und `rea/bilder` sind Kopien aus dem Repo `medicIQ-notsan-engine`, Ordner `rea/`.
  Dort ändern und dann hierher kopieren. Nur `rea/index.html` ist eine eigene Datei (RS, immer dunkel). Aufbau, Zeiten
  der Handgriffe und Belege stehen dort in `rea/README.md` und `rea/ZEITEN.md`.
- **Für RS:** AED statt Rhythmus lesen, keine Medikamente, Zugang und Infusion vorbereiten. Der Notarzt kommt im
  Fenster nach 4 Minuten, nicht nach 2,5, weil die Handgriffe dort so lange dauern wie in echt.
- **Ursachen:** Nur zehn Fälle nennen eine. Für 18 Einsätze steht sie in `URSACHEN` in `rs-rea.js`, übernommen vom
  gleichen Krankheitsbild im NotSan-Simulator.
- **Wer es bekommt:** 40 Einsätze. Die übrigen 49 (Kinder, Verletzte außer Stromunfall, Schwangere, unter 35 °C)
  behalten das bisherige Feld (`andereRegeln()`).
- **Bewertung:** eigener Bereich in der Auswertung, „geht besser“ kostet 10 Punkte, „üben“ 20. Vorzeitig beenden kostet 40 Punkte in jeder Teilnote A bis E (höchstens 67 %, wie ein nicht gerufener Notarzt), „noch offen“ nichts. „Noch einmal“ im Fenster
  ist Übung und zählt nicht.
- **Zurück zum alten Stand:** in `index.html` die vier Skriptzeilen `rea/js/…` und `js/rs-rea.js` herausnehmen. Zum
  Ausprobieren reicht `window.REA_TEST = { aus: true }` in der Konsole.
- **Prüfen:** `node scripts/rea-anschluss-pruefen.js`, `node scripts/rea-fenster-pruefen.js`, im Browser
  `node scripts/rea-browsertest.js`.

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

Der alte Fallbeispiel-Simulator liegt weiter im Ordner `public/`. Erreichbar ist er erst wieder, wenn in `netlify.toml`
die Umleitungen von `/` und `/index.html` herausgenommen sind.
Seine Fälle (`netlify/functions/case-new.js`) haben noch die alten Notarzt-Regeln. Angeglichen sind dort nur acht
Lernziele zu Schmerztherapie und Medikamenten.
Danach zum Zurückstellen im Code-Embed der Webflow-Seite `/fallbeispiele` wieder diesen Code eintragen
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
Den Link vor dem Öffnen kopieren: Nach dem Start verschwindet die Fallnummer aus der Adresse, damit „Neuen Einsatz
starten“ auch wirklich einen anderen bringt. Auf der Webseite selbst (`/fallbeispiele?fall=…`) bleibt sie stehen.

`fourS.safety` und `fourS.support` sind auch die richtigen Antworten in der Übergabe (Schritt T), die falschen kommen aus
anderen Fällen. Gleiches deshalb immer im gleichen Wortlaut schreiben (`Keine Gefahr erkennbar.`), sonst stehen zwei
richtige Antworten zur Wahl.

Den Hintergrund wählt `sceneCategory`, das Bild dazu steht in `SCENE_BACKGROUNDS` in `js/rs-actions.js`, der Boden für die
Reanimation in `BODEN` in `js/rs-rea.js`. Neu seit dem 23.12.2026 ist `supermarkt` (`assets/hintergrund-supermarkt.webp`)
bei der Unterzuckerung und beim Krampfanfall (`rs_hypo_int_01`, `rs_krampf_01`). Die Übungskarte „Zusammenbruch an der
Kasse“ nimmt den Ausschnitt `rea/bilder/ort-supermarkt.webp`.

Welche Figur ein Fall zeigt, steht in `js/rs-figuren.js` (optional Feld `figur` im Fall, sonst nach Geschlecht und
Alter). Die Bilder gehören nach `public/einsatz/assets/` (`patient-frau.webp`, `patient-schwangere.webp`,
`patient-schwangere-oben.webp`/`-unten.webp`, `patient-seniorin.webp`, `patient-senior.webp`, `kind-saeugling.webp`,
`kind-kleinkind.webp`, `kind-schulkind.webp`); solange eine Datei fehlt, bleibt das bisherige Bild.

Kinder-Fälle zeigen eine eigene Kinder-Illustration; die Ebenen (Sauerstoffmaske, Schienen …)
gibt es bisher nur für den Erwachsenen-Körper. Die Maßnahmen erscheinen bei Kindern daher nur in
der Patientenakte.
