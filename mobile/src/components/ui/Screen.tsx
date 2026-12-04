import { router, useFocusEffect } from "expo-router";
import { useCallback, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { areas, colors, space, type Area } from "@/theme/tokens";

import { IconButton } from "./Button";
import { Text } from "./Text";

type Props = {
  title: string;
  /** Bereich des Tabs – bestimmt Farbschimmer oben und Akzent der Kopfzeile. */
  area: Area;
  /** Kleine Zeile über dem Titel, z. B. das Datum. */
  eyebrow?: string;
  children: ReactNode;
  /** Profil-/Einstellungsbutton links neben dem Coach (nur auf „Heute“). */
  showSettings?: boolean;
};

const COMPACT_HEADER = 44;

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
}: Props) {
  const insets = useSafeAreaInsets();
  const tint = areas[area];
  const scrollY = useSharedValue(0);

  // Tab-Wechsel: Inhalt gleitet leicht von unten herein und blendet auf („fade through“).
  // Die Tab-Leiste bleibt stehen. Bei „Bewegung reduzieren“ (iOS) ohne Animation.
  const reduced = useReducedMotion();
  const enter = useSharedValue(1);
  useFocusEffect(
    useCallback(() => {
      if (reduced) return;
      enter.set(0);
      enter.set(
        withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }),
      );
    }, [reduced, enter]),
  );
  const enterStyle = useAnimatedStyle(() => ({
    opacity: interpolate(enter.value, [0, 0.6, 1], [0, 0.9, 1]),
    transform: [
      { translateY: interpolate(enter.value, [0, 1], [16, 0]) },
      { scale: interpolate(enter.value, [0, 1], [0.985, 1]) },
    ],
  }));

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const compactStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [8, 48], [0, 1], "clamp"),
  }));
  const compactTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [36, 64], [0, 1], "clamp"),
    transform: [
      { translateY: interpolate(scrollY.value, [36, 64], [6, 0], "clamp") },
    ],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 160], [1, 0.35], "clamp"),
  }));

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.page, enterStyle]}>
        <Animated.View pointerEvents="none" style={[styles.glow, glowStyle]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient
                id={`glow-${area}`}
                cx="15%"
                cy="0%"
                rx="90%"
                ry="100%"
              >
                <Stop offset="0" stopColor={tint.color} stopOpacity={0.22} />
                <Stop offset="1" stopColor={tint.color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#glow-${area})`} />
          </Svg>
        </Animated.View>

        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + space.md,
              paddingBottom: insets.bottom + 120,
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.titleBlock}>
              {eyebrow ? (
                <Text variant="caption" style={{ color: tint.color }}>
                  {eyebrow}
                </Text>
              ) : null}
              <Text
                variant="largeTitle"
                accessibilityRole="header"
                numberOfLines={1}
              >
                {title}
              </Text>
            </View>
            <View style={styles.actions}>
              {showSettings ? (
                <IconButton
                  icon="settings"
                  label="Profil und Einstellungen"
                  onPress={() => router.push("/einstellungen")}
                />
              ) : null}
              <IconButton
                icon="coach"
                label="Coach öffnen"
                area="coach"
                onPress={() => router.push("/coach")}
              />
            </View>
          </View>
          <View style={styles.body}>{children}</View>
        </Animated.ScrollView>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.compact,
            { height: insets.top + COMPACT_HEADER, paddingTop: insets.top },
            compactStyle,
          ]}
        >
          <Animated.View style={compactTitleStyle}>
            <Text variant="headline" align="center">
              {title}
            </Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: { flex: 1 },
  glow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 340,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: space.md,
    marginBottom: space.xl,
  },
  titleBlock: {
    flex: 1,
  },
  actions: {
    flexDirection: "row",
    gap: space.sm,
    paddingBottom: space.xs,
  },
  body: {
    gap: space.md,
  },
  compact: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    justifyContent: "center",
    backgroundColor: "rgba(10, 12, 11, 0.96)",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
