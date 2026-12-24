import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ProductCard from "../components/ProductCard";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/States";
import { getCategories, getListings, type Category, type Listing } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { colors, radius } from "../lib/theme";

type Mode = "first" | "refresh" | "switch";

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const { count } = useCart();

  const [listings, setListings] = useState<Listing[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (categoryId: number | null, mode: Mode) => {
    if (mode === "first") setLoading(true);
    if (mode === "switch") setBusy(true);
    if (mode === "refresh") setRefreshing(true);
    setError(null);
    try {
      const rows = await getListings(categoryId);
      setListings(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة في تحميل الإعلانات");
    } finally {
      setLoading(false);
      setBusy(false);
      setRefreshing(false);
    }
  }, []);

  // Categories are only the filter row: if that request fails the grid still works.
  useEffect(() => {
    let alive = true;
    getCategories()
      .then((rows) => {
        if (alive) setCategories(rows);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    load(selected, listings.length === 0 ? "first" : "switch");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, load]);

  const header = (
    <View>
      <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>ش</Text>
          </View>
          <View style={styles.brandText}>
            <Text style={styles.brand}>شات بروكر</Text>
            <Text style={styles.tagline}>سوق المستعمل في مصر</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => router.push("/favorites")}
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          >
            <Text style={styles.actionText}>♡ المفضلة</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/cart")}
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          >
            <Text style={styles.actionText}>
              العربة{count > 0 ? ` (${count})` : ""}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/auth")}
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          >
            <Text style={styles.actionText} numberOfLines={1}>
              {session ? (profile?.name || "حسابي") : "دخول"}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.filters}>
        <View style={styles.filtersRow}>
          <Pressable
            onPress={() => setSelected(null)}
            style={[styles.chip, selected === null && styles.chipActive]}
          >
            <Text style={[styles.chipText, selected === null && styles.chipTextActive]}>الكل</Text>
          </Pressable>
          {categories.map((category) => {
            const active = selected === category.id;
            return (
              <Pressable
                key={category.id}
                onPress={() => setSelected(category.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {category.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>
          {selected === null ? "أحدث الإعلانات" : "إعلانات القسم"}
        </Text>
        {busy ? <ActivityIndicator color={colors.navy} /> : null}
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={listings}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        ListHeaderComponent={header}
        columnWrapperStyle={styles.column}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        renderItem={({ item }) => (
          <ProductCard
            listing={item}
            onPress={() => router.push(`/product/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingBlock />
          ) : error ? (
            <ErrorBlock message={error} onRetry={() => load(selected, "first")} />
          ) : (
            <EmptyBlock text="مفيش إعلانات في القسم ده دلوقتي. جرّب قسم تاني أو اسحب لتحت لتحديث الصفحة." />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(selected, "refresh")}
            tintColor={colors.navy}
            colors={[colors.navy]}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pink },
  list: { paddingHorizontal: 12, paddingBottom: 24 },
  column: { gap: 12, paddingBottom: 12 },
  header: {
    backgroundColor: colors.navy,
    marginHorizontal: -12,
    paddingHorizontal: 18,
    paddingBottom: 20,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  brandRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  logo: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: colors.navy, fontSize: 24, fontWeight: "900" },
  brandText: { flex: 1 },
  brand: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  actions: {
    flexDirection: "row-reverse",
    gap: 8,
    marginTop: 14,
  },
  action: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 20,
    paddingHorizontal: 13,
    paddingVertical: 7,
    maxWidth: 140,
  },
  actionPressed: { opacity: 0.75 },
  actionText: { color: "#ffffff", fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  tagline: {
    color: colors.goldSoft,
    fontSize: 12,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 2,
  },
  filters: { marginTop: 14 },
  filtersRow: {
    gap: 8,
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    alignItems: "center",
  },
  chip: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { color: colors.navy, fontSize: 13, fontWeight: "700", writingDirection: "rtl" },
  chipTextActive: { color: "#ffffff" },
  sectionRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 10,
    marginHorizontal: 2,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
});
