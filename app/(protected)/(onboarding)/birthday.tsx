import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import BirthdayPicker from "@/components/ui/BirthdayPicker";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { getAge, MINIMUM_AGE } from "@/packages/shared/src/utils/birthday";
import { signOutUser } from "@/services/auth-service";
import { deleteUnfinishedSignup } from "@/services/delete-account-service";
import { useAuthStore } from "@/stores/auth-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import dayjs from "dayjs";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

const BirthdayScreen = () => {
  const router = useRouter();
  const { setBirthday, nextScreen } = useOnboardingStore();
  const [selectedBirthday, setSelectedBirthday] = useState<string>();
  const [isTooYoung, setIsTooYoung] = useState(false);
  // Once someone enters an age under the minimum, skipping is no longer a way around it.
  const [canSkip, setCanSkip] = useState(true);
  const [isDeletingLogin, setIsDeletingLogin] = useState(false);

  const goToNextStep = (birthday: string | undefined) => {
    setBirthday(birthday);
    nextScreen();
    router.replace("/(protected)/(onboarding)/metrics");
  };

  const handleDateSelected = (birthday: string) => {
    setSelectedBirthday(birthday);
    setIsTooYoung(false);
  };

  // Their email was saved at sign-up, before we could know their age.
  const deleteLogin = async () => {
    setIsDeletingLogin(true);
    try {
      await deleteUnfinishedSignup();
    } catch (error) {
      console.error("Unable to delete underage sign-up:", error);
      setIsDeletingLogin(false);
      Alert.alert("Unable to Delete Login", "Please check your connection and try again.");
      return;
    }
    useOnboardingStore.getState().resetState();
    // This also sends them back to the sign-in screen.
    useAuthStore.getState().reset();
    try {
      await signOutUser();
    } catch (error) {
      console.error("Login deleted, but local sign-out failed:", error);
    }
    Alert.alert("Login Deleted", `You must be ${MINIMUM_AGE} or older to use BuiltMode.`);
  };

  const handleConfirmPressed = () => {
    if (!selectedBirthday) return;
    if (getAge(selectedBirthday, dayjs().format("YYYY-MM-DD")) >= MINIMUM_AGE) {
      goToNextStep(selectedBirthday);
      return;
    }
    setIsTooYoung(true);
    setCanSkip(false);
    Alert.alert(
      `Is ${dayjs(selectedBirthday).format("MMMM D, YYYY")} your birthday?`,
      `You must be ${MINIMUM_AGE} or older to use BuiltMode. If this date is right, we will delete your login.`,
      [
        { text: "Change Date", style: "cancel" },
        { text: "Yes, Delete Login", style: "destructive", onPress: () => void deleteLogin() },
      ],
    );
  };

  return (
    <OnboardingView>
      <ThemedView style={styles.container}>
        <View>
          <ThemedText type="subtitle">WHEN IS YOUR{"\n"}BIRTHDAY?</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1.0, y: 0.5 }}
            end={{ x: 0.0, y: 0.5 }}
            style={styles.titleUnderline}
          />
          <ThemedText style={styles.infoText}>Only you can see this.</ThemedText>
        </View>

        <View style={styles.pickerContainer}>
          <BirthdayPicker value={selectedBirthday} onChange={handleDateSelected} />
          {isTooYoung && (
            <ThemedText accessibilityRole="alert" style={styles.errorText}>
              You must be {MINIMUM_AGE} or older to use BuiltMode.
            </ThemedText>
          )}
        </View>

        <View style={styles.footerContainer}>
          <ThemedButton
            title="CONFIRM BIRTHDAY"
            fontSize={Typography.size.sm}
            disabled={!selectedBirthday || isDeletingLogin}
            isLoading={isDeletingLogin}
            onPress={handleConfirmPressed}
            style={{ width: "100%" }}
          />
          {canSkip && (
            <TouchableOpacity accessibilityRole="button" onPress={() => goToNextStep(undefined)}>
              <ThemedText style={styles.skipText}>SKIP FOR NOW</ThemedText>
            </TouchableOpacity>
          )}
        </View>
      </ThemedView>
    </OnboardingView>
  );
};

export default BirthdayScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 32,
    paddingTop: 32,
  },
  titleUnderline: {
    height: 1.5,
    width: 50,
    marginTop: 10,
  },
  infoText: {
    color: Colors.text.secondary,
    fontSize: Typography.size.sm,
    marginTop: 16,
  },
  pickerContainer: {
    flex: 1,
    justifyContent: "center",
    gap: 16,
  },
  errorText: {
    color: "red",
    fontSize: Typography.size.sm,
    textAlign: "center",
  },
  footerContainer: {
    alignItems: "center",
    gap: 15,
    paddingBottom: 20,
  },
  skipText: {
    color: Colors.icon,
    fontFamily: Typography.family.primary.medium,
    fontSize: 14,
  },
});
