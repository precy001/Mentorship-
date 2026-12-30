import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { AppAlert } from "@/src/lib/alert";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Screen, Heading, Card, Button, Chip, SectionHeader, StatTile, ListGroup, ListRow, BackLink } from "@/src/components/UI";
import { backToHome } from "@/src/lib/routes";
import { useApp } from "@/src/context/AppContext";
import { colors } from "@/src/lib/theme";
import { apiGetMembershipCategories, apiUpdateMembership, MembershipCategory } from "@/src/lib/api";
import { PersonalDetailsCard, ProfilePhotoCard } from "@/src/components/ProfileSections";
import { useTheme } from "@/src/context/ThemeContext";
import { AppearanceSetting } from "@/src/components/AppearanceSetting";

export default function Profile() {
  useTheme();
  const app = useApp();
  const [categories, setCategories] = useState<MembershipCategory[]>([]);
  const [categoryId, setCategoryId] = useState(app.user?.categoryId || "");
  const [subcategoryId, setSubcategoryId] = useState(app.user?.subcategoryId || "");
  const [savingMembership, setSavingMembership] = useState(false);
  useEffect(() => { apiGetMembershipCategories().then(setCategories).catch(error => AppAlert.alert("Membership options unavailable", error instanceof Error ? error.message : "Please try again.")); }, []);
  const selectedCategory = categories.find(item => item.id === categoryId);
  const selectedSubcategory = selectedCategory?.subcategories.find(item => item.id === subcategoryId);
  const unchanged = categoryId === (app.user?.categoryId || "") && subcategoryId === (app.user?.subcategoryId || "");
  const saveMembership = async () => {
    if (!selectedCategory || !selectedSubcategory) return AppAlert.alert("Choose your membership", "Select a category and a matching subcategory.");
    try { setSavingMembership(true); await apiUpdateMembership(categoryId, subcategoryId); app.updateMembership({ categoryId, categoryName: selectedCategory.name, categorySlug: selectedCategory.slug, subcategoryId, subcategoryName: selectedSubcategory.name, subcategorySlug: selectedSubcategory.slug }); AppAlert.alert("Membership updated", "Your dashboard will now reflect your selected category."); }
    catch (error) { AppAlert.alert("Update failed", error instanceof Error ? error.message : "Your membership could not be updated."); }
    finally { setSavingMembership(false); }
  };
  // Each tile opens the screen behind its number.
  const openFeature = (slug: string) => router.push({ pathname: "/feature/[slug]", params: { slug } });
  const stats = [
    { label: "Saved resources", value: app.savedResources.length, icon: "book-outline" as const, onPress: () => openFeature("saved") },
    { label: "Saved scholarships", value: app.savedScholarships.length, icon: "school-outline" as const, onPress: () => openFeature("saved") },
    { label: "Appointments", value: app.bookings.filter(b => b.status !== "cancelled").length, icon: "calendar-outline" as const, onPress: () => openFeature("appointments") },
    { label: "Saved grants", value: app.savedGrants.length, icon: "cash-outline" as const, onPress: () => openFeature("saved") },
    // From shared app state, so a check-in saved anywhere shows here straight away.
    { label: "Mood check-ins", value: app.checkins.length, icon: "heart-outline" as const, onPress: () => openFeature("wellness") },
  ];

  return (
    <Screen tabBar>
      <BackLink onPress={backToHome} />
      <Heading title="Your profile" subtitle="Manage your account and personal settings." />

      <ProfilePhotoCard badge={app.user?.subcategoryName || app.user?.categoryName} />

      <PersonalDetailsCard />

      <Card>
        <Heading title="Membership category" small subtitle="You can change your category and subcategory. Your existing profile information will be retained." />
        {app.user?.categoryName ? (
          <View accessible accessibilityLabel={`Current membership: ${app.user.categoryName}${app.user.subcategoryName ? `, ${app.user.subcategoryName}` : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.brandSurface, padding: 12, borderRadius: 14 }}>
            <Ionicons name="ribbon-outline" size={18} color={colors.primary} />
            <Text style={{ color: colors.ink, fontSize: 14, flex: 1 }}>Current: <Text style={{ fontWeight: "800" }}>{app.user.categoryName}{app.user.subcategoryName ? ` · ${app.user.subcategoryName}` : ""}</Text></Text>
          </View>
        ) : null}
        <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 14 }}>Category</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {categories.map(category => <Chip key={category.id} label={category.name} accessibilityRole="radio" selected={categoryId === category.id} onPress={() => { setCategoryId(category.id); setSubcategoryId(""); }} />)}
        </View>
        {selectedCategory ? <>
          <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 14 }}>Subcategory</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {selectedCategory.subcategories.map(subcategory => <Chip key={subcategory.id} label={subcategory.name} accessibilityRole="radio" selected={subcategoryId === subcategory.id} onPress={() => setSubcategoryId(subcategory.id)} />)}
          </View>
        </> : null}
        <Button title={savingMembership ? "Saving…" : "Save membership changes"} loading={savingMembership} onPress={() => void saveMembership()} disabled={!categoryId || !subcategoryId || unchanged} />
        {unchanged ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>Choose a different category or subcategory to save a change.</Text> : null}
      </Card>

      <SectionHeader title="Your activity" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {stats.map(stat => <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} onPress={stat.onPress} />)}
      </View>

      <AppearanceSetting />

      <ListGroup>
        <ListRow icon="heart-outline" title="Saved items" subtitle="Resources, scholarships and grants you’ve saved" onPress={() => router.push({ pathname: "/feature/[slug]", params: { slug: "saved" } })} />
        <ListRow icon="gift-outline" title="Refer a friend" subtitle="Invite friends with your referral code" onPress={() => router.push("/refer")} />
        <ListRow icon="megaphone-outline" title="News & updates" subtitle="Announcements from the Mentorship+ team" onPress={() => router.push("/news")} />
        <ListRow icon="document-text-outline" title="Policy & Guidelines" subtitle="How Mentorship+ works" onPress={() => router.push("/policies")} />
        <ListRow icon="help-circle-outline" title="Help & frequently asked questions" last onPress={() => router.push({ pathname: "/feature/[slug]", params: { slug: "help" } })} />
      </ListGroup>

      <Button title="Log out" icon="log-out-outline" variant="dangerSoft" onPress={() => AppAlert.alert("Log out?", "You will be signed out of your account on this device.", [{ text: "Cancel", style: "cancel" }, { text: "Log out", style: "destructive", onPress: async () => { await app.logout(); /* returns to sign-in automatically (app/_layout.tsx) */ } }])} />
    </Screen>
  );
}
