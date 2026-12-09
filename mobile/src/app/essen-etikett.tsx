import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Text } from '@/components/ui';
import { aiErrorText } from '@/domain/coach-ai';
import { CoachAiError, readNutritionLabel } from '@/features/coach-ai';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Bildgrößen, die für eine Tabelle reichen und unter der Grenze der API bleiben (bevorzugte zuerst). */
const SIZES = ['1920x1080', '1280x720', 'High', 'Medium'];
/** Base64-Grenze der API liegt bei 5 MB – mit Luft. */
const MAX_BASE64 = 4_500_000;

type Status = { kind: 'camera' } | { kind: 'reading' } | { kind: 'failed'; title: string; text: string };

/**
 * Nährwert-Foto: Produkt in keiner Datenbank? Tabelle fotografieren → Claude liest die Werte pro 100 g/ml ab →
 * das Formular „Eigenes Lebensmittel“ ist vorausgefüllt, du vergleichst kurz und speicherst.
 */
export default function LabelPhoto() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ meal?: string; day?: string; barcode?: string; name?: string; brand?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [status, setStatus] = useState<Status>({ kind: 'camera' });
  const [size, setSize] = useState<string | undefined>(undefined);
  const camera = useRef<CameraView>(null);

  const pickSize = async () => {
    try {
      const available = (await camera.current?.getAvailablePictureSizesAsync()) ?? [];
      setSize(SIZES.find((s) => available.includes(s)));
    } catch {
      // Dann eben die Standardgröße – die Prüfung unten fängt zu große Fotos ab.
    }
  };

  const shoot = async () => {
    if (!camera.current || status.kind !== 'camera') return;
    haptic.impact();
    setStatus({ kind: 'reading' });
    let uri: string | null = null;
    try {
      const photo = await camera.current.takePictureAsync({ base64: true, quality: 0.6, exif: false, shutterSound: false });
      uri = photo?.uri ?? null;
      const base64 = photo?.base64?.replace(/^data:image\/\w+;base64,/, '');
      if (!base64) throw new Error('kein Bild');
      if (base64.length > MAX_BASE64) {
        setStatus({ kind: 'failed', title: 'Foto zu groß', text: 'Geh etwas näher an die Tabelle heran, dann nochmal.' });
        return;
      }
      const reading = await readNutritionLabel(base64);
      if (!reading.ok) {
        haptic.error();
        setStatus({ kind: 'failed', title: 'Nicht sicher lesbar', text: `${reading.reason} Halte die Tabelle gerade und gut beleuchtet ins Bild.` });
        return;
      }
      haptic.success();
      router.replace({
        pathname: '/essen-schnell',
        params: { meal: params.meal, day: params.day, mode: 'custom', barcode: params.barcode, name: params.name, brand: params.brand, label: JSON.stringify(reading) },
      });
    } catch (e) {
      haptic.error();
      const text = e instanceof CoachAiError ? aiErrorText(e.kind, e.detail) : 'Das Foto hat nicht geklappt. Versuch es noch mal.';
      setStatus({ kind: 'failed', title: 'Das hat nicht geklappt', text });
    } finally {
      // Das Foto bleibt nicht auf dem iPhone liegen.
      if (uri && Platform.OS !== 'web') {
        try {
          new File(uri).delete();
        } catch {
          // Liegt im Cache – räumt iOS ohnehin auf.
        }
      }
    }
  };

  const granted = permission?.granted === true;

  return (
    <View style={styles.root}>
      {granted ? (
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" pictureSize={size} onCameraReady={pickSize} />
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <IconButton icon="close" label="Schließen" onPress={closeModal} />
      </View>

      <View style={styles.center} pointerEvents="none">
        {granted && status.kind === 'camera' ? <View style={styles.frame} /> : null}
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + space.lg }]}>
        {status.kind === 'reading' ? (
          <View style={styles.row}>
            <ActivityIndicator color={areas.food.color} />
            <Text variant="callout">Lese die Nährwerte …</Text>
          </View>
        ) : status.kind === 'failed' ? (
          <>
            <Text variant="headline">{status.title}</Text>
            <Text variant="callout" tone="muted">
              {status.text}
            </Text>
            <Button title="Nochmal fotografieren" icon="camera" onPress={() => setStatus({ kind: 'camera' })} />
            <Button title="Selbst eintragen" variant="secondary" onPress={() => openForm(params)} />
          </>
        ) : permission && !granted ? (
          <>
            <Text variant="headline">Kamera für das Nährwert-Foto</Text>
            <Text variant="callout" tone="muted">
              BODY OS braucht die Kamera nur für dieses eine Foto.
            </Text>
            {permission.canAskAgain ? (
              <Button title="Kamera erlauben" onPress={requestPermission} />
            ) : (
              <Text variant="callout" tone="warn">
                Bitte in den iPhone-Einstellungen unter BODY OS bzw. Expo Go die Kamera erlauben.
              </Text>
            )}
            <Button title="Selbst eintragen" variant="secondary" onPress={() => openForm(params)} />
          </>
        ) : (
          <>
            <Text variant="headline" align="center">
              Nährwerttabelle ins Bild
            </Text>
            <Text variant="caption" tone="muted" align="center">
              Claude liest die Werte pro 100 g ab, du prüfst sie danach. Das Foto geht nur dafür an Anthropic und wird in BODY OS
              nicht gespeichert.
            </Text>
            <Button title="Foto machen" icon="camera" onPress={shoot} disabled={!granted} />
          </>
        )}
      </View>
    </View>
  );
}

function openForm(params: { meal?: string; day?: string; barcode?: string; name?: string; brand?: string }) {
  router.replace({
    pathname: '/essen-schnell',
    params: { meal: params.meal, day: params.day, mode: 'custom', barcode: params.barcode, name: params.name, brand: params.brand },
  });
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  top: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: '84%',
    aspectRatio: 0.8,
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
});
