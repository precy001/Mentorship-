import React, { useCallback, useState } from "react";
import { Linking, Share, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Screen, Heading, BackLink, Card, Button, ButtonRow, IconBadge, StatTile, LoadingBlock, ErrorState } from "@/src/components/UI";
import { colors } from "@/src/lib/theme";
import { useApp } from "@/src/context/AppContext";
import { leaveScreen } from "@/src/lib/routes";
import { errorMessage } from "@/src/lib/feedback";
import { apiMyReferral, referralLink, type MyReferral } from "@/src/lib/api";
import { displayReferralCode, referralMessage, whatsAppShareUrl } from "@/src/lib/referral";
import { useTheme } from "@/src/context/ThemeContext";

/**
 * Refer a friend. Everyone has a personal code; friends enter it when they sign up (or it is filled in for them
 * when they open the shared link). The count of friends who joined updates each time the screen is shown.
 */
export default function ReferScreen() {
  useTheme();
  const app = useApp();
  const [data, setData] = useState<MyReferral | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiMyReferral());
      setError("");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const message = data ? referralMessage({ code: data.code, link: referralLink(data.linkPath) }) : "";
  const shareOnWhatsApp = async () => {
    try {
      await Linking.openURL(whatsAppShareUrl(message));
    } catch {
      // No WhatsApp on this phone: the share sheet still offers SMS, email and other apps.
      await shareAnywhere();
    }
  };
  const shareAnywhere = async () => {
    try { await Share.share({ title: "Join me on Mentorship+", message }); } catch { /* the person closed the share sheet */ }
  };

  return (
    <Screen onRefresh={load} refreshing={loading && !!data}>
      <BackLink onPress={() => leaveScreen(app.user?.role)} />
      <Heading title="Refer a friend" subtitle="Invite friends to Mentorship+. They sign up with your code, and you’ll see here when they join." />

      {loading && !data ? <LoadingBlock label="Getting your referral code…" /> : null}
      {error && !data ? <ErrorState title="Couldn’t load your code" message={error} onRetry={() => void load()} /> : null}

      {data ? (
        <>
          <Card style={{ alignItems: "center", gap: 12, paddingVertical: 24 }}>
            <IconBadge icon="gift-outline" size={52} />
            <Text style={{ color: colors.muted, fontSize: 14 }}>Your referral code</Text>
            <Text selectable accessibilityLabel={`Your referral code is ${data.code.split("").join(" ")}`} style={{ color: colors.ink, fontSize: 32, lineHeight: 40, fontWeight: "900", letterSpacing: 4 }}>
              {displayReferralCode(data.code)}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center", lineHeight: 16 }}>
              Friends enter this code when they fill in their details. Press and hold to copy it.
            </Text>
          </Card>

          <ButtonRow>
            <Button title="WhatsApp" icon="logo-whatsapp" grow onPress={() => void shareOnWhatsApp()} />
            <Button title="Share" icon="share-social-outline" variant="secondary" grow onPress={() => void shareAnywhere()} />
          </ButtonRow>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            <StatTile label="Friends joined" value={data.joined} icon="people-outline" tone="green" />
            <StatTile label="Waiting to confirm email" value={data.pending} icon="mail-unread-outline" tone="amber" />
          </View>

          <Card style={{ gap: 8 }}>
            <Text style={{ color: colors.ink, fontWeight: "800" }}>How it works</Text>
            <Text style={{ color: colors.muted, lineHeight: 20 }}>1. Share your code or link with a friend.</Text>
            <Text style={{ color: colors.muted, lineHeight: 20 }}>2. They install Mentorship+ and sign up with your code.</Text>
            <Text style={{ color: colors.muted, lineHeight: 20 }}>3. Once they confirm their email, they count as joined and you get a notification.</Text>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>Sign-up is open in areas that have partnered with Dabyles.</Text>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
