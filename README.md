<p align="center">
  <img src="docs/bilder/titel.png" alt="BODY OS – Training, Ernährung, Gewicht und Schlaf in einer App" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Plattform-iOS-0A0C0B?logo=apple&logoColor=white" alt="Plattform: iOS">
  <img src="https://img.shields.io/badge/Expo-SDK%2058-0A0C0B?logo=expo&logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/React%20Native-0.88-0A0C0B?logo=react&logoColor=61DAFB" alt="React Native 0.88">
  <img src="https://img.shields.io/badge/TypeScript-6-0A0C0B?logo=typescript&logoColor=3178C6" alt="TypeScript 6">
</p>

BODY OS ist eine deutschsprachige iPhone-App, die Training, Ernährung, Gewicht und Schlaf an einem Ort zusammenführt. Alle Daten liegen lokal auf dem Gerät: kein Konto, kein eigener Server, kein Tracking. Der KI-Coach ist optional und läuft mit einem eigenen Anthropic-Schlüssel.

## Einblicke

<table>
  <tr>
    <td align="center"><img src="docs/bilder/heute.png" alt="Heute: Tagesringe, nächste Einheit, Gewicht und Erholung" width="170"><br><b>Heute</b></td>
    <td align="center"><img src="docs/bilder/training.png" alt="Training: nächste Einheit, Plan und Verlauf" width="170"><br><b>Training</b></td>
    <td align="center"><img src="docs/bilder/essen.png" alt="Essen: Kalorien, Makros und Mahlzeiten" width="170"><br><b>Essen</b></td>
    <td align="center"><img src="docs/bilder/fortschritt.png" alt="Fortschritt: Gewichtstrend und Kraft" width="170"><br><b>Fortschritt</b></td>
    <td align="center"><img src="docs/bilder/schlaf.png" alt="Schlaf: Zeiten, Verlauf und Phasen" width="170"><br><b>Schlaf</b></td>
  </tr>
</table>

<sub>Aufgenommen in der Browser-Vorschau mit erfundenen Demo-Daten.</sub>

## Funktionen

| Bereich | Was die App kann |
|---|---|
| **Heute** | Tagesringe mit frei wählbaren Kennzahlen, acht Designs, Karten zum Anordnen |
| **Training** | Sechs Planvorlagen und eigene Pläne, 77 Übungen, Vorschläge für das nächste Gewicht, Bestleistungen, Pausentimer mit Live Activity |
| **Essen** | Über 7.000 Lebensmittel offline, Suche in Open Food Facts, Barcode-Scan, Nährwert-Etikett per Foto, Supplements |
| **Fortschritt** | Geglätteter Gewichtstrend, Tempo pro Woche, voraussichtlicher Zielzeitraum, Kraftentwicklung |
| **Erholung** | Schlaf, Einschlaf- und Aufwachzeit, Schritte, Ruhepuls und HRV aus Apple Health |
| **Coach** | Chat mit Claude auf Basis der freigegebenen Daten, Gedächtnis, Wochen-Check-in, Vorschläge erst nach Bestätigung, Monatslimit für die Kosten |
| **Daten** | Sicherung und Wiederherstellung als Datei, CSV-Export |

## Datenschutz

- **Lokal:** Profil, Gewicht, Training, Essen, Schlaf und Coach-Gespräche liegen in einer SQLite-Datenbank auf dem iPhone.
- **KI-Coach:** Nur mit eigenem Schlüssel. Dann gehen Nachrichten, Nährwert-Fotos, Suchbegriffe für KI-Schätzungen und die freigegebenen Daten direkt an Anthropic.
- **Schlüssel:** Er liegt im iOS-Schlüsselbund und gehört weder zum Code noch zur Sicherung.
- **Lebensmittelsuche:** An Open Food Facts gehen nur Suchbegriff oder Barcode.

> BODY OS ersetzt keine ärztliche Beratung. Kalorien, Ziele und Vorschläge sind Schätzungen.

## Technik

| Baustein | Einsatz |
|---|---|
| Expo SDK 58, React Native 0.88, React 19 | App und Build |
| TypeScript 6, Expo Router, React Compiler | Sprache, Navigation, Optimierung |
| expo-sqlite | Lokale Datenbank mit versionierten Migrationen |
| Reanimated 4, react-native-svg | Animationen, Ringe und Diagramme |
| react-native-healthkit | Apple Health |
| Anthropic Messages API | KI-Coach |
| EAS Build und EAS Update | TestFlight und Updates übers Internet |

```text
mobile/
├── src/
│   ├── app/          Bildschirme (Expo Router)
│   ├── components/   Oberfläche: Bausteine, Karten, Diagramme
│   ├── domain/       Rechenlogik ohne Oberfläche, mit Tests
│   ├── db/           SQLite: Migrationen und Abfragen
│   ├── features/     Coach, Apple Health, Erinnerungen, Einstellungen
│   ├── lib/          Hilfsfunktionen
│   └── theme/        Farben, Schriften, Abstände
├── assets/           Symbol und Startbild
└── scripts/          Import der Lebensmitteldaten, Symbol
docs/bilder/          Titelbild und Screenshots
PROJEKT.md            Konzept, Architektur, Entscheidungen, Fortschritt
```

## Loslegen

Voraussetzung ist eine aktuelle Version von [Node.js](https://nodejs.org).

```bash
git clone https://github.com/Alexowns-dev/BODY-OS.git
cd BODY-OS/mobile
npm install
npm run web
```

`npm run web` öffnet die Vorschau im Browser. Apple Health, Live Activity und Diktat brauchen den eigenen iOS-Build; der Weg dorthin steht in [PROJEKT.md](PROJEKT.md).

| Befehl (in `mobile/`) | Zweck |
|---|---|
| `npm start` | Entwicklungsserver |
| `npm test` | Tests für Rechenlogik und Datenbank |
| `npm run typecheck` | Typprüfung |
| `npm run lint` | Codeprüfung |

## Quellen

- **Bundeslebensmittelschlüssel (BLS) 4.0**, Max Rubner-Institut (2025), [DOI 10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Geändert: Kernwerte übernommen und gerundet, Säuglings- und Beikost ausgelassen, Getränke in ml.
- **[Open Food Facts](https://openfoodfacts.org)**, Open Database License (ODbL).
- **Bricolage Grotesque** und **DM Sans**, SIL Open Font License 1.1.

## Status

Privates Projekt in aktiver Entwicklung, Version 0.1.0, verteilt über TestFlight. Der Code steht unter keiner freien Lizenz; alle Rechte vorbehalten.
