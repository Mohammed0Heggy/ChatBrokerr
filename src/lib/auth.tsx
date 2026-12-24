// Sign in, sign up, sign out against the same Supabase project the website
// uses, with the session kept in the phone's secure store.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { createMyProfile, getMyProfile, type MyProfile } from "./api";

// The same wording the website shows for the same failures.
const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, "البريد الإلكتروني أو كلمة السر غير صحيحة"],
  [/email not confirmed/i, "لازم تأكد بريدك الإلكتروني الأول من الرسالة اللي وصلك"],
  [/user already registered|already been registered/i, "البريد ده مسجل عندنا بالفعل، جرّب تسجيل الدخول"],
  [/password should be at least/i, "كلمة السر قصيرة، لازم 6 رموز على الأقل"],
  [/signups? not allowed|signup is disabled/i, "التسجيل مقفول حاليًا في إعدادات المشروع"],
  [/unable to validate email|invalid email/i, "البريد الإلكتروني غير صحيح"],
  [/rate limit|too many requests|for security purposes/i, "محاولات كتير في وقت قصير، استنى شوية وجرّب تاني"],
  [/network|fetch/i, "مش قادر أوصل للسيرفر، اتأكد من النت وجرّب تاني"],
];

export const arabicAuthError = (raw?: string | null) => {
  const text = String(raw || "");
  const found = AUTH_ERRORS.find(([pattern]) => pattern.test(text));
  return found ? found[1] : text || "حصلت مشكلة، جرّب تاني";
};

type SignUpInput = {
  email: string;
  password: string;
  name: string;
  phone?: string;
};

type AuthValue = {
  ready: boolean;
  session: Session | null;
  profile: MyProfile | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<{ needsConfirmation: boolean; message: string }>;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [ready, setReady] = useState(false);

  // A new account has no profiles row yet: create it once, the way the website
  // does on first sign-in, so both share one profile.
  const syncProfile = useCallback(async (next: Session | null) => {
    if (!next) {
      setProfile(null);
      return;
    }
    try {
      let mine = await getMyProfile();
      if (!mine) {
        const meta = (next.user.user_metadata ?? {}) as {
          name?: string;
          phone_number?: string;
        };
        const fallbackName =
          meta.name || (next.user.email ? next.user.email.split("@")[0] : "مستخدم");
        await createMyProfile({
          authId: next.user.id,
          name: fallbackName,
          email: next.user.email || "",
          phone: meta.phone_number,
        });
        mine = await getMyProfile();
      }
      if (mine?.is_blocked) {
        await supabase.auth.signOut();
        setProfile(null);
        return;
      }
      setProfile(mine);
    } catch {
      // The session is still valid: the profile reloads on the next change.
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!alive) return;
        setSession(data.session ?? null);
        if (data.session) await syncProfile(data.session);
        if (alive) setReady(true);
      })
      .catch(() => {
        if (alive) setReady(true);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      void syncProfile(next);
    });

    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [syncProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw new Error(arabicAuthError(error.message));
      await syncProfile(data.session);
    },
    [syncProfile]
  );

  const signUp = useCallback(
    async (input: SignUpInput) => {
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          data: { name: input.name.trim(), phone_number: input.phone?.trim() || "" },
        },
      });
      if (error) throw new Error(arabicAuthError(error.message));

      // Supabase hides whether an address is already registered: it answers
      // with a user and an empty identities list instead of an error.
      if (Array.isArray(data.user?.identities) && data.user?.identities.length === 0) {
        throw new Error("البريد ده مسجل عندنا بالفعل، جرّب تسجيل الدخول");
      }

      if (data.session) {
        await syncProfile(data.session);
        return { needsConfirmation: false, message: "اتعمل الحساب وسجلنا دخولك" };
      }

      // "Confirm email" is on: the account exists but cannot sign in until the
      // link in the mail is opened.
      return {
        needsConfirmation: true,
        message: "اتعمل الحساب. افتح رسالة التأكيد اللي وصلك على البريد الأول وبعدها سجّل الدخول.",
      };
    },
    [syncProfile]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const reloadProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await syncProfile(data.session ?? null);
  }, [syncProfile]);

  const value = useMemo<AuthValue>(
    () => ({ ready, session, profile, signIn, signUp, signOut, reloadProfile }),
    [ready, session, profile, signIn, signUp, signOut, reloadProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
