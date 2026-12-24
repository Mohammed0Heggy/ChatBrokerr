import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { useAuth } from "../lib/auth";
import { colors, radius, shadow } from "../lib/theme";

type Mode = "signin" | "signup";

export default function AuthScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, profile, signIn, signUp, signOut } = useAuth();

  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Already signed in: the same screen doubles as the account page.
  if (session) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="حسابي" />
        <View style={styles.body}>
          <View style={styles.card}>
            <View style={styles.avatar}>
              <Text style={styles.avatarLetter}>
                {(profile?.name || "م").slice(0, 1)}
              </Text>
            </View>
            <Text style={styles.who}>{profile?.name || "مستخدم"}</Text>
            <Text style={styles.mail}>{profile?.email || session.user.email}</Text>
            {profile?.phone_number ? (
              <Text style={styles.mail}>{profile.phone_number}</Text>
            ) : null}
          </View>

          <Pressable
            onPress={async () => {
              setBusy(true);
              try {
                await signOut();
                router.back();
              } finally {
                setBusy(false);
              }
            }}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>
              {busy ? "بيتم الخروج..." : "تسجيل الخروج"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const submit = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError("اكتب البريد وكلمة السر");
      return;
    }
    if (mode === "signup" && !name.trim()) {
      setError("اكتب اسمك");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        await signIn(email, password);
        router.back();
      } else {
        const answer = await signUp({ email, password, name, phone });
        setInfo(answer.message);
        if (!answer.needsConfirmation) router.back();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة، جرّب تاني");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title={mode === "signin" ? "تسجيل الدخول" : "حساب جديد"} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.switcher}>
            <Pressable
              onPress={() => {
                setMode("signin");
                setError(null);
                setInfo(null);
              }}
              style={[styles.switchTab, mode === "signin" && styles.switchTabActive]}
            >
              <Text style={[styles.switchText, mode === "signin" && styles.switchTextActive]}>
                دخول
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode("signup");
                setError(null);
                setInfo(null);
              }}
              style={[styles.switchTab, mode === "signup" && styles.switchTabActive]}
            >
              <Text style={[styles.switchText, mode === "signup" && styles.switchTextActive]}>
                حساب جديد
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            {mode === "signup" ? (
              <>
                <Text style={styles.label}>الاسم</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="اسمك زي ما تحب يظهر"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  autoCapitalize="words"
                />
                <Text style={styles.label}>رقم الموبايل (اختياري)</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="01xxxxxxxxx"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  keyboardType="phone-pad"
                  textAlign="right"
                />
              </>
            ) : null}

            <Text style={styles.label}>البريد الإلكتروني</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              style={styles.input}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textAlign="right"
            />

            <Text style={styles.label}>كلمة السر</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="6 رموز على الأقل"
              placeholderTextColor={colors.muted}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              textAlign="right"
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}
            {info ? <Text style={styles.info}>{info}</Text> : null}

            <Pressable
              onPress={submit}
              disabled={busy}
              style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
            >
              {busy ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buttonText}>
                  {mode === "signin" ? "دخول" : "اعمل الحساب"}
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={styles.note}>
            نفس الحساب اللي بتستخدمه على الموقع. لو عملت حساب على الويب، سجّل دخول
            هنا بنفس البريد وكلمة السر.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pink },
  flex: { flex: 1 },
  body: { padding: 16, gap: 14 },
  switcher: {
    flexDirection: "row-reverse",
    backgroundColor: "#ffffff",
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  switchTab: { flex: 1, paddingVertical: 10, borderRadius: radius.sm, alignItems: "center" },
  switchTabActive: { backgroundColor: colors.navy },
  switchText: { color: colors.navy, fontWeight: "700", fontSize: 14 },
  switchTextActive: { color: "#ffffff" },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 16,
    gap: 6,
    ...shadow,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.text,
    backgroundColor: "#ffffff",
    writingDirection: "rtl",
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 10,
    lineHeight: 20,
  },
  info: {
    color: colors.green,
    fontSize: 13,
    textAlign: "right",
    writingDirection: "rtl",
    marginTop: 10,
    lineHeight: 20,
  },
  button: {
    marginTop: 16,
    backgroundColor: colors.navy,
    borderRadius: radius.sm,
    paddingVertical: 13,
    alignItems: "center",
  },
  buttonText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  pressed: { opacity: 0.85 },
  note: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 20,
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 4,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  avatarLetter: { color: colors.gold, fontSize: 26, fontWeight: "900" },
  who: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 10,
  },
  mail: { color: colors.muted, fontSize: 13, textAlign: "center", marginTop: 2 },
  secondaryButton: {
    borderWidth: 1,
    borderColor: colors.navy,
    borderRadius: radius.sm,
    paddingVertical: 13,
    alignItems: "center",
  },
  secondaryText: { color: colors.navy, fontSize: 15, fontWeight: "800" },
});
