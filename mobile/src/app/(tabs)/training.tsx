import { Card, EmptyState, Screen } from '@/components/ui';

export default function TrainingScreen() {
  return (
    <Screen title="Training">
      <Card>
        <EmptyState
          icon="training"
          title="Dein Plan kommt"
          message="Nach der Einrichtung erstellt der Coach einen Startplan – du bestätigst ihn, bevor er gilt."
        />
      </Card>
      <Card label="Comeback-Kraft" icon="progress">
        <EmptyState
          icon="flag"
          title="Höchststand · letzter Stand · heute"
          message="Nach dem Import deiner GymBook-Daten siehst du hier, wie viel Prozent deiner alten Kraft zurück ist."
        />
      </Card>
    </Screen>
  );
}
