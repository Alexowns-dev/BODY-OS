import Screen from '../profil';

import { PushedContext } from '@/lib/navigation';

/** Ziele und Profil als Unterseite der Einstellungen (Zurück statt Schließen). */
export default function Pushed() {
  return (
    <PushedContext.Provider value>
      <Screen />
    </PushedContext.Provider>
  );
}
