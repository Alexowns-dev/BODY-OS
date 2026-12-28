# BODY OS – App

Der Code der iPhone-App (Expo SDK 58, React Native, TypeScript). Überblick, Screenshots und Einrichtung stehen in der [README im Hauptordner](../README.md), Konzept und Entscheidungen in [PROJEKT.md](../PROJEKT.md).

```bash
npm install
npm run web        # Vorschau im Browser
npm test           # Tests
npm run typecheck  # Typprüfung
npm run lint       # Codeprüfung
```

Regeln für Änderungen: bestehende Datenbank-Migrationen nie ändern, nur neue anhängen. Neue Pakete mit `npx expo install` hinzufügen.
