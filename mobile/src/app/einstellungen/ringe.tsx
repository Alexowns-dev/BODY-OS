import Screen from '../ringe';

import { PushedContext } from '@/lib/navigation';

/** Ringe als Unterseite der Einstellungen (Zurück statt Schließen). */
export default function Pushed() {
  return (
    <PushedContext.Provider value>
      <Screen />
    </PushedContext.Provider>
  );
}
