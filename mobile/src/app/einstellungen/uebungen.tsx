import Screen from '../uebungen';

import { PushedContext } from '@/lib/navigation';

/** Übungskatalog als Unterseite der Einstellungen (Zurück statt Schließen). */
export default function Pushed() {
  return (
    <PushedContext.Provider value>
      <Screen />
    </PushedContext.Provider>
  );
}
