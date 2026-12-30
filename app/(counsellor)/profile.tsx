import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Screen, Heading, Card, Button, Pill, BackLink, ListGroup, ListRow, LoadingBlock } from "@/src/components/UI";
import { AppAlert } from "@/src/lib/alert";
import { colors } from "@/src/lib/theme";
import { useApp } from "@/src/context/AppContext";
import { useTheme } from "@/src/context/ThemeContext";
import { apiCounsellorMe, CounsellorSelf } from "@/src/lib/api";
import { PersonalDetailsCard, ProfilePhotoCard } from "@/src/components/ProfileSections";
import { AppearanceSetting } from "@/src/components/AppearanceSetting";

/**
 * The mentor's own profile: photo (members they mentor see it), personal details, their mentoring topics (assigned
 * by an administrator), appearance and sign out. The same photo and details cards as the member profile.
 */
export default function MentorProfile() {
  useTheme();
  const app = useApp();
  const [me, setMe] = useState<CounsellorSelf | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    apiCounsellorMe()
      .then((value) => { if (active) setMe(value); })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(counsellor)"));
  const signOut = () => AppAlert.alert("Log out?", "You will be signed out of your account on this device.", [
    { text: "Cancel", style: "cancel" },
    // Signing out returns to the sign-in screen automatically (app/_layout.tsx).
    { text: "Log out", style: "destructive", onPress: async () => { await app.logout(); } },
  ]);

  return (
    <Screen>
      <BackLink label="Workspace" onPress={back} />
      <Heading title="Your profile" subtitle="Your photo and details. Members you mentor see your name and profile picture." />

      <ProfilePhotoCard badge="Mentor" fallbackSubtitle="Mentor account" />

      <PersonalDetailsCard schoolLabel="Organisation or school" />

      <Card>
        <Heading title="Your mentoring topics" small subtitle="Members are matched with you for these topics. An administrator assigns them." />
        {loading ? <LoadingBlock label="Loading your topics…" /> : me?.topics.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {me.topics.map((topic) => <Pill key={topic.id} label={topic.name} tone="blue" />)}
          </View>
        ) : (
          <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>No topics yet. Ask your LGA administrator to assign your topics so members can be matched with you.</Text>
        )}
      </Card>

      <AppearanceSetting />

      <ListGroup>
        <ListRow icon="megaphone-outline" title="News & updates" subtitle="Announcements from the Mentorship+ team" onPress={() => router.push("/news")} />
        <ListRow icon="gift-outline" title="Refer a friend" subtitle="Invite people to Mentorship+" onPress={() => router.push("/refer")} />
        <ListRow icon="document-text-outline" title="Policy & Guidelines" subtitle="How Mentorship+ works" onPress={() => router.push("/policies")} last />
      </ListGroup>

      <Button title="Log out" icon="log-out-outline" variant="dangerSoft" onPress={signOut} />
    </Screen>
  );
}
