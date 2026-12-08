import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { bold, font, foregroundStyle, monospacedDigit, padding, tint } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivity } from 'expo-widgets';

/**
 * Pausentimer auf dem Sperrbildschirm und in der Dynamic Island (Live Activity).
 * Der Countdown und der Balken laufen vom System selbst – die App muss dafür nicht laufen.
 * Ist die Pause vorbei, zeigt die Aktivität „Weiter“ statt 0:00 (über das Stale-Datum).
 */
type Props = { startMs: number; endMs: number; label: string | null };

const RestActivity = createLiveActivity<Props>('BodyOsRest', (props, env) => {
  'widget';
  // Hier gilt nur, was in der Funktion steht – das System führt sie getrennt von der App aus.
  const ORANGE = '#FF7348';
  const MUTED = '#959E99';
  const range = { lower: new Date(props.startMs), upper: new Date(props.endMs) };
  const done = env.isStale === true;
  const what = props.label ? props.label : 'Nächster Satz';

  const timer = (size: number) =>
    done ? (
      <Text modifiers={[font({ size, weight: 'bold', design: 'rounded' }), foregroundStyle(ORANGE)]}>Los!</Text>
    ) : (
      <Text
        timerInterval={range}
        countsDown
        modifiers={[font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ORANGE)]}
      />
    );
  const bar = done ? (
    <ProgressView value={1} modifiers={[tint(ORANGE)]} />
  ) : (
    <ProgressView timerInterval={range} countsDown modifiers={[tint(ORANGE)]} />
  );

  return {
    banner: (
      <VStack alignment="leading" spacing={10} modifiers={[padding({ all: 16 })]}>
        <HStack spacing={12}>
          <Image systemName="timer" size={22} color={ORANGE} />
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(MUTED)]}>{done ? 'Pause vorbei' : 'Pause'}</Text>
            <Text modifiers={[font({ textStyle: 'headline' }), bold()]}>{what}</Text>
          </VStack>
          <Spacer />
          {timer(34)}
        </HStack>
        {bar}
      </VStack>
    ),
    compactLeading: <Image systemName="timer" size={14} color={ORANGE} />,
    compactTrailing: timer(15),
    minimal: <Image systemName="timer" size={13} color={ORANGE} />,
    expandedLeading: (
      <HStack spacing={6} modifiers={[padding({ leading: 4 })]}>
        <Image systemName="timer" size={18} color={ORANGE} />
        <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(MUTED)]}>{done ? 'Pause vorbei' : 'Pause'}</Text>
      </HStack>
    ),
    expandedTrailing: timer(30),
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 4 })]}>
        <Text modifiers={[font({ textStyle: 'headline' })]}>{what}</Text>
        {bar}
      </VStack>
    ),
  };
});

let current: LiveActivity<Props> | null = null;

function endAll(): void {
  try {
    const all = RestActivity.getInstances();
    for (const a of all) void a.end('immediate').catch(() => {});
  } catch {
    // Live Activities aus oder nicht unterstützt – der Timer in der App läuft trotzdem.
  }
  current = null;
}

// Beim Start der App gibt es noch keinen laufenden Timer – übrig gebliebene Anzeigen (App war beendet) wegräumen.
endAll();

export const restActivity = {
  start(endsAt: number, totalSeconds: number, label: string | null): void {
    endAll();
    const props: Props = { startMs: endsAt - totalSeconds * 1000, endMs: endsAt, label };
    try {
      current = RestActivity.start(props, 'bodyos://', new Date(endsAt));
    } catch {
      current = null;
    }
  },
  update(endsAt: number, totalSeconds: number, label: string | null): void {
    if (!current) return this.start(endsAt, totalSeconds, label);
    const props: Props = { startMs: endsAt - totalSeconds * 1000, endMs: endsAt, label };
    void current.update(props, new Date(endsAt)).catch(() => {});
  },
  end(): void {
    endAll();
  },
};
