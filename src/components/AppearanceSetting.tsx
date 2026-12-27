import React from "react";
import { Text, View } from "react-native";
import { Card, IconBadge, Segmented } from "@/src/components/UI";
import { useTheme } from "@/src/context/ThemeContext";
import { THEME_LABELS, THEME_PREFERENCES, type ThemePreference } from "@/src/lib/themePreference";

/** Light / dark mode choice: Automatic (follows the phone), Light or Dark. Saved on this phone. */
export function AppearanceSetting({ style }: { style?: object }) {
  const { preference, setPreference, colors, scheme } = useTheme();
  return (
    <Card style={{ gap: 12, ...style }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconBadge icon={scheme === "dark" ? "moon-outline" : "sunny-outline"} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }}>Appearance</Text>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17 }}>
            {preference === "system" ? `Following your phone (${scheme === "dark" ? "dark" : "light"} now).` : `Always ${THEME_LABELS[preference].toLowerCase()}.`}
          </Text>
        </View>
      </View>
      <Segmented<ThemePreference> value={preference} onChange={setPreference} options={THEME_PREFERENCES.map((value) => ({ value, label: THEME_LABELS[value] }))} />
    </Card>
  );
}
