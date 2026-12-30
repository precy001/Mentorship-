import React, { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppAlert } from "@/src/lib/alert";
import { Screen, Button, Card, BackLink, Heading, StepProgress, ErrorState, LoadingBlock, EmptyState, SearchField, closeKeyboard } from "@/src/components/UI";
import { colors, radii, spacing, type } from "@/src/lib/theme";
import { ApiError, apiGetServiceLcdas, apiGetServiceLgas, apiGetSignUpAreas, SignUpArea } from "@/src/lib/api";
import { areaMatches, areaShortName, areaTitle } from "@/src/lib/areas";
import { useTheme } from "@/src/context/ThemeContext";

const keyOf = (area: SignUpArea) => `${area.state}::${area.lga}::${area.lcda}`;

/**
 * Sign-up step 1: one list of every LGA/LCDA (Lagos's 57), searchable, in the style "IKORODU (Ijede)". Areas in
 * LGAs that have partnered with Dabyles can be chosen; the rest are listed as coming soon.
 */
export default function RegisterLga() {
  useTheme();
  // A referral link opens this screen with ?ref=CODE; the code is carried to the next step and filled in there.
  const { ref } = useLocalSearchParams<{ ref?: string }>();
  const [areas, setAreas] = useState<SignUpArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let next: SignUpArea[];
      try {
        next = (await apiGetSignUpAreas()).areas;
      } catch (failure) {
        // A server without the single list yet: build the open areas from the older LGA and LCDA lists.
        if (!(failure instanceof ApiError && failure.status === 404)) throw failure;
        const { lgas } = await apiGetServiceLgas();
        const lists = await Promise.all(lgas.map((item) => apiGetServiceLcdas(item.state, item.lga)));
        next = lists.flatMap((list) => list.lcdas.map((area) => ({ state: area.state, lga: area.lga, lcda: area.lcda, open: true })));
      }
      setAreas(next);
      setError("");
      // An administrator may have switched off the area the person already picked.
      setSelected((current) => (current && next.some((area) => area.open && keyOf(area) === current) ? current : null));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Service areas could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch whenever the screen is shown, so admin changes appear without rebuilding or reinstalling the app.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const visible = useMemo(() => areas.filter((area) => areaMatches(area, search)), [areas, search]);
  const open = visible.filter((area) => area.open);
  const soon = visible.filter((area) => !area.open);
  const openLgas = [...new Set(areas.filter((area) => area.open).map((area) => area.lga))];
  const chosen = areas.find((area) => area.open && keyOf(area) === selected) ?? null;

  const choose = (area: SignUpArea) => {
    if (!area.open) {
      AppAlert.alert("Not open yet", `Sign-up isn’t open in ${areaShortName(area)} (${area.lga} LGA) yet. Mentorship+ opens in more areas as their LGAs partner with Dabyles.`);
      return;
    }
    if (keyOf(area) !== selected) setConfirmed(false);
    setSelected(keyOf(area));
  };

  const continueNext = async () => {
    if (!chosen) return AppAlert.alert("Choose your area", "Select the LGA or LCDA where you live.");
    if (!confirmed) return AppAlert.alert("Confirm your area", "Please confirm that the selected LGA/LCDA is correct.");
    // The search box may still have the keyboard open: let it close before the next screen slides in.
    await closeKeyboard();
    router.push({
      pathname: "/register-biodata",
      params: { state: chosen.state, lga: chosen.lga, lcda: chosen.lcda, ...(typeof ref === "string" && ref.trim() ? { ref: ref.trim() } : {}) },
    });
  };

  const row = (area: SignUpArea, index: number, list: SignUpArea[]) => {
    const active = keyOf(area) === selected;
    return (
      <Pressable
        key={keyOf(area)}
        onPress={() => choose(area)}
        accessibilityRole="radio"
        accessibilityLabel={`${areaTitle(area)}${area.open ? "" : ", not open for sign-up yet"}`}
        accessibilityState={{ selected: active, checked: active, disabled: !area.open }}
        style={({ pressed }) => ({
          minHeight: 56, paddingHorizontal: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.md,
          backgroundColor: active ? colors.brandSurface : pressed ? colors.surfaceSecondary : "transparent",
          borderBottomWidth: index === list.length - 1 ? 0 : 1, borderBottomColor: colors.divider,
        })}
      >
        <Text style={{ ...type.callout, flex: 1, color: area.open ? colors.ink : colors.muted }} numberOfLines={2}>
          <Text style={{ fontWeight: "800" }}>{area.lga.toUpperCase()}</Text> ({areaShortName(area)})
        </Text>
        {area.open ? (
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: active ? colors.primary : colors.radioBorder, backgroundColor: active ? colors.primary : "transparent", alignItems: "center", justifyContent: "center" }}>
            {active ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
          </View>
        ) : (
          <Text style={{ ...type.caption, color: colors.muted }}>Coming soon</Text>
        )}
      </Pressable>
    );
  };

  return (
    <Screen>
      <BackLink />
      <StepProgress step={1} total={2} label="Your location" />
      <Heading title="Where do you live?" subtitle="Choose your LGA or LCDA from the list, or search for it. You’ll complete your profile next." />

      {openLgas.length ? (
        <Card style={{ flexDirection: "row", gap: spacing.md, alignItems: "flex-start", backgroundColor: colors.brandSurface, borderColor: colors.brandSurface }}>
          <Ionicons name="information-circle-outline" size={20} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={{ ...type.callout, color: colors.ink, flex: 1 }}>
            Sign-up is open in LGAs that have partnered with Dabyles: currently {openLgas.map((lga) => `${lga} LGA`).join(", ")}. Other areas are listed as coming soon.
          </Text>
        </Card>
      ) : null}

      <SearchField value={search} onChangeText={setSearch} placeholder="Search, e.g. Ijede or Ikorodu" accessibilityLabel="Search LGAs and LCDAs" />

      {loading && !areas.length ? <LoadingBlock label="Loading LGAs and LCDAs…" /> : null}
      {!!error && !loading ? <ErrorState title="Locations unavailable" message={error} onRetry={() => void load()} /> : null}
      {!loading && !error && !areas.length ? (
        <EmptyState icon="location-outline" title="No areas available yet" message="No registration areas are currently enabled. Please contact Mentorship+ support." />
      ) : null}

      {open.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ ...type.calloutStrong, color: colors.ink }}>Open for sign-up · {open.length}</Text>
          <View accessibilityRole="radiogroup" style={{ borderRadius: radii.lg, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.surface, overflow: "hidden" }}>
            {open.map(row)}
          </View>
        </View>
      ) : null}

      {chosen ? (
        <Card style={{ gap: spacing.md }}>
          <Text style={{ ...type.callout, color: colors.muted }}>Your area</Text>
          <Text style={{ ...type.headline, color: colors.ink }}>{areaTitle(chosen)}</Text>
          <Pressable
            onPress={() => setConfirmed((value) => !value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 }}
          >
            <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: confirmed ? colors.primary : colors.surface, borderWidth: 1.5, borderColor: confirmed ? colors.primary : colors.controlBorder, alignItems: "center", justifyContent: "center" }}>
              {confirmed ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
            </View>
            <Text style={{ ...type.callout, color: colors.ink, flex: 1 }}>I confirm that this is my correct LGA/LCDA.</Text>
          </Pressable>
          <Button title="Continue to profile" onPress={() => void continueNext()} disabled={!confirmed} />
        </Card>
      ) : null}

      {soon.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ ...type.calloutStrong, color: colors.ink }}>Coming soon · {soon.length}</Text>
          <View style={{ borderRadius: radii.lg, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.surface, overflow: "hidden" }}>
            {soon.map(row)}
          </View>
        </View>
      ) : null}

      {search.trim() && !visible.length && areas.length ? (
        <Card><Text style={{ ...type.callout, color: colors.muted, textAlign: "center" }}>No LGA or LCDA matches “{search.trim()}”.</Text></Card>
      ) : null}

      {!chosen ? <Button title="Continue to profile" onPress={() => void continueNext()} disabled={loading || !!error || !areas.some((area) => area.open)} /> : null}
    </Screen>
  );
}
