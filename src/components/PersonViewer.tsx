import React, { useState } from "react";
import { Image, Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/src/components/UI";
import { colors, radii, spacing, type } from "@/src/lib/theme";

export type ViewedPerson = { name: string; avatarUrl?: string | null; caption?: string };

/**
 * Full-screen view of someone's profile picture and name (tap a photo or name to open it). Tap anywhere, the close
 * button or Back to close. Someone without a photo shows their initial.
 */
export function PersonViewer({ person, onClose, action }: {
  person: ViewedPerson | null;
  onClose: () => void;
  /** An optional button under the name, e.g. "Change profile picture" on your own profile. */
  action?: { label: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; onPress: () => void };
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const size = Math.min(width - spacing.xl * 2, height * 0.55, 420);
  const showPhoto = !!person?.avatarUrl && !failed;
  return (
    <Modal visible={!!person} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose} onShow={() => setFailed(false)}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(3,7,18,0.94)", alignItems: "center", justifyContent: "center", padding: spacing.xl }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          hitSlop={8}
          style={({ pressed }) => ({ position: "absolute", top: insets.top + spacing.lg, right: spacing.lg, width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.24)" })}
        >
          <Ionicons name="close" size={24} color={colors.white} />
        </Pressable>
        {person ? (
          // Taps on the picture itself don't close it, so it can be looked at.
          <Pressable onPress={() => undefined} style={{ alignItems: "center", gap: spacing.lg }} accessible={false}>
            {showPhoto ? (
              <Image
                source={{ uri: person.avatarUrl! }}
                onError={() => setFailed(true)}
                accessibilityLabel={`${person.name}'s profile picture`}
                resizeMode="cover"
                style={{ width: size, height: size, borderRadius: radii.xl, backgroundColor: "rgba(255,255,255,0.06)" }}
              />
            ) : (
              <Avatar name={person.name} size={Math.min(size, 200)} />
            )}
            <View style={{ alignItems: "center", gap: spacing.xs, maxWidth: size }}>
              <Text accessibilityRole="header" style={{ ...type.title2, color: colors.white, textAlign: "center" }}>{person.name}</Text>
              {person.caption ? <Text style={{ ...type.callout, color: "rgba(255,255,255,0.72)", textAlign: "center" }}>{person.caption}</Text> : null}
              {!showPhoto ? <Text style={{ ...type.caption, color: "rgba(255,255,255,0.56)", textAlign: "center" }}>No profile picture yet</Text> : null}
            </View>
            {action ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => { onClose(); action.onPress(); }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.xl, borderRadius: radii.pill, backgroundColor: pressed ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.24)" })}
              >
                {action.icon ? <Ionicons name={action.icon} size={18} color={colors.white} /> : null}
                <Text style={{ ...type.calloutStrong, color: colors.white }}>{action.label}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

/** A profile picture that opens the full-screen view when tapped. */
export function TappableAvatar({ name, uri, size = 44, caption }: { name?: string | null; uri?: string | null; size?: number; caption?: string }) {
  const [open, setOpen] = useState(false);
  const label = name || "Mentorship+ member";
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={`View ${label}'s profile picture`} hitSlop={4} onPress={() => setOpen(true)} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <Avatar name={label} uri={uri} size={size} />
      </Pressable>
      <PersonViewer person={open ? { name: label, avatarUrl: uri, caption } : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** A photo and name side by side (for example "Your mentor · Grace Okafor"); tapping either opens the full view. */
export function PersonRow({ name, uri, label, size = 44 }: { name?: string | null; uri?: string | null; label: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const display = name || label;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display}. View profile picture`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: spacing.md, opacity: pressed ? 0.8 : 1, alignSelf: "flex-start", maxWidth: "100%" })}
      >
        <Avatar name={display} uri={uri} size={size} />
        <View style={{ flexShrink: 1 }}>
          <Text style={{ ...type.caption, color: colors.muted }}>{label}</Text>
          <Text style={{ ...type.bodyStrong, color: colors.ink }} numberOfLines={1}>{display}</Text>
        </View>
      </Pressable>
      <PersonViewer person={open ? { name: display, avatarUrl: uri, caption: label } : null} onClose={() => setOpen(false)} />
    </>
  );
}
