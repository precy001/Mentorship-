import React, { useRef, useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, shadows, spacing } from "@/src/lib/theme";
import { formatShortDate } from "@/src/lib/format";
import { excerpt } from "@/src/lib/newsFeed";
import type { NewsPost } from "@/src/lib/api";

const GAP = 12;
/** How much of the next card shows at the edge, so it is clear the row can be swiped. */
const PEEK = 26;
/** The row runs to the edges of the screen (past the page margin), so cards slide in from the edge. */
const BLEED = spacing.xl;
/** Room above and below the cards for their shadows, which a scroll view would otherwise cut off. */
const SHADOW_TOP = 12;
const SHADOW_BOTTOM = 30;

/**
 * A swipeable row of cards for the top of Home. Each card is a page; the dots below show where you are and can be
 * tapped. With a single card it is just that card (no dots, no swiping). Built on ScrollView: no extra packages.
 */
export function HomeCarousel({ children, footerAction }: {
  children: React.ReactNode;
  /** A link shown beside the dots, for example "See all news". */
  footerAction?: { label: string; onPress: () => void };
}) {
  const slides = React.Children.toArray(children).filter(Boolean);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const count = slides.length;
  const slideWidth = count > 1 ? Math.max(width - PEEK, 0) : width;
  const step = slideWidth + GAP;
  const lastOffset = Math.max(count * slideWidth + (count - 1) * GAP - width, 0);
  const offsets = slides.map((_, i) => Math.min(i * step, lastOffset));
  const current = Math.min(index, count - 1);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    // The nearest page; the last page sits flush right, so it counts once scrolled past halfway to it.
    let nearest = 0;
    offsets.forEach((offset, i) => { if (Math.abs(offset - x) < Math.abs(offsets[nearest] - x)) nearest = i; });
    if (nearest !== index) setIndex(nearest);
  };
  const goTo = (i: number) => {
    setIndex(i);
    scrollRef.current?.scrollTo({ x: offsets[i] ?? 0, animated: true });
  };

  // The same outer view in every case, so its size is always measured (also when news arrives after the first draw).
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ gap: 10 }}>
      {count <= 1 ? slides : null}
      {count > 1 && width > 0 ? (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToOffsets={offsets}
          disableIntervalMomentum
          onScroll={onScroll}
          scrollEventThrottle={32}
          style={{ marginHorizontal: -BLEED, marginTop: -SHADOW_TOP, marginBottom: -SHADOW_BOTTOM }}
          contentContainerStyle={{ gap: GAP, paddingHorizontal: BLEED, paddingTop: SHADOW_TOP, paddingBottom: SHADOW_BOTTOM }}
        >
          {slides.map((slide, i) => (
            <View key={i} style={{ width: slideWidth }}>
              {slide}
            </View>
          ))}
        </ScrollView>
      ) : null}
      {count > 1 ? <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          {slides.map((_, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Card ${i + 1} of ${count}`}
              accessibilityState={{ selected: i === current }}
              onPress={() => goTo(i)}
              hitSlop={6}
              style={{ paddingVertical: 10, paddingHorizontal: 3 }}
            >
              <View style={{ width: i === current ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === current ? colors.primary : colors.line }} />
            </Pressable>
          ))}
        </View>
        {footerAction ? (
          <Pressable accessibilityRole="button" onPress={footerAction.onPress} hitSlop={8} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32, opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 13 }}>{footerAction.label}</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.primary} />
          </Pressable>
        ) : null}
      </View> : null}
    </View>
  );
}

/** A News & updates post as a Home carousel card, in the same style as the "A thought for today" card. */
export function NewsSlide({ item, isNew, onPress }: { item: NewsPost; isNew: boolean; onPress: () => void }) {
  const date = formatShortDate(item.publishedAt);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`News and updates. ${isNew ? "New. " : ""}${item.title}. ${date}.`}
      accessibilityHint="Opens this update"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1, borderRadius: 24, padding: 22, gap: 10, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.primary,
        ...shadows.raised, opacity: pressed ? 0.94 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={item.pinned ? "pin-outline" : "megaphone-outline"} size={22} color={colors.white} />
        </View>
        {isNew || item.pinned ? (
          <View style={{ backgroundColor: isNew ? colors.mint : "rgba(255,255,255,0.18)", borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ color: isNew ? colors.navy : colors.white, fontWeight: "800", fontSize: 12 }}>{isNew ? "New" : "Pinned"}</Text>
          </View>
        ) : null}
      </View>
      <Text style={{ color: colors.mint, fontWeight: "700", fontSize: 13 }}>News & updates{date ? ` · ${date}` : ""}</Text>
      <Text numberOfLines={2} style={{ color: colors.white, fontSize: 22, lineHeight: 29, fontWeight: "800", letterSpacing: -0.4 }}>{item.title}</Text>
      <Text numberOfLines={2} style={{ color: colors.onDark, fontSize: 14, lineHeight: 21 }}>{excerpt(item.body, 140)}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginTop: "auto" }}>
        <Text style={{ color: colors.mint, fontWeight: "800", fontSize: 14 }}>Read update</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.mint} />
      </View>
    </Pressable>
  );
}
