import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import DealChip from "./DealChip";
import { dealsOf, money, rateLabel } from "../lib/format";
import { pictureOf } from "../lib/images";
import type { Listing } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

export default function ProductCard({ listing, onPress }: { listing: Listing; onPress: () => void }) {
  const picture = pictureOf(listing);
  const deals = dealsOf(listing.deal).slice(0, 2);
  const rate = rateLabel(listing.rate);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={listing.title}
    >
      <View style={styles.imageWrap}>
        {picture ? (
          <Image source={picture} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={[styles.image, styles.noImage]}>
            <Text style={styles.noImageText}>مفيش صورة</Text>
          </View>
        )}
        <View style={styles.chips}>
          {deals.map((deal) => (
            <DealChip key={deal} deal={deal} compact />
          ))}
        </View>
        {rate ? (
          <View style={styles.ratePill}>
            <Text style={styles.rateText}>★ {rate}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {listing.title}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{money(listing.price)}</Text>
          <Text style={styles.currency}>ج.م</Text>
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {[listing.city, listing.category?.title].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    overflow: "hidden",
    ...shadow,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  imageWrap: { position: "relative" },
  image: { width: "100%", aspectRatio: 1, backgroundColor: colors.pink },
  noImage: { alignItems: "center", justifyContent: "center" },
  noImageText: { color: colors.muted, fontSize: 12 },
  chips: { position: "absolute", top: 8, right: 8, gap: 4, alignItems: "flex-end" },
  ratePill: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(8,50,75,0.82)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
  },
  rateText: { color: "var(--ink-on-inverse)", fontSize: 11, fontWeight: "700" },
  body: { padding: 10, gap: 4 },
  title: { color: colors.text, fontSize: 13, fontWeight: "700", lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  priceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 4 },
  price: { color: colors.navy, fontSize: 16, fontWeight: "900" },
  currency: { color: colors.gold, fontSize: 11, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
});
