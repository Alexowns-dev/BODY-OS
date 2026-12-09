import { router, useFocusEffect, useNavigation } from 'expo-router';
import { Children, isValidElement, useCallback, useEffect, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useProfilePhoto } from '@/features/profile-photo';
import { haptic } from '@/lib/haptics';
import { areas, colors, space, touch, type Area } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

import { IconButton } from './Button';
import { Icon } from './Icon';
import { Rise } from './motion';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Props = {
  title: string;
  /** Bereich des Tabs – bestimmt Farbschimmer oben und Akzent der Kopfzeile. */
  area: Area;
  /** Kleine Zeile über dem Titel, z. B. das Datum. */
  eyebrow?: string;
  children: ReactNode;
  /** Profil-/Einstellungsbutton links neben dem Coach (nur auf „Heute“). */
  showSettings?: boolean;
  /** Während eine Karte gezogen wird, darf die Seite nicht mitscrollen. */
  scrollEnabled?: boolean;
  /** Titel und Datumszeile antippbar (z. B. Tagesübersicht im Essen-Tab) – mit kleinem Pfeil an der Datumszeile. */
  onTitlePress?: () => void;
  titlePressLabel?: string;
  /** Kacheln gestaffelt einblenden (Standard). „Heute“ macht das selbst. */
  stagger?: boolean;
  /** Liegt über der Seite und scrollt nicht mit – z. B. der „Rückgängig“-Hinweis. */
  overlay?: ReactNode;
};

const COMPACT_HEADER = 44;
/** Profil-Knopf im Kopf: etwas größer als die Coach-Kugel (34), kleiner als ein normaler Knopf (44) – mit und ohne Bild gleich. */
const PHOTO = 38;
const GLOW_HEIGHT = 340;
const GLOW_BLEED = 300;

/**
 * Einheitlicher Tab-Bildschirm: großer Titel mit Bereichsfarbe, Coach-Button oben rechts.
 * Beim Scrollen blendet eine kompakte Kopfzeile ein, damit Inhalt nie unter Uhrzeit
 * und Akku-Symbol der Statusleiste rutscht.
 */
