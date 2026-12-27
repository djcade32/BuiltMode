import StartupLogo from "@/components/system/StartupLogo";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { acceptCurrentTerms, hasAcceptedCurrentTerms, InvalidSignInError } from "@/services/legal-service";
import { useAuthStore } from "@/stores/auth-store";
import { CURRENT_TERMS_VERSION } from "@builtmode/shared/schemas/legal";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Image, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import TermsAgreement from "./TermsAgreement";

type Props = { uid: string; children: ReactNode };
type Status = "checking" | "required" | "accepted";

const RETRY_DELAY_MS = 3000;
const SLOW_CHECK_MS = 5000;

// The parent keys this component by UID so consent never crosses accounts.
export default function TermsAcceptanceGate({ uid, children }: Props) {
  const [status, setStatus] = useState<Status>("checking");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isSlow, setIsSlow] = useState(false);
  const submitting = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout>;

    const check = async () => {
      try {
        const accepted = await hasAcceptedCurrentTerms(uid);
        if (active) setStatus(accepted ? "accepted" : "required");
      } catch (error) {
        if (!active) return;
        // Usually there's no connection, so keep trying. Signing out would lock the user out until it returns.
        retryTimer = setTimeout(check, RETRY_DELAY_MS);
        if (error instanceof InvalidSignInError) {
          useAuthStore.getState().signout().catch((e) => console.warn("Unable to sign out", e));
        }
      }
    };
    void check();
    const slowTimer = setTimeout(() => setIsSlow(true), SLOW_CHECK_MS);

    return () => {
      active = false;
      mounted.current = false;
      clearTimeout(retryTimer);
      clearTimeout(slowTimer);
    };
  }, [uid]);

  const accept = async () => {
    if (!checked || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      await acceptCurrentTerms(uid, { accepted: true, termsVersion: CURRENT_TERMS_VERSION });
      if (mounted.current) setStatus("accepted");
    } catch {
      if (mounted.current) setMessage("Your agreement could not be saved. Check your connection and try again.");
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const signout = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await useAuthStore.getState().signout();
    } catch {
      if (mounted.current) setMessage("Unable to sign out. Please try again.");
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  if (status === "accepted") return <>{children}</>;
  if (status === "checking") return <StartupLogo message={isSlow ? "Waiting for connection…" : undefined} />;
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Image source={require("@/assets/images/full_logo.png")} style={styles.logo} />
        <ThemedText style={styles.title}>Before you continue</ThemedText>
        <ThemedText style={styles.copy}>
          Please review and accept our Terms of Service to continue using BuiltMode.
        </ThemedText>
        <TermsAgreement checked={checked} onChange={setChecked} disabled={busy} />
        {message ? (
          <ThemedText accessibilityRole="alert" style={styles.error}>
            {message}
          </ThemedText>
        ) : null}
        <ThemedButton title="AGREE & CONTINUE" disabled={!checked || busy} isLoading={busy} onPress={accept} />
        <ThemedButton
          title="SIGN OUT"
          disabled={busy}
          onPress={signout}
          style={styles.signout}
          textStyle={{ color: Colors.text.secondary }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { flexGrow: 1, justifyContent: "center", padding: 28, gap: 20 },
  brand: { color: Colors.accent.primary, fontFamily: Typography.family.tertiary.regular, fontSize: 16 },
  title: { fontSize: 26, lineHeight: 34, fontFamily: Typography.family.primary.bold },
  copy: { color: Colors.text.secondary, fontSize: 15, lineHeight: 23 },
  error: { color: Colors.error, fontSize: 14, lineHeight: 21 },
  signout: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
  logo: {
    height: 20,
    width: 120,
    resizeMode: "contain",
  },
});
