import { Card, EmptyState, Screen } from '@/components/ui';

export default function ProgressScreen() {
  return (
    <Screen title="Fortschritt">
      <Card label="Gewicht" icon="scale">
        <EmptyState
          icon="progress"
          title="Trend statt Tageswert"
          message="Dein geglätteter Gewichtstrend – berechnet wie in Happy Scale – erscheint nach den ersten Messungen."
        />
      </Card>
      <Card label="Kraft" icon="training">
        <EmptyState
          icon="flag"
          title="Wiederaufbau und Neuland"
          message="Was du zurückgeholt hast und was über deinem alten Höchststand liegt."
        />
      </Card>
    </Screen>
  );
}
