import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import MetricsFormFields from "@/components/metrics/MetricsFormFields";
import { MetricsFormValues, toMetrics, useMetricsForm } from "@/hooks/user/useMetricsForm";
import { useOnboardingStore } from "@/stores/onboarding-store";
import FontAwesome5 from "@expo/vector-icons/FontAwesome5";
import { Link, useRouter } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

const PRIMARY_GRADIENT_COLOR = Colors.accent.primary;
const SECONDARY_GRADIENT_COLOR = Colors.background.primary;

const MetricsScreen = () => {
  const { control, errors, handleSubmit, isFormValid } = useMetricsForm();
  const router = useRouter();
  const { setMetrics, nextScreen } = useOnboardingStore();

  const handleConfirmMetricsPressed = (data: MetricsFormValues) => {
    if (!isFormValid) return;
    setMetrics(toMetrics(data));
    nextScreen();
    router.replace("/(protected)/(onboarding)/weeklyStandard");
  };

  const handleSkipNowPressed = () => {
    nextScreen();
    setMetrics(null);
  };

  return (
    <OnboardingView>
      <ThemedView style={styles.container}>
        <View
          style={{
            marginBottom: 24,
          }}
        >
          <ThemedText type="subtitle">SET YOUR{"\n"}STARTING POINT</ThemedText>
          <LinearGradient
            colors={[SECONDARY_GRADIENT_COLOR, PRIMARY_GRADIENT_COLOR]}
            start={{ x: 1.0, y: 0.5 }}
            end={{ x: 0.0, y: 0.5 }}
            style={styles.titleUnderline}
          />
        </View>

        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <MetricsFormFields control={control} errors={errors} />
          <View style={styles.infoContainer}>
            <FontAwesome5 name="info-circle" size={14} color={Colors.accent.secondary} />
            <ThemedText style={styles.infoText}>
              You can update this anytime in your profile settings.
            </ThemedText>
          </View>
          <View style={styles.footerContainer}>
            <ThemedButton
              title="CONFIRM METRICS"
              fontSize={Typography.size.sm}
              disabled={!isFormValid}
              onPress={handleSubmit(handleConfirmMetricsPressed)}
              style={{ width: "100%" }}
            />
            <Link
              href="/(protected)/(onboarding)/weeklyStandard"
              asChild
              onPress={handleSkipNowPressed}
            >
              <TouchableOpacity>
                <ThemedText
                  style={{
                    color: Colors.icon,
                    fontFamily: Typography.family.primary.medium,
                    fontSize: 14,
                  }}
                >
                  SKIP FOR NOW
                </ThemedText>
              </TouchableOpacity>
            </Link>
          </View>
        </ScrollView>
      </ThemedView>
    </OnboardingView>
  );
};

export default MetricsScreen;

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
  infoContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 32,
  },
  infoText: {
    color: Colors.text.secondary,
    fontSize: Typography.size.xs,
  },
  footerContainer: {
    alignItems: "center",
    gap: 15,
    justifyContent: "flex-end",
    paddingBottom: 20,
    marginTop: 15,
    flex: 1,
  },
});
