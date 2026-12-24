import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ProductCard from "../components/ProductCard";
import ScreenHeader from "../components/ScreenHeader";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/States";
import { listFavorites, type Listing } from "../lib/api";
import { useAuth } from "../lib/auth";
import { colors, radius, shadow } from "../lib/theme";

export default function FavoritesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ready, session, profile } = useAuth();

  const [items, setItems] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "first" | "refresh") => {
      if (!profile) {
        setItems([]);
        return;
      }
      if (mode === "first") setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        setItems(await listFavorites(profile.id));
      } catch (e) {
        setError(e instanceof Error ? e.message : "مش قادر أجيب المفضلة");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [profile]
  );

  useEffect(() => {
    if (ready) load("first");
  }, [ready, profile, load]);

  // Coming back from a product page after un-favouriting something.
  useFocusEffect(
    useCallback(() => {
      if (ready && profile) load("refresh");
    }, [ready, profile, load])
  );

  if (ready && !session) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="المفضلة" />
        <View style={styles.body}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>المفضلة بتحتاج حساب</Text>
            <Text style={styles.cardText}>
              سجّل دخولك الأول، وبعدها أي إعلان بتضيفه للمفضلة هنا بيظهر على الموقع
              كمان — نفس الحساب ونفس البيانات.
            </Text>
            <Pressable
              onPress={() => router.push("/auth")}
              style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.buttonText}>تسجيل الدخول</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="المفضلة" subtitle="نفس مفضلة الموقع" />
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        renderItem={({ item }) => (
          <ProductCard listing={item} onPress={() => router.push(`/product/${item.id}`)} />
        )}
        ListEmptyComponent={
          loading || !ready ? (
            <LoadingBlock text="بنجيب المفضلة..." />
          ) : error ? (
            <ErrorBlock message={error} onRetry={() => load("first")} />
          ) : (
            <EmptyBlock text="مفيش حاجة في المفضلة لسه. دوس على القلب في أي إعلان وهتلاقيه هنا." />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load("refresh")}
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
  body: { padding: 16 },
  list: { paddingHorizontal: 12, paddingTop: 12 },
  column: { gap: 12, paddingBottom: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 18,
    gap: 10,
    ...shadow,
  },
  cardTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  cardText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 22,
    textAlign: "right",
    writingDirection: "rtl",
  },
  button: {
    backgroundColor: colors.navy,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  buttonText: { color: "#ffffff", fontWeight: "800", fontSize: 14 },
});
