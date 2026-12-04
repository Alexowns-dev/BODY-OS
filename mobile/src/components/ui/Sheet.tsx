import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/lib/haptics';
import { colors, radius, space, touch } from '@/theme/tokens';

import { Text } from './Text';

export type SheetAction = {
  label: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
  selected?: boolean;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
  actions?: SheetAction[];
  children?: ReactNode;
};

/** Auswahl-Sheet von unten – mit dem Daumen erreichbar, funktioniert auch im Web. */
export function Sheet({ visible, onClose, title, message, actions = [], children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.bottom}
        pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          {title ? (
            <Text variant="headline" align="center">
              {title}
            </Text>
          ) : null}
          {message ? (
            <Text variant="callout" tone="muted" align="center">
              {message}
            </Text>
          ) : null}
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <Pressable
                key={a.label}
                accessibilityRole="button"
                accessibilityState={{ selected: a.selected }}
                onPress={() => {
                  haptic.select();
                  a.onPress();
                }}
                style={({ pressed }) => [
                  styles.action,
                  a.tone === 'primary' && styles.primary,
                  a.selected && styles.selected,
                  pressed && styles.pressed,
                ]}>
                <Text
                  variant="headline"
                  tone={a.tone === 'danger' ? 'danger' : a.tone === 'primary' ? 'onAccent' : a.selected ? 'accent' : 'default'}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.action, styles.cancel, pressed && styles.pressed]}>
              <Text variant="headline" tone="muted">
                Abbrechen
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: space.lg,
    paddingTop: space.xl,
    gap: space.md,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  actions: { gap: space.sm, marginTop: space.sm },
  action: {
    minHeight: touch.large,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.accent },
  selected: { borderWidth: 1, borderColor: colors.accent },
  cancel: { backgroundColor: 'transparent' },
  pressed: { opacity: 0.7 },
});
