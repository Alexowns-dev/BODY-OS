import { Card, EmptyState, Screen, Text } from '@/components/ui';

export default function FoodScreen() {
  return (
    <Screen title="Essen" area="food">
      <Card label="Heute übrig" icon="flame" area="food">
        <Text variant="metric" tone="faint">
          –
        </Text>
        <Text variant="caption" tone="muted">
          kcal · Protein-Ziel folgt nach der Einrichtung
        </Text>
      </Card>
      <Card>
        <EmptyState
          area="food"
          icon="food"
          title="Noch nichts gegessen eingetragen"
          message="Erfassen per Diktat („250 g Hähnchen, 150 g Reis“), Foto oder Barcode – in wenigen Sekunden."
        />
      </Card>
    </Screen>
  );
}
