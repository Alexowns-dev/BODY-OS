import Screen from '../daten';

import { PushedContext } from '@/lib/navigation';

/** Daten & Sicherung als Unterseite der Einstellungen (Zurück statt Schließen). */
export default function Pushed() {
  return (
    <PushedContext.Provider value>
      <Screen />
    </PushedContext.Provider>
  );
}
