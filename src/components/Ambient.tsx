import React from "react";
import { Image, View, type ViewStyle } from "react-native";
import { colors, currentColorScheme } from "@/src/lib/theme";

const GLOW = require("../../assets/ambient/glow.png");

/**
 * One soft pool of coloured light: a blurred-edged circle drawn from a single small image, tinted to any colour.
 * No extra packages and almost no cost to draw.
 */
export function AmbientGlow({ color, size, opacity, style }: { color: string; size: number; opacity: number; style?: ViewStyle }) {
  return (
    <View pointerEvents="none" accessible={false} style={[{ position: "absolute", width: size, height: size }, style]}>
      <Image source={GLOW} accessible={false} resizeMode="stretch" style={{ width: size, height: size, tintColor: color, opacity }} />
    </View>
  );
}

/**
 * Ambient light behind a page: two faint glows near the top that stay put while the page scrolls, so screens feel
 * lit rather than flat. Stronger in dark mode, where light reads as depth; barely there in light mode.
 */
export function AmbientBackdrop() {
  const dark = currentColorScheme() === "dark";
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: 0, right: 0, top: 0, height: 520, overflow: "hidden" }}>
      <AmbientGlow color={colors.glowPrimary} size={460} opacity={dark ? 0.28 : 0.14} style={{ left: -200, top: -220 }} />
      <AmbientGlow color={colors.glowSecondary} size={380} opacity={dark ? 0.16 : 0.08} style={{ right: -190, top: -120 }} />
    </View>
  );
}
