import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Text } from '@/components/ui';
import { useDb } from '@/db';
import { findFoodByBarcode, refreshFoodUnit, saveFood } from '@/db/food';
import { gtinFromCode } from '@/domain/barcode';
import { coachReady, useCoachAi } from '@/features/coach-ai';
import { fetchOffProduct, lookupOffBarcode } from '@/features/open-food-facts';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

type Status =
  | { kind: 'scanning' }
  | { kind: 'looking'; code: string }
  | { kind: 'unknown'; code: string; name: string | null; brand: string | null }
  | { kind: 'error'; code: string; message: string };

/** Barcode scannen → Produkt aus deiner Liste oder Open Food Facts → Menge wählen. */
export default function FoodScan() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ meal?: string; day?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [status, setStatus] = useState<Status>({ kind: 'scanning' });
  const [manual, setManual] = useState('');
  const [noNumber, setNoNumber] = useState(false);
  const busy = useRef(false);
  const ai = useCoachAi();

  const lookup = async (raw: string) => {
    const code = raw.replace(/\D/g, '');
    if (busy.current || code.length < 6) return;
    busy.current = true;
    haptic.success();
    setStatus({ kind: 'looking', code });
    try {
      const known = await findFoodByBarcode(db, code);
      // Früher in g gespeicherte Getränke einmal auffrischen (kurz, ohne zu blockieren, wenn offline).
      if (known?.kind === 'off' && known.unit === 'g') {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2500);
        await fetchOffProduct(code, ctrl.signal)
          .then((d) => (d ? refreshFoodUnit(db, known.id, d) : false))
          .catch(() => false)
          .finally(() => clearTimeout(timer));
      }
      let foodId = known?.id ?? null;
      // Kennt Open Food Facts nur Name und Marke (ohne Nährwerte), sind die beim Anlegen schon eingetragen.
      let hint: { name: string | null; brand: string | null } = { name: null, brand: null };
      if (!foodId) {
        const found = await lookupOffBarcode(code);
        if (found?.draft) foodId = await saveFood(db, found.draft, 'off');
        else if (found) hint = { name: found.name, brand: found.brand };
      }
      if (foodId) {
        router.replace({ pathname: '/essen-menge', params: { foodId, meal: params.meal, day: params.day } });
        return;
      }
      setStatus({ kind: 'unknown', code, ...hint });
    } catch (e) {
      setStatus({ kind: 'error', code, message: e instanceof Error ? e.message : String(e) });
    }
  };

  // Vom Scanner: nur mit echter Produktnummer suchen. Ein QR-Code ohne Nummer (z. B. Werbe-Link) → kurzer Hinweis,
  // weiter scannen.
  const scanned = (data: string) => {
    const code = gtinFromCode(data);
    if (code) {
      setNoNumber(false);
      void lookup(code);
    } else if (!noNumber) {
      setNoNumber(true);
      haptic.select();
    }
  };

  const retry = () => {
    busy.current = false;
    setStatus({ kind: 'scanning' });
  };

  // Nicht gefunden: mit KI-Coach zuerst das Nährwert-Foto (schneller als abtippen), sonst selbst anlegen.
  const createButtons = (code: string, name: string | null, brand: string | null) => {
    const go = (pathname: '/essen-etikett' | '/essen-schnell') =>
      router.replace({
        pathname,
        params: { meal: params.meal, day: params.day, mode: 'custom', barcode: code, name: name ?? undefined, brand: brand ?? undefined },
      });
    return coachReady(ai) ? (
      <>
        <Button title="Nährwerte abfotografieren" icon="camera" onPress={() => go('/essen-etikett')} />
        <Button title="Selbst eintragen" variant="secondary" onPress={() => go('/essen-schnell')} />
      </>
    ) : (
      <Button title="Selbst anlegen" onPress={() => go('/essen-schnell')} />
    );
  };

  const granted = permission?.granted === true;
  const manualInput = (
    <View style={styles.manual}>
      <TextInput
        value={manual}
        onChangeText={setManual}
        placeholder="oder Nummer eintippen"
        placeholderTextColor={colors.textFaint}
        keyboardType="number-pad"
        maxLength={14}
        accessibilityLabel="Barcode-Nummer"
        style={styles.input}
      />
      <Button title="Suchen" onPress={() => lookup(manual)} disabled={manual.replace(/\D/g, '').length < 6} />
    </View>
  );

  return (
    <View style={styles.root}>
      {granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          // Auch die quadratischen Codes (Frischfleisch, Wurst …): Daraus nehmen wir nur die Produktnummer.
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'datamatrix', 'qr'] }}
          onBarcodeScanned={status.kind === 'scanning' ? (r: BarcodeScanningResult) => scanned(r.data) : undefined}
        />
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <IconButton icon="close" label="Schließen" onPress={closeModal} />
      </View>

      <View style={styles.center} pointerEvents="none">
        {granted ? <View style={styles.frame} /> : null}
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.panel, { paddingBottom: insets.bottom + space.lg }]}>
          {/* Erst das Ergebnis der Suche – auch ohne Kamera (Nummer eingetippt), sonst bliebe die Seite stumm. */}
          {status.kind === 'looking' ? (
            <View style={styles.row}>
              <ActivityIndicator color={areas.food.color} />
              <Text variant="callout">Suche {status.code} …</Text>
            </View>
          ) : status.kind === 'unknown' ? (
            <>
              <Text variant="headline">Produkt nicht gefunden</Text>
              <Text variant="callout" tone="muted">
                {status.name
                  ? `„${status.name}“ steht in der offenen Datenbank, aber ohne brauchbare Nährwerte. Leg es einmal an – Name und Barcode sind schon eingetragen, beim nächsten Scan ist es da.`
                  : `${status.code} fehlt in der offenen Datenbank oder hat dort keine brauchbaren Nährwerte. Leg es einmal an – beim nächsten Scan ist es da.`}
              </Text>
              {createButtons(status.code, status.name, status.brand)}
              <Button title="Nochmal scannen" variant="secondary" onPress={retry} />
            </>
          ) : status.kind === 'error' ? (
            <>
              {/* Meist: kein Netz (Gym-Keller). Schon gescannte Produkte kommen aus dem iPhone und gehen trotzdem. */}
              <Text variant="headline">Gerade keine Verbindung</Text>
              <Text variant="callout" tone="muted">
                Produkte, die du schon einmal gescannt hast, findet die App auch offline. {status.code} ist neu – leg es kurz
                selbst an, dann ist es beim nächsten Scan sofort da.
              </Text>
              <Button
                title="Selbst anlegen"
                onPress={() =>
                  router.replace({
                    pathname: '/essen-schnell',
                    params: { meal: params.meal, day: params.day, mode: 'custom', barcode: status.code },
                  })
                }
              />
              <Button title="Nochmal versuchen" variant="secondary" onPress={retry} />
            </>
          ) : permission && !granted ? (
            <>
              <Text variant="headline">Kamera für den Barcode</Text>
              <Text variant="callout" tone="muted">
                BODY OS braucht die Kamera nur zum Scannen. Es werden keine Fotos gespeichert.
              </Text>
              {permission.canAskAgain ? (
                <Button title="Kamera erlauben" onPress={requestPermission} />
              ) : (
                <Text variant="callout" tone="warn">
                  Bitte in den iPhone-Einstellungen unter BODY OS bzw. Expo Go die Kamera erlauben.
                </Text>
              )}
              {manualInput}
            </>
          ) : (
            <>
              <Text variant="callout" tone="muted" align="center">
                {granted ? 'Barcode in den Rahmen halten' : 'Barcode-Nummer eingeben'}
              </Text>
              {granted && noNumber ? (
                <Text variant="caption" tone="warn" align="center">
                  Dieser Code enthält keine Produktnummer. Scanne den Strichcode oder tippe die Nummer unter dem Code ein.
                </Text>
              ) : null}
              {manualInput}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  top: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: '78%',
    aspectRatio: 1.7,
    borderRadius: radius.card,
    borderWidth: 3,
    borderColor: areas.food.color,
  },
  panel: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderCurve: 'continuous',
    padding: space.lg,
    gap: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, justifyContent: 'center', minHeight: 56 },
  manual: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  input: {
    fontFamily: fontFamily('body'),
    flex: 1,
    height: 56,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    paddingHorizontal: space.md,
    color: colors.text,
    fontSize: 17,
  },
});
