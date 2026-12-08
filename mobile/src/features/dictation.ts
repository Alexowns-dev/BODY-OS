import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';

/**
 * Diktieren per Mikrofon-Knopf: Apples Spracherkennung, nur auf dem iPhone (keine Audiodaten ins Netz).
 * Ist Deutsch auf dem Gerät nicht verfügbar, sagt die App das, statt heimlich auf Apples Server auszuweichen.
 * Der Text landet nur im Eingabefeld – gesendet wird erst, wenn du auf Senden tippst.
 */

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Mikrofon oder Spracherkennung ist nicht erlaubt – in den iPhone-Einstellungen unter BODY OS freigeben.',
  'language-not-supported': 'Deutsch lässt sich hier nicht auf dem Gerät erkennen – nutze das Mikrofon der Tastatur.',
  'service-not-allowed': 'Die Spracherkennung ist gerade nicht verfügbar – nutze das Mikrofon der Tastatur.',
  'audio-capture': 'Das Mikrofon ist gerade nicht verfügbar.',
  busy: 'Das Mikrofon ist gerade belegt.',
};

export type Dictation = {
  listening: boolean;
  /** Kurzer Hinweis, wenn etwas nicht geklappt hat (sonst null). */
  error: string | null;
  toggle: () => void;
  /** Sofort aufhören und Rest verwerfen (z. B. beim Senden). */
  cancel: () => void;
};

/** `base` = Text, der schon im Feld steht; Diktat wird angehängt. `onText` bekommt immer den ganzen neuen Feldinhalt. */
export function useDictation(base: string, onText: (text: string) => void): Dictation {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = useRef('');
  const committed = useRef('');

  const compose = (live: string) => [start.current, committed.current, live].map((s) => s.trim()).filter(Boolean).join(' ');

  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('result', (e) => {
    const text = e.results[0]?.transcript ?? '';
    if (e.isFinal) {
      committed.current = [committed.current, text].map((s) => s.trim()).filter(Boolean).join(' ');
      onText(compose(''));
    } else {
      onText(compose(text));
    }
  });
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false);
    if (e.error === 'aborted' || e.error === 'no-speech') return;
    setError(MESSAGES[e.error] ?? 'Diktieren hat nicht geklappt.');
  });

  // Beim Verlassen des Chats nicht weiter zuhören.
  useEffect(() => () => ExpoSpeechRecognitionModule.abort(), []);

  async function begin() {
    setError(null);
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setError(MESSAGES['not-allowed']);
        return;
      }
      start.current = base;
      committed.current = '';
      ExpoSpeechRecognitionModule.start({
        lang: 'de-DE',
        interimResults: true,
        continuous: true,
        requiresOnDeviceRecognition: true,
        addsPunctuation: true,
        iosTaskHint: 'dictation',
      });
    } catch {
      setError('Diktieren hat nicht geklappt.');
    }
  }

  const stop = () => {
    if (listening) ExpoSpeechRecognitionModule.stop();
  };

  return {
    listening,
    error,
    toggle: () => (listening ? stop() : void begin()),
    cancel: () => {
      if (listening) ExpoSpeechRecognitionModule.abort();
    },
  };
}
