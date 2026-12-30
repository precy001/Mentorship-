import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { AppAlert } from "@/src/lib/alert";
import { Avatar, Button, Card, Divider, Field, Heading, InfoRow, Pill } from "@/src/components/UI";
import { DatePickerField } from "@/src/components/Forms";
import { PersonViewer } from "@/src/components/PersonViewer";
import { useApp } from "@/src/context/AppContext";
import { colors } from "@/src/lib/theme";
import { apiUpdateProfile, apiUploadProfilePicture } from "@/src/lib/api";
import { normalizePhone, toDateString, validateDateString, validateLength, validatePhone } from "@/src/lib/validation";

/**
 * Your photo, name and email at the top of a profile (members and mentors). Tap the photo to see it full size
 * (with "Change profile picture" there too); the button below changes it directly.
 */
export function ProfilePhotoCard({ badge, fallbackSubtitle = "Member account" }: { badge?: string | null; fallbackSubtitle?: string }) {
  const app = useApp();
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(false);

  const changePicture = async () => {
    if (uploading) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      AppAlert.alert("Photo access needed", "Allow Mentorship+ to access your photo library to choose a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    if (result.canceled || !result.assets[0]?.uri) return;
    const asset = result.assets[0];
    const mimeType = asset.mimeType || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      AppAlert.alert("Unsupported image", "Choose a JPG, PNG, or WebP image.");
      return;
    }
    setUploading(true);
    try {
      const uploaded = await apiUploadProfilePicture(asset.uri, mimeType);
      app.updateAvatar(uploaded.avatarUrl);
      AppAlert.alert("Profile picture updated", "Your new picture is saved to your account.");
    } catch (error) {
      AppAlert.alert("Upload failed", error instanceof Error ? error.message : "Your picture could not be uploaded. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const name = app.user?.name || "Your account";
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Pressable accessibilityRole="imagebutton" accessibilityLabel="View your profile picture" disabled={uploading} onPress={() => setViewing(true)}>
          <Avatar name={app.user?.name} uri={app.user?.avatarUrl} size={80} />
          <View style={{ position: "absolute", right: -6, bottom: -6, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.surface, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={uploading ? "cloud-upload-outline" : "camera"} size={16} color={colors.white} />
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${name}. View your profile picture`} onPress={() => setViewing(true)} style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 20, lineHeight: 28, letterSpacing: -0.3 }} numberOfLines={2}>{name}</Text>
          <Text style={{ color: colors.muted, fontSize: 14 }} numberOfLines={1}>{app.user?.email || fallbackSubtitle}</Text>
          {badge ? <Pill label={badge} tone="blue" /> : null}
        </Pressable>
      </View>
      <Button title={uploading ? "Uploading picture…" : app.user?.avatarUrl ? "Change profile picture" : "Add profile picture"} icon="camera-outline" variant="secondary" size="sm" loading={uploading} onPress={() => void changePicture()} />
      <PersonViewer
        person={viewing ? { name, avatarUrl: app.user?.avatarUrl, caption: badge || undefined } : null}
        onClose={() => setViewing(false)}
        action={{ label: app.user?.avatarUrl ? "Change profile picture" : "Add profile picture", icon: "camera-outline", onPress: () => void changePicture() }}
      />
    </Card>
  );
}

/**
 * Your personal details (members and mentors): name, phone, date of birth (18+), NIN (optional) and school or
 * organisation, saved together.
 */
export function PersonalDetailsCard({ schoolLabel = "School or organisation", showLocation = true }: { schoolLabel?: string; showLocation?: boolean }) {
  const app = useApp();
  const saved = app.user;
  const [name, setName] = useState(saved?.name || "");
  const [phone, setPhone] = useState(saved?.phoneNumber || "");
  const [dob, setDob] = useState(saved?.dateOfBirth || "");
  const [school, setSchool] = useState(saved?.school || "");
  const [nin, setNin] = useState(saved?.nin || "");
  const [savingDetails, setSavingDetails] = useState(false);
  const [showDetailErrors, setShowDetailErrors] = useState(false);
  // Show the stored values again after a save or when the account is reloaded.
  useEffect(() => {
    setName(saved?.name || ""); setPhone(saved?.phoneNumber || ""); setDob(saved?.dateOfBirth || ""); setSchool(saved?.school || ""); setNin(saved?.nin || "");
  }, [saved?.id, saved?.name, saved?.phoneNumber, saved?.dateOfBirth, saved?.school, saved?.nin]);
  const today = new Date();
  // Mentorship+ is for people aged 18 or older (the Terms); the server applies the same rule.
  const youngest = toDateString(new Date(today.getFullYear() - 18, today.getMonth(), today.getDate()));
  const oldest = toDateString(new Date(today.getFullYear() - 120, today.getMonth(), today.getDate()));
  const detailErrors = {
    name: validateLength(name, "Full name", { min: 2, max: 160 }),
    phone: validatePhone(phone, { required: false }),
    dob: dob ? validateDateString(dob, "Date of birth", { min: oldest, max: youngest }) : null,
    school: validateLength(school, schoolLabel, { max: 180, required: false }),
    // Optional; exactly 11 digits when given.
    nin: !nin || /^\d{11}$/.test(nin) ? null : "Your NIN must be exactly 11 digits.",
  };
  const detailsChanged = name.trim() !== (saved?.name || "") || normalizePhone(phone) !== normalizePhone(saved?.phoneNumber || "") || dob !== (saved?.dateOfBirth || "") || school.trim() !== (saved?.school || "") || nin !== (saved?.nin || "");
  const saveDetails = async () => {
    setShowDetailErrors(true);
    if (Object.values(detailErrors).some(Boolean)) return;
    const changes: { displayName?: string; phoneNumber?: string; dateOfBirth?: string; school?: string; nin?: string } = {};
    if (name.trim() !== (saved?.name || "")) changes.displayName = name.trim();
    if (normalizePhone(phone) !== normalizePhone(saved?.phoneNumber || "")) changes.phoneNumber = normalizePhone(phone);
    if (dob && dob !== (saved?.dateOfBirth || "")) changes.dateOfBirth = dob;
    if (school.trim() !== (saved?.school || "")) changes.school = school.trim();
    // An empty NIN removes the stored one.
    if (nin !== (saved?.nin || "")) changes.nin = nin;
    if (!Object.keys(changes).length) return;
    try {
      setSavingDetails(true);
      app.applyAccount(await apiUpdateProfile(changes));
      setShowDetailErrors(false);
      AppAlert.alert("Profile saved", "Your details have been updated.");
    } catch (error) {
      AppAlert.alert("Could not save", error instanceof Error ? error.message : "Please try again.");
    } finally { setSavingDetails(false); }
  };

  return (
    <Card>
      <Heading title="Personal details" small subtitle="Keep your details up to date. Your email address cannot be changed here." />
      <Field label="Full name" value={name} onChangeText={setName} required maxLength={160} autoCapitalize="words" textContentType="name" editable={!savingDetails} error={showDetailErrors ? detailErrors.name : null} />
      <Field label="Phone number" optional value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={24} textContentType="telephoneNumber" placeholder="+2348012345678" editable={!savingDetails} error={showDetailErrors ? detailErrors.phone : null} />
      <DatePickerField label="Date of birth" optional value={dob} onChange={setDob} minDate={oldest} maxDate={youngest} defaultView={`${today.getFullYear() - 20}-01-01`} error={showDetailErrors ? detailErrors.dob : null} />
      <Field label="National Identification Number (NIN)" optional value={nin} onChangeText={v => setNin(v.replace(/\D/g, "").slice(0, 11))} keyboardType="number-pad" maxLength={11} placeholder="11-digit NIN" helper="Optional. Private to your account; it is not shown to mentors or other members." editable={!savingDetails} error={showDetailErrors ? detailErrors.nin : null} />
      <Field label={schoolLabel} optional value={school} onChangeText={setSchool} maxLength={180} editable={!savingDetails} error={showDetailErrors ? detailErrors.school : null} />
      {showLocation ? <>
        <Divider />
        <InfoRow icon="location-outline" label="LGA" value={app.user?.lga || "Not provided"} />
        {app.user?.lcda ? <InfoRow icon="navigate-outline" label="LCDA" value={app.user.lcda} /> : null}
        <InfoRow icon="map-outline" label="State" value={app.user?.state || "—"} />
      </> : null}
      <Button title={savingDetails ? "Saving…" : "Save details"} loading={savingDetails} disabled={!detailsChanged} onPress={() => void saveDetails()} />
    </Card>
  );
}
