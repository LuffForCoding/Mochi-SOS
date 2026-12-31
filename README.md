# Mochi SOS

Web-App (PWA) für tierärztliche Notfälle: Kliniken, Praxen und Notdienste in der Nähe, mit Anruf und Route.
Reines HTML, CSS und JavaScript, ohne Build-Schritt, Konto oder API-Schlüssel.

## Dateien

- `kontakte.json`: von Hand geprüfte Notfallkontakte mit Quelle und Prüfdatum
- `logik.js`: Suchen, Zusammenführen, Sortieren (ohne Browser, daher testbar und wiederverwendbar)
- `app.js`, `index.html`, `style.css`: Oberfläche
- `sw.js`: speichert die App für den Start ohne Internet

## Ändern

1. Datei ändern.
2. `node tools/version.mjs` ausführen. Ohne neue Version zeigt das Handy weiter den alten Stand.
3. `node --test tests/*.test.mjs`

Das Handy lädt eine neue Version im Hintergrund und zeigt sie beim nächsten Start.

## Datenschutz

Dieses Repository und die Seite sind öffentlich. Keine privaten Adressen, Telefonnummern oder Patientendaten eintragen.
Eigene Kontakte, der letzte Standort und Suchergebnisse liegen nur im Browser des Handys.
Für die Suche geht der auf etwa 1 km gerundete Standort an einen Overpass-Server, eine eingegebene Ortssuche an Nominatim.

## Daten

Tierarztdaten: © OpenStreetMap-Mitwirkende, ODbL 1.0, https://www.openstreetmap.org/copyright
