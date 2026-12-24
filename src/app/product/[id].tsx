import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DealChip from "../../components/DealChip";
import { ErrorBlock, LoadingBlock } from "../../components/States";
import { addFavorite, getListing, listFavoriteIds, removeFavorite, type Listing } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useCart } from "../../lib/cart";
import { conditionLabel, dealsOf, money, publishedLabel, rateLabel } from "../../lib/format";
import { pictureOf } from "../../lib/images";
import { colors, radius, shadow } from "../../lib/theme";

const STATE_LABELS: Record<string, string> = {
  sold: "اتبيع",
  rented: "اتأجر",
};

export default function ListingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);

  const { session, profile } = useAuth();
  const cart = useCart();

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const [favorite, setFavorite] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!Number.isFinite(id)) throw new Error("رقم الإعلان مش صح");
      setListing(await getListing(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة في تحميل الإعلان");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // The heart shows what is already saved in the database, so it is right even
  // if the favourite was added on the website.
  useEffect(() => {
    let alive = true;
    if (!profile) {
      setFavorite(false);
      return;
    }
    listFavoriteIds(profile.id)
      .then((ids) => {
        if (alive) setFavorite(ids.includes(id));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [profile, id]);

  const photos = useMemo(() => {
    if (!listing) return [];
    const gallery = (listing.product_images ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .filter((row) => pictureOf(row));
    if (gallery.length) return gallery;
    return pictureOf(listing) ? [listing] : [];
  }, [listing]);

  const toggleFavorite = async () => {
    setActionError(null);
    if (!session || !profile) {
      router.push("/auth");
      return;
    }
    const next = !favorite;
    setFavorite(next);
    setFavBusy(true);
    try {
      if (next) await addFavorite(profile.id, id);
      else await removeFavorite(profile.id, id);
    } catch (e) {
      setFavorite(!next);
      setActionError(e instanceof Error ? e.message : "مش قادر أحفظ المفضلة");
    } finally {
      setFavBusy(false);
    }
  };

  const addToCart = () => {
    if (!listing) return;
    setActionError(null);
    cart.add({
      id: String(listing.id),
      title: listing.title,
      image: listing.image || "",
      price: Number(listing.price) || 0,
      city: listing.city || "",
    });
  };

  const back = (
    <Pressable
      onPress={() => router.back()}
      style={[styles.back, { top: insets.top + 10 }]}
      accessibilityRole="button"
      accessibilityLabel="رجوع"
    >
      <Text style={styles.backArrow}>→</Text>
    </Pressable>
  );

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        {back}
        <LoadingBlock text="بنجيب الإعلان..." />
      </View>
    );
  }

  if (error || !listing) {
    return (
      <View style={[styles.screen, styles.center]}>
        {back}
        {error ? (
          <ErrorBlock message={error} onRetry={load} />
        ) : (
          <Text style={styles.missing}>الإعلان ده مش موجود أو اتشال.</Text>
        )}
      </View>
    );
  }

  const hero = photos[photo] ? pictureOf(photos[photo]) : pictureOf(listing);
  const deals = dealsOf(listing.deal);
  const rate = rateLabel(listing.rate);
  const state = STATE_LABELS[listing.listing_state] || "";
  const sellerPicture = pictureOf(listing.seller);
  const sellerName = listing.seller?.name?.trim() || "مستخدم على شات بروكر";
  const reviews = listing.reviews ?? [];
  const reviewAverage = reviews.length
    ? reviews.reduce((sum, review) => sum + (Number(review.rate) || 0), 0) / reviews.length
    : Number(listing.rate) || 0;
  const inCart = cart.has(listing.id);

  const facts: { label: string; value: string }[] = [];
  if (listing.city) facts.push({ label: "المدينة", value: listing.city });
  if (listing.category?.title) facts.push({ label: "القسم", value: listing.category.title });
  if (conditionLabel(listing.condition))
    facts.push({ label: "الحالة", value: conditionLabel(listing.condition) });
  if (publishedLabel(listing.created_at))
    facts.push({ label: "النشر", value: publishedLabel(listing.created_at) });
  if (listing.rooms) facts.push({ label: "الغرف", value: String(listing.rooms) });
  if (listing.size_m2) facts.push({ label: "المساحة", value: `${listing.size_m2} م²` });

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 108 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroWrap}>
          {hero ? (
            <Image source={hero} style={styles.hero} resizeMode="cover" />
          ) : (
            <View style={[styles.hero, styles.noHero]}>
              <Text style={styles.noHeroText}>مفيش صورة للإعلان ده</Text>
            </View>
          )}
          {back}
          <View style={styles.heroChips}>
            {state ? (
              <View style={styles.stateChip}>
                <Text style={styles.stateText}>{state}</Text>
              </View>
            ) : null}
            {deals.map((deal) => (
              <DealChip key={deal} deal={deal} />
            ))}
          </View>
        </View>

        {photos.length > 1 ? (
          <View style={styles.thumbs}>
            {photos.map((row, index) => {
              const source = pictureOf(row);
              return (
                <Pressable
                  key={`thumb-${index}`}
                  onPress={() => setPhoto(index)}
                  style={[styles.thumb, index === photo && styles.thumbActive]}
                >
                  {source ? (
                    <Image source={source} style={styles.thumbImage} resizeMode="cover" />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={styles.body}>
          <Text style={styles.title}>{listing.title}</Text>

          <View style={styles.priceRow}>
            <Text style={styles.price}>{money(listing.price)}</Text>
            <Text style={styles.currency}>ج.م</Text>
          </View>

          <View style={styles.facts}>
            {facts.map((fact, index) => (
              <View
                key={fact.label}
                style={[styles.factRow, index === facts.length - 1 && styles.factRowLast]}
              >
                <Text style={styles.factValue}>{fact.value}</Text>
                <Text style={styles.factLabel}>{fact.label}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.sectionTitle}>الوصف</Text>
          <Text style={styles.description}>
            {listing.description?.trim() || "صاحب الإعلان مكتبش وصف."}
          </Text>

          <Text style={styles.sectionTitle}>صاحب الإعلان</Text>
          <View style={styles.seller}>
            {sellerPicture ? (
              <Image source={sellerPicture} style={styles.avatar} resizeMode="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarLetter}>{sellerName.slice(0, 1)}</Text>
              </View>
            )}
            <View style={styles.sellerText}>
              <View style={styles.sellerNameRow}>
                <Text style={styles.sellerName} numberOfLines={1}>
                  {sellerName}
                </Text>
                {listing.seller?.is_verified ? (
                  <View style={styles.verified}>
                    <Text style={styles.verifiedText}>موثّق</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.sellerHint}>بيعلن على شات بروكر</Text>
            </View>
          </View>

          <View style={styles.reviewsHead}>
            <Text style={styles.sectionTitle}>التقييمات</Text>
            {reviews.length ? (
              <Text style={styles.reviewAverage}>
                ★ {reviewAverage.toFixed(1)} · {reviews.length} تقييم
              </Text>
            ) : null}
          </View>

          {reviews.length ? (
            <View style={styles.reviewsCard}>
              {reviews.map((review, index) => (
                <View
                  key={`review-${index}`}
                  style={[styles.review, index === reviews.length - 1 && styles.reviewLast]}
                >
                  <View style={styles.reviewTop}>
                    <Text style={styles.reviewAuthor}>{review.author_name}</Text>
                    <Text style={styles.reviewStars}>{"★".repeat(Math.max(0, Math.min(5, Math.round(Number(review.rate) || 0))))}</Text>
                  </View>
                  {review.title ? <Text style={styles.reviewTitle}>{review.title}</Text> : null}
                  {review.description ? (
                    <Text style={styles.reviewText}>{review.description}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.noReviews}>
              {rate ? `متوسط التقييم ★ ${rate} — لسه مفيش تعليقات مكتوبة.` : "لسه مفيش تقييمات على الإعلان ده."}
            </Text>
          )}

          {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

          <Text style={styles.note}>
            المحادثة والدفع هيتضافوا في المراحل الجاية.
          </Text>
        </View>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + 10 }]}>
        <Pressable
          onPress={toggleFavorite}
          disabled={favBusy}
          style={({ pressed }) => [
            styles.heartButton,
            favorite && styles.heartButtonOn,
            (pressed || favBusy) && { opacity: 0.8 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={favorite ? "شيل من المفضلة" : "أضف للمفضلة"}
        >
          <Text style={[styles.heart, favorite && styles.heartOn]}>
            {favorite ? "♥" : "♡"}
          </Text>
        </Pressable>

        <Pressable
          onPress={addToCart}
          disabled={inCart}
          style={({ pressed }) => [
            styles.cartButton,
            inCart && styles.cartButtonDone,
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={[styles.cartButtonText, inCart && styles.cartButtonTextDone]}>
            {inCart ? "في العربة ✓" : "أضف للعربة"}
          </Text>
        </Pressable>

        <View style={styles.barPrice}>
          <Text style={styles.barPriceValue}>{money(listing.price)}</Text>
          <Text style={styles.barPriceCurrency}>ج.م</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pink },
  center: { justifyContent: "center" },
  back: {
    position: "absolute",
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
    shadowColor: "#08324b",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  backArrow: { color: colors.navy, fontSize: 20, fontWeight: "900", marginTop: -2 },
  heroWrap: { position: "relative" },
  hero: { width: "100%", aspectRatio: 1.3, backgroundColor: colors.navy },
  noHero: { alignItems: "center", justifyContent: "center" },
  noHeroText: { color: colors.pink, fontSize: 14 },
  heroChips: { position: "absolute", bottom: 34, right: 14, gap: 6, alignItems: "flex-end" },
  stateChip: {
    backgroundColor: colors.danger,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stateText: { color: "#ffffff", fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  thumbs: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  thumb: {
    width: 62,
    height: 62,
    borderRadius: radius.sm,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbActive: { borderColor: colors.gold },
  thumbImage: { width: "100%", height: "100%" },
  body: {
    backgroundColor: colors.pink,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "900",
    lineHeight: 30,
    textAlign: "right",
    writingDirection: "rtl",
  },
  priceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 6, marginTop: 10 },
  price: { color: colors.navy, fontSize: 28, fontWeight: "900" },
  currency: { color: colors.gold, fontSize: 15, fontWeight: "800" },
  facts: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    marginTop: 16,
    ...shadow,
  },
  factRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  factRowLast: { borderBottomWidth: 0 },
  factLabel: { color: colors.muted, fontSize: 13, writingDirection: "rtl" },
  factValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    writingDirection: "rtl",
    textAlign: "right",
    flexShrink: 1,
    marginLeft: 12,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 22,
    marginBottom: 8,
  },
  description: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 24,
    textAlign: "right",
    writingDirection: "rtl",
  },
  seller: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 12,
    ...shadow,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.pink },
  avatarFallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.navy },
  avatarLetter: { color: colors.gold, fontSize: 20, fontWeight: "900" },
  sellerText: { flex: 1 },
  sellerNameRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  sellerName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
    flexShrink: 1,
  },
  verified: {
    backgroundColor: colors.cream,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  verifiedText: { color: colors.navy, fontSize: 10, fontWeight: "800" },
  sellerHint: {
    color: colors.muted,
    fontSize: 12,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 2,
  },
  reviewsHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  reviewAverage: { color: colors.gold, fontSize: 13, fontWeight: "800", marginTop: 14 },
  reviewsCard: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    ...shadow,
  },
  review: {
    paddingVertical: 12,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  reviewLast: { borderBottomWidth: 0 },
  reviewTop: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  reviewAuthor: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  reviewStars: { color: colors.gold, fontSize: 12 },
  reviewTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
  },
  reviewText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 21,
    textAlign: "right",
    writingDirection: "rtl",
  },
  noReviews: {
    color: colors.muted,
    fontSize: 13,
    textAlign: "right",
    writingDirection: "rtl",
    lineHeight: 21,
  },
  actionError: {
    color: colors.danger,
    fontSize: 13,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 12,
  },
  note: {
    color: colors.muted,
    fontSize: 12,
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 20,
  },
  missing: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  heartButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  heartButtonOn: { borderColor: colors.gold, backgroundColor: colors.cream },
  heart: { fontSize: 22, color: colors.navy },
  heartOn: { color: colors.danger },
  cartButton: {
    flex: 1,
    backgroundColor: colors.navy,
    borderRadius: radius.sm,
    paddingVertical: 14,
    alignItems: "center",
  },
  cartButtonDone: { backgroundColor: colors.cream },
  cartButtonText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  cartButtonTextDone: { color: colors.navy },
  barPrice: { alignItems: "flex-start" },
  barPriceValue: { color: colors.navy, fontSize: 17, fontWeight: "900" },
  barPriceCurrency: { color: colors.gold, fontSize: 11, fontWeight: "700" },
});
