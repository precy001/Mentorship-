import React, { useState } from "react";
import { Text, View } from "react-native";
import { AppAlert } from "@/src/lib/alert";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { Screen, Heading, Card, Button, Field, BackLink, IconBadge } from "@/src/components/UI";
import { colors } from "@/src/lib/theme";
import { apiResetPassword } from "@/src/lib/api";
import { useApp } from "@/src/context/AppContext";
import { homeHrefFor } from "@/src/lib/routes";
import { useTheme } from "@/src/context/ThemeContext";

export default function ResetPassword() {
  useTheme();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string | null; confirm?: string | null }>({});
  const [busy, setBusy] = useState(false);
  const app = useApp();
  // The sign-in screen only exists while signed out (app/_layout.tsx); a signed-in person goes back to their home.
  const goToSignIn = () => router.replace(app.user ? homeHrefFor(app.user.role) : "/auth?mode=signin");

  const submit = async () => {
    if (!token) {
      AppAlert.alert("Invalid link", "Request a new password-reset email.");
      return;
    }
    const next = {
      password: password.length >= 8 ? null : "Use at least 8 characters.",
      confirm: password === confirm ? null : "Enter the same password in both fields.",
    };
    setErrors(next);
    if (next.password) {
      AppAlert.alert("Password too short", "Use at least 8 characters.");
      return;
    }
    if (next.confirm) {
      AppAlert.alert("Passwords don't match", "Enter the same password in both fields.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiResetPassword(token, password);
      AppAlert.alert("Password updated", result.message, [
        { text: "Continue", onPress: goToSignIn },
      ]);
    } catch (error) {
      AppAlert.alert("Unable to reset password", error instanceof Error ? error.message : "Request a new reset link and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <BackLink label={app.user ? "Back" : "Back to sign in"} onPress={goToSignIn} />
      <View style={{ gap: 16 }}>
        <IconBadge icon="lock-closed-outline" size={52} />
        <Heading title="Choose a new password" subtitle="Your reset link is validated securely by the server." />
        <Card>
          {!token ? (
            <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 12, backgroundColor: colors.warningBg, padding: 12, borderRadius: 14 }}>
              <Ionicons name="warning-outline" size={20} color={colors.warning} />
              <Text style={{ color: colors.warning, flex: 1, lineHeight: 20, fontSize: 14, fontWeight: "600" }}>This link is missing its token. Request a new password-reset email.</Text>
            </View>
          ) : null}
          <Field
            label="New password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={(v) => { setPassword(v); if (errors.password) setErrors((e) => ({ ...e, password: null })); }}
            placeholder="At least 8 characters"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            error={errors.password}
            editable={!busy}
          />
          <Field
            label="Confirm new password"
            icon="lock-closed-outline"
            value={confirm}
            onChangeText={(v) => { setConfirm(v); if (errors.confirm) setErrors((e) => ({ ...e, confirm: null })); }}
            placeholder="Re-enter your password"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            error={errors.confirm}
            editable={!busy}
          />
          <Button title={busy ? "Updating…" : "Update password"} loading={busy} onPress={() => void submit()} disabled={!token} />
        </Card>
      </View>
    </Screen>
  );
}
