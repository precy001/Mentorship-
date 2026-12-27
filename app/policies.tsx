import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { Screen, Heading, BackLink, Card, ListGroup, ListRow, EmptyState, type IconName } from "@/src/components/UI";
import { colors, themed } from "@/src/lib/theme";
import { leaveScreen } from "@/src/lib/routes";
import { useApp } from "@/src/context/AppContext";
import { POLICY_SUBTITLE, POLICY_TITLE, policyParts, versionLine, type PolicyBlock, type PolicyPart } from "@/src/lib/policyDocument";
import { useTheme } from "@/src/context/ThemeContext";

const ICONS: Record<string, IconName> = {
  terms: "document-text-outline",
  privacy: "lock-closed-outline",
  "mentor-code": "ribbon-outline",
  "mentee-code": "school-outline",
  "acceptable-use": "people-outline",
  safeguarding: "shield-checkmark-outline",
  complaints: "chatbox-ellipses-outline",
  governance: "briefcase-outline",
  consent: "checkbox-outline",
};

/**
 * Policy & Guidelines: the Terms & Conditions and User Policy Pack (src/lib/policyDocument.ts), as part of the app.
 * Without a `part` it lists the nine schedules; with one (`/policies?part=privacy`) it shows that schedule in full.
 * Sign-up links straight to a schedule, so this screen also works before signing in.
 */
export default function PoliciesScreen() {
  useTheme();
  const app = useApp();
  const { part: partId } = useLocalSearchParams<{ part?: string }>();
  const back = () => leaveScreen(app.user?.role);

  if (partId) {
    const parts = policyParts();
    const index = parts.findIndex((item) => item.id === partId);
    const part = index >= 0 ? parts[index] : undefined;
    if (!part) {
      return (
        <Screen>
          <BackLink onPress={back} />
          <EmptyState icon="document-text-outline" title="Policy not found" message="This part of the policy is not available. Open Policy & Guidelines to see every part." />
        </Screen>
      );
    }
    const next = parts[index + 1];
    return (
      <Screen>
        <BackLink onPress={back} />
        <PartView part={part} />
        {next ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Next: ${next.label}, ${next.title}`}
            onPress={() => router.replace({ pathname: "/policies", params: { part: next.id } })}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.85 : 1 })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "700" }}>Next · {next.label}</Text>
              <Text style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>{next.title}</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color={colors.primary} />
          </Pressable>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink onPress={back} />
      <Heading title="Policy & Guidelines" subtitle={`${POLICY_TITLE}: ${POLICY_SUBTITLE}. ${versionLine()}.`} />
      <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>
        By registering, accessing or using the Platform, you agree to these Terms, the Privacy Notice and the applicable Codes and Policies in this pack.
      </Text>
      <ListGroup>
        {policyParts().map((item, i, all) => (
          <ListRow
            key={item.id}
            icon={ICONS[item.id] ?? "document-text-outline"}
            title={item.title}
            subtitle={`${item.label} · ${item.summary}`}
            last={i === all.length - 1}
            onPress={() => router.push({ pathname: "/policies", params: { part: item.id } })}
          />
        ))}
      </ListGroup>
    </Screen>
  );
}

function PartView({ part }: { part: PolicyPart }) {
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 8 }}>
        <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "800", letterSpacing: 0.4 }}>{part.label.toUpperCase()}</Text>
        <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 24, lineHeight: 32, fontWeight: "800", letterSpacing: -0.5 }}>{part.title}</Text>
        {part.versioned ? <Text style={{ color: colors.muted, fontSize: 14 }}>{versionLine()}</Text> : null}
      </View>
      {part.intro?.map((block, i) => <Block key={`intro-${i}`} block={block} />)}
      {part.sections.map((section) => (
        <Card key={section.title} style={{ gap: 12 }}>
          <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, lineHeight: 24, fontWeight: "800" }}>{section.title}</Text>
          {section.blocks.map((block, i) => <Block key={i} block={block} />)}
        </Card>
      ))}
    </View>
  );
}

// A set of styles read through themed() so the text follows light/dark mode. Use `text.body`, not the set itself.
const text = themed(() => ({ body: { color: colors.ink, fontSize: 16, lineHeight: 24 } }) as const);

function Block({ block }: { block: PolicyBlock }) {
  if (block.type === "paragraph") return <Text selectable style={text.body}>{block.text}</Text>;
  if (block.type === "statement") {
    return (
      <View style={{ flexDirection: "row", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.surfaceSecondary }}>
        <Ionicons name="square-outline" size={20} color={colors.muted} style={{ marginTop: 1 }} />
        <Text selectable style={[text.body, { flex: 1 }]}>{block.text}</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {block.items.map((item, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12 }}>
          <Text style={[text.body, { minWidth: 18, color: colors.primary, fontWeight: "800" }]}>{block.type === "numbered" ? `${i + 1}.` : "•"}</Text>
          <Text selectable style={[text.body, { flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
}