export function Screen({
  title,
  area,
  eyebrow,
  children,
  showSettings,
  scrollEnabled = true,
  onTitlePress,
  titlePressLabel,
  stagger = true,
  overlay,
}: Props) {
  const insets = useSafeAreaInsets();
  const tint = areas[area];
  const r = useResolveColor();
  const scrollY = useSharedValue(0);

  // Tab-Wechsel: Inhalt blendet weich ein und gleitet minimal nach oben („fade through“).
  // Beim Verlassen per Tab wird er schon versteckt – so blitzt beim Zurückkommen
  // nichts auf. Bei Modals (Gewicht, Profil …) bleibt er sichtbar dahinter stehen.
  const reduced = useReducedMotion();
  const navigation = useNavigation();
  const enter = useSharedValue(reduced ? 1 : 0);
  useFocusEffect(
    useCallback(() => {
      if (reduced) {
        enter.set(1);
        return;
      }
      enter.set(
        withTiming(1, {
          duration: 480,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      );
      return () => {
        const root = navigation.getParent()?.getParent();
        const state = root?.getState();
        const top = state ? state.routes[state.index]?.name : undefined;
        if (top === '(tabs)') enter.set(0);
      };
    }, [reduced, enter, navigation]),
  );
  const enterStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: interpolate(enter.value, [0, 1], [10, 0]) }],
  }));

  // Tab erneut antippen → sanft nach oben (wie überall in iOS). Die native Tableiste macht das selbst,
  // sobald die ScrollView das erste Element der Seite ist; der Listener deckt die übrigen Fälle ab.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  useEffect(() => {
    const nav = navigation as unknown as {
      addListener: (type: 'tabPress', cb: () => void) => () => void;
      isFocused: () => boolean;
    };
    return nav.addListener('tabPress', () => {
      if (nav.isFocused()) scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  }, [navigation, scrollRef]);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const compactStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [8, 48], [0, 1], 'clamp'),
  }));
  const compactTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [36, 64], [0, 1], 'clamp'),
    transform: [{ translateY: interpolate(scrollY.value, [36, 64], [6, 0], 'clamp') }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 160], [1, 0.35], 'clamp'),
  }));

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.page, enterStyle]}>
        {/* Die ScrollView muss das erste Element sein – daran erkennt die iOS-Tableiste, was sie nach oben scrollt. */}
        <Animated.ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEnabled={scrollEnabled}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + space.md,
              paddingBottom: insets.bottom + 120,
            },
          ]}>
          {/* Farbschimmer oben: liegt im Inhalt (nicht davor), wandert beim Scrollen mit und blendet aus. */}
          <Animated.View pointerEvents="none" style={[styles.glow, glowStyle]}>
            <Svg width="100%" height="100%">
              <Defs>
                <RadialGradient id={`glow-${area}`} cx="15%" cy={`${GLOW_BLEED / (GLOW_BLEED + GLOW_HEIGHT) * 100}%`} rx="90%" ry={`${GLOW_HEIGHT / (GLOW_BLEED + GLOW_HEIGHT) * 100}%`}>
                  <Stop offset="0" stopColor={r(tint.color)} stopOpacity={0.22} />
                  <Stop offset="1" stopColor={r(tint.color)} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#glow-${area})`} />
            </Svg>
          </Animated.View>
          <View style={styles.header}>
            <Pressable
              style={styles.titleBlock}
              disabled={!onTitlePress}
              accessible={!!onTitlePress}
              accessibilityRole={onTitlePress ? 'button' : undefined}
              accessibilityLabel={onTitlePress ? [title, eyebrow, titlePressLabel].filter(Boolean).join(', ') : undefined}
              onPress={() => {
                haptic.select();
                onTitlePress?.();
              }}>
              {/* Die Zeile ist immer da (notfalls leer): so stehen Titel und Coach-Knopf auf jedem Tab
                  exakt gleich hoch und nichts springt beim schnellen Wechseln. */}
              <View style={styles.eyebrow}>
                <Text variant="caption" style={{ color: tint.color, fontWeight: '600' }} numberOfLines={1}>
                  {eyebrow ?? ' '}
                </Text>
                {onTitlePress ? <Icon name="down" size={11} color={tint.color} /> : null}
              </View>
              <Text variant="largeTitle" accessibilityRole="header" numberOfLines={1}>
                {title}
              </Text>
            </Pressable>
            <View style={styles.actions}>
              {showSettings ? <ProfileButton /> : null}
              <IconButton icon="coach" label="Coach öffnen" area="coach" onPress={() => router.push('/coach')} />
            </View>
          </View>
          <View style={styles.body}>
            {stagger
              ? Children.toArray(children).map((child, i) =>
                  isValidElement(child) ? (
                    <Rise key={child.key ?? i} i={i}>
                      {child}
                    </Rise>
                  ) : (
                    child
                  ),
                )
              : children}
          </View>
        </Animated.ScrollView>

        <Animated.View
          pointerEvents="none"
          style={[styles.compact, { height: insets.top + COMPACT_HEADER, paddingTop: insets.top }, compactStyle]}>
          <Animated.View style={compactTitleStyle}>
            <Text variant="headline" align="center">
              {title}
            </Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
      {overlay}
    </View>
  );
}

/** Profil-Knopf: dein Profilbild, wenn du eins gewählt hast – sonst das Profil-Symbol, gleich groß. */
function ProfileButton() {
  const photo = useProfilePhoto();
  const open = () => router.push('/einstellungen');
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Profil und Einstellungen"
      hitSlop={8}
      scaleTo={0.9}
      onPress={() => {
        haptic.select();
        open();
      }}
      style={styles.photoButton}>
      <View style={styles.photoRing}>
        {photo ? (
          <Image source={{ uri: photo }} style={styles.photo} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.photo, styles.placeholder]}>
            <Icon name="settings" size={19} color={colors.text} />
          </View>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  // Gleiche Fläche wie der Coach-Knopf (44), das Bild selbst so groß wie die Coach-Kugel (34) mit feinem Glasrand.
  photoButton: {
    width: touch.min,
    height: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRing: {
    width: PHOTO,
    height: PHOTO,
    borderRadius: PHOTO / 2,
    padding: 1.5,
    backgroundColor: colors.glassEdge,
  },
  photo: { width: '100%', height: '100%', borderRadius: PHOTO / 2, backgroundColor: colors.surface2 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: { flex: 1 },
  // Reicht über den oberen Rand hinaus: beim Gummiband-Ziehen gibt es keine harte Kante.
  glow: {
    position: 'absolute',
    top: -GLOW_BLEED,
    left: 0,
    right: 0,
    height: GLOW_BLEED + GLOW_HEIGHT,
  },
  // 18 pt seitlich wie in der Referenz – etwas mehr Luft als der Standard-Abstand.
  content: {
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space.md,
    marginBottom: space.xl,
  },
  titleBlock: {
    flex: 1,
  },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    paddingBottom: space.xs,
  },
  body: {
    gap: space.md,
  },
  compact: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
    backgroundColor: colors.header,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
