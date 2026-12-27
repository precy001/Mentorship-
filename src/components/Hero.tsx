import React, { useCallback } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { setStatusBarStyle } from "expo-status-bar";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, currentColorScheme, layout, radii, spacing, type } from "@/src/lib/theme";
import { AmbientGlow } from "@/src/components/Ambient";
import { useTheme } from "@/src/context/ThemeContext";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/**
 * While a screen with a hero is in front, the status bar text is light (it sits on the hero's colour). It is set
 * again shortly after the colour scheme changes, because the app-wide status bar applies its own style a moment
 * after a scheme change.
 */
function useLightStatusBar() {
  const { scheme } = useTheme();
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      const again = setTimeout(() => setStatusBarStyle("light"), 80);
      return () => {
        clearTimeout(again);
        setStatusBarStyle(currentColorScheme() === "dark" ? "light" : "dark");
      };
    }, [scheme]),
  );
}

/**
 * The hero's background: the brand colour from edge to edge and up under the status bar, lit by three pools of
 * ambient light. Used by Hero (scrolls with the page) and by the admin header (stays put).
 */
export function HeroBand({ children, bottomPadding = spacing.xl, rounded = true, style }: {
  children: React.ReactNode;
  bottomPadding?: number;
  rounded?: boolean;
  style?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  return (
    <View
      style={[{
        backgroundColor: colors.heroBg,
        paddingTop: insets.top + spacing.lg,
        paddingBottom: bottomPadding,
        overflow: "hidden",
        ...(rounded ? { borderBottomLeftRadius: radii.xxl, borderBottomRightRadius: radii.xxl } : null),
      }, style]}
    >
      <AmbientGlow color={colors.glowSecondary} size={340} opacity={0.5} style={{ right: -140, top: -120 }} />
      <AmbientGlow color={colors.glowWarm} size={380} opacity={0.42} style={{ left: -170, bottom: -210 }} />
      <AmbientGlow color={colors.glowPrimary} size={300} opacity={0.5} style={{ left: "35%", top: -150 }} />
      <View style={{ paddingHorizontal: spacing.xl, width: "100%", maxWidth: layout.maxContentWidth, alignSelf: "center", gap: spacing.lg }}>
        {children}
      </View>
    </View>
  );
}

/**
 * Full-bleed hero at the top of a home screen. The screen's most important line (who it's for) is the largest text
 * in the app, set on the brand colour with glass controls on top. Pass it to <Screen hero={…}>: the first card
 * below rides up over its lower edge.
 *
 *   [left]                 [right]
 *   eyebrow
 *   Title
 *   subtitle
 *   children (glass pills, a short fact)
 */
export function Hero({ eyebrow, title, subtitle, left, right, children }: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <HeroBand bottomPadding={spacing.xxl + spacing.xl}>
      {left || right ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md }}>
          <View style={{ flexShrink: 1 }}>{left}</View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>{right}</View>
        </View>
      ) : null}
      <View style={{ gap: spacing.xs }}>
        {eyebrow ? <Text style={{ ...type.calloutStrong, color: colors.heroMuted }} numberOfLines={1}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" style={{ ...type.title1, color: colors.heroInk }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>{title}</Text>
        {subtitle ? <Text style={{ ...type.body, color: colors.heroMuted }}>{subtitle}</Text> : null}
      </View>
      {children}
    </HeroBand>
  );
}

/** The person's photo or initial in a glass ring, for the hero's top-left corner. */
export function GlassAvatarRing({ children, onPress, label }: { children: React.ReactNode; onPress?: () => void; label?: string }) {
  const ring = { padding: 3, borderRadius: 999, backgroundColor: colors.glassOnHero, borderWidth: 1, borderColor: colors.glassEdge };
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [ring, pressed && { backgroundColor: colors.glassOnHeroStrong }]}>{children}</Pressable>
  ) : <View style={ring}>{children}</View>;
}

/** A round glass button for the hero (notifications, sign out). */
export function GlassIconButton({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center",
        backgroundColor: pressed ? colors.glassOnHeroStrong : colors.glassOnHero, borderWidth: 1, borderColor: colors.glassEdge,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.heroInk} />
      {badge ? (
        <View style={{ position: "absolute", right: 4, top: 4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: spacing.xs, backgroundColor: colors.glowSecondary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.heroBg }}>
          <Text style={{ ...type.micro, color: colors.heroBg }}>{badge > 9 ? "9+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A glass pill for a short fact on the hero ("2 of 5 active"). */
export function GlassPill({ icon, label }: { icon?: IconName; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.glassOnHero, borderWidth: 1, borderColor: colors.glassEdge, alignSelf: "flex-start" }}>
      {icon ? <Ionicons name={icon} size={16} color={colors.heroInk} /> : null}
      <Text style={{ ...type.calloutStrong, color: colors.heroInk }}>{label}</Text>
    </View>
  );
}

/** A tab for a row of sections laid over a hero: glass when not chosen, solid white when chosen. */
export function GlassTab({ label, selected, count, onPress }: { label: string; selected: boolean; count?: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radii.pill, flexDirection: "row", alignItems: "center", gap: spacing.sm,
        backgroundColor: selected ? colors.heroInk : pressed ? colors.glassOnHeroStrong : colors.glassOnHero,
        borderWidth: 1, borderColor: selected ? colors.heroInk : colors.glassEdge,
      })}
    >
      <Text style={{ ...type.calloutStrong, color: selected ? colors.heroBg : colors.heroInk }}>{label}</Text>
      {count ? (
        <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: spacing.xs, alignItems: "center", justifyContent: "center", backgroundColor: selected ? colors.heroBg : colors.glassOnHeroStrong }}>
          <Text style={{ ...type.micro, color: colors.heroInk }}>{count > 99 ? "99+" : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
