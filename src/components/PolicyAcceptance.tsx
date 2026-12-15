import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors } from "@/src/lib/theme";

/** A phrase in the statement that opens part of the policy ("" = the list of every part). */
export type PolicyLink = { phrase: string; part: string };

function openPolicy(part: string) {
  if (part) router.push({ pathname: "/policies", params: { part } });
  else router.push("/policies");
}

/** Splits the statement into plain text and links, in order. Phrases that are not found are simply not linked. */
function segments(text: string, links: PolicyLink[]): { text: string; part?: string }[] {
  const found = links
    .map((link) => ({ ...link, at: text.indexOf(link.phrase) }))
    .filter((link) => link.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out: { text: string; part?: string }[] = [];
  let cursor = 0;
  for (const link of found) {
    if (link.at < cursor) continue;
    if (link.at > cursor) out.push({ text: text.slice(cursor, link.at) });
    out.push({ text: link.phrase, part: link.part });
    cursor = link.at + link.phrase.length;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor) });
  return out;
}

/**
 * An unticked box with the statement beside it, as used at sign-up. Tapping the box or the words ticks it; the
 * underlined words open that part of the policy (the form stays as filled in).
 */
export function AcceptanceCheckbox({ checked, onToggle, text, links, error, disabled }: {
  checked: boolean;
  onToggle: () => void;
  text: string;
  links: PolicyLink[];
  error?: string;
  disabled?: boolean;
}) {
  const toggle = () => { if (!disabled) onToggle(); };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={text}
          accessibilityState={{ checked, disabled: !!disabled }}
          onPress={toggle}
          hitSlop={10}
          style={{ paddingTop: 1 }}
        >
          <View style={{
            width: 24, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center",
            borderWidth: 2, borderColor: checked ? colors.primary : error ? colors.error : colors.line,
            backgroundColor: checked ? colors.primary : colors.surface,
          }}>
            {checked ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
          </View>
        </Pressable>
        <Text onPress={toggle} style={{ flex: 1, color: colors.ink, fontSize: 14, lineHeight: 21 }}>
          {segments(text, links).map((part, i) => part.part !== undefined ? (
            <Text
              key={i}
              accessibilityRole="link"
              onPress={() => openPolicy(part.part ?? "")}
              style={{ color: colors.primary, fontWeight: "700", textDecorationLine: "underline" }}
            >
              {part.text}
            </Text>
          ) : <Text key={i}>{part.text}</Text>)}
        </Text>
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.error, fontSize: 12, fontWeight: "600", marginLeft: 34 }}>{error}</Text> : null}
    </View>
  );
}
