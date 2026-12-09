import { ScrollView, StyleSheet, View } from 'react-native';

import { Group, ModalHeader, Text } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

/** Ein Absatz mit fetter Überschrift – für die Erklärungen auf dieser Seite. */
function Item({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.item}>
      <Text variant="headline">{title}</Text>
      <Text variant="callout" tone="muted" style={styles.text} selectable>
        {children}
      </Text>
    </View>
  );
}

/**
 * Datenschutz & Quellen: was wohin geht – ehrlich und kurz – und woher Lebensmitteldaten und Schriften stammen
 * (die Lizenzen verlangen die Nennung). Bewusst unten in den Einstellungen, nicht im Weg.
 */
export default function LegalScreen() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Datenschutz & Quellen" back />

      <Group
        title="Datenschutz"
        footer="Deinen KI-Schlüssel speichert BODY OS im Schlüsselbund des iPhones. Er gehört nicht zur Sicherung.">
        <Item title="Alles bleibt auf diesem iPhone">
          Profil, Gewicht, Training, Essen, Schlaf und Coach-Gespräche liegen nur in der App. Es gibt kein Konto, keinen
          Server, kein Tracking und keine Werbung.
        </Item>
        <Item title="KI-Coach (Claude von Anthropic)">
          Nur wenn du ihn mit deinem eigenen Schlüssel nutzt: Dann gehen deine Nachrichten, Nährwert-Fotos, Suchbegriffe für
          KI-Schätzungen und die Daten, die du in den KI-Einstellungen freigibst, direkt an Anthropic. Dafür gelten die Bedingungen von Anthropic.
        </Item>
        <Item title="Lebensmittelsuche und Barcode">
          Nur der Suchbegriff bzw. der Barcode geht an Open Food Facts – keine persönlichen Daten.
        </Item>
        <Item title="Apple Health">
          Nur wenn du es verbindest: BODY OS liest Werte wie Schlaf, Schritte und Ruhepuls und trägt dein Gewicht ein – alles
          direkt auf dem iPhone.
        </Item>
        <Item title="Diktieren, Sicherung und Export">
          Die Spracherkennung läuft auf dem iPhone. Sicherungen und Tabellen gehen nur dorthin, wohin du sie im Teilen-Menü
          schickst.
        </Item>
      </Group>

      <Group title="Hinweis">
        <Item title="Keine ärztliche Beratung">
          Kalorien, Ziele und Vorschläge des Coaches sind Schätzungen und ersetzen keine ärztliche oder
          ernährungsmedizinische Beratung.
        </Item>
      </Group>

      <Group title="Quellen">
        <Item title="Bundeslebensmittelschlüssel">
          Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank,
          Karlsruhe. DOI 10.25826/Data20251217-134202-0. Lizenz: CC BY 4.0 (creativecommons.org/licenses/by/4.0).
          Geändert: Kernwerte übernommen und gerundet, Säuglings- und Beikost ausgelassen, Getränke in ml.
        </Item>
        <Item title="Open Food Facts">
          Produktdaten von Open Food Facts (openfoodfacts.org) unter der Open Database License (ODbL). Werte ohne Gewähr.
        </Item>
        <Item title="Schriften">Bricolage Grotesque und DM Sans – SIL Open Font License 1.1.</Item>
      </Group>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  item: { gap: 4, paddingHorizontal: space.lg, paddingVertical: space.md },
  text: { lineHeight: 21 },
});
