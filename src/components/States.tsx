import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius } from "../lib/theme";

export function LoadingBlock({ text = "بنجهّز الإعلانات..." }: { text?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.navy} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.errorTitle}>مش عارف أوصل للبيانات</Text>
      <Text style={styles.muted}>{message}</Text>
      <Pressable onPress={onRetry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}>
        <Text style={styles.buttonText}>حاول تاني</Text>
      </Pressable>
    </View>
  );
}

export function EmptyBlock({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: 56, paddingHorizontal: 28, alignItems: "center", gap: 12 },
  muted: { color: colors.muted, fontSize: 14, textAlign: "center", writingDirection: "rtl", lineHeight: 22 },
  errorTitle: { color: colors.navy, fontSize: 16, fontWeight: "800", writingDirection: "rtl" },
  button: {
    marginTop: 6,
    backgroundColor: colors.navy,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: radius.sm,
  },
  buttonText: { color: "var(--ink-on-inverse)", fontWeight: "700", fontSize: 14 },
});
