import Screen from '../erinnerungen';

import { PushedContext } from '@/lib/navigation';

/** Erinnerungen als Unterseite der Einstellungen (Zurück statt Schließen). */
export default function Pushed() {
  return (
    <PushedContext.Provider value>
      <Screen />
    </PushedContext.Provider>
  );
}
