import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { EmptyBlock } from "../components/States";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { money } from "../lib/format";
import { colors, radius, shadow } from "../lib/theme";

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items, total, remove, clear, syncState, syncError, lastSyncAt, retrySync, refresh } =
    useCart();

  // Every time this screen comes into view the account cart is pulled again, so
  // something added on the website is here when the screen opens. The first
  // focus is skipped: the provider already pulled on sign-in.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      refresh();
    }, [refresh])
  );
  const { session } = useAuth();

  return (
    <View style={styles.screen}>
      <ScreenHeader title="العربة" subtitle={`${items.length} إعلان`} />
      {items.length === 0 ? (
        <EmptyBlock text="العربة فاضية. دوس «أضف للعربة» في أي إعلان وهتلاقيه هنا." />
      ) : (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
          {items.map((item) => (
            <View key={item.id} style={styles.row}>
              {item.image ? (
                <Image source={{ uri: item.image }} style={styles.image} resizeMode="cover" />
              ) : (
                <View style={[styles.image, styles.noImage]} />
              )}
              <View style={styles.texts}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.city}>{item.city}</Text>
                <View style={styles.priceRow}>
                  <Text style={styles.price}>{money(item.price)}</Text>
                  <Text style={styles.currency}>ج.م</Text>
                </View>
              </View>
              <Pressable
                onPress={() => remove(item.id)}
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`شيل ${item.title}`}
              >
                <Text style={styles.removeText}>شيل</Text>
              </Pressable>
            </View>
          ))}

          <View style={styles.totalCard}>
            <View style={styles.totalRow}>
              <Text style={styles.totalValue}>{money(total)} ج.م</Text>
              <Text style={styles.totalLabel}>الإجمالي</Text>
            </View>
          </View>

          {(() => {
            const rows: Record<string, { color: string; label: string }> = {
              "signed-out": { color: colors.muted, label: "مش مسجل دخول — العربة على الجهاز بس" },
              syncing: { color: colors.muted, label: "بيتم التزامن مع حسابك..." },
              synced: { color: colors.green, label: "متزامنة مع حسابك" },
              "missing-sql": {
                color: colors.danger,
                label: "جدول cart_items مش موجود في سوبابيز — شغّل سكربت cart-shared",
              },
              error: { color: colors.danger, label: "المزامنة فشلت" },
            };
            const row = rows[syncState] || rows["signed-out"];
            return (
              <View style={[styles.syncBox, { borderColor: row.color }]}>
                <Text style={[styles.syncLabel, { color: row.color }]}>
                  حالة المزامنة: {row.label}
                </Text>
                {syncError ? <Text style={styles.syncDetail}>{syncError}</Text> : null}
                {lastSyncAt ? (
                  <Text style={styles.syncDetail}>
                    آخر مزامنة ناجحة:{" "}
                    {new Date(lastSyncAt).toLocaleTimeString("ar-EG", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                ) : null}
              </View>
            );
          })()}

          {!session ? (
            <Pressable
              onPress={() => router.push("/auth")}
              style={({ pressed }) => [styles.clear, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.clearText}>تسجيل الدخول وتزامن العربة</Text>
            </Pressable>
          ) : null}

          {session && syncState === "error" ? (
            <Pressable
              onPress={retrySync}
              style={({ pressed }) => [styles.clear, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.clearText}>حاول تاني</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={clear}
            style={({ pressed }) => [styles.clear, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.clearText}>فضّي العربة</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pink },
  list: { padding: 16, gap: 12 },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 10,
    ...shadow,
  },
  image: { width: 74, height: 74, borderRadius: radius.sm, backgroundColor: colors.pink },
  noImage: { backgroundColor: colors.line },
  texts: { flex: 1, gap: 3 },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
  },
  city: { color: colors.muted, fontSize: 12, textAlign: "right", writingDirection: "rtl" },
  priceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 4 },
  price: { color: colors.navy, fontSize: 16, fontWeight: "900" },
  currency: { color: colors.gold, fontSize: 11, fontWeight: "700" },
  remove: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.cream,
  },
  removeText: { color: colors.navy, fontSize: 12, fontWeight: "800" },
  totalCard: {
    backgroundColor: colors.navy,
    borderRadius: radius.md,
    padding: 16,
    marginTop: 4,
  },
  totalRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { color: colors.goldSoft, fontSize: 14, fontWeight: "700" },
  totalValue: { color: "#ffffff", fontSize: 20, fontWeight: "900" },
  note: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 20,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 4,
  },
  clear: {
    borderWidth: 1,
    borderColor: colors.navy,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  clearText: { color: colors.navy, fontWeight: "800", fontSize: 14 },
  syncBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    gap: 4,
  },
  syncLabel: {
    fontSize: 13,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
  },
  syncDetail: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "right",
    writingDirection: "rtl",
    lineHeight: 18,
  },
  syncOk: {
    color: colors.green,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 6,
  },
  syncError: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 20,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 6,
  },
});
