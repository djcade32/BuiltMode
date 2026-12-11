import PersonalRecordsList from "@/components/exercises/PersonalRecordsList";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome6 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Every exercise's headline PR, opened from "View all" on the Profile screen. */
export default function PersonalRecords() {
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid);

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconContainer} onPress={() => router.back()} accessibilityLabel="Back">
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <ThemedText style={styles.headerText}>PERSONAL RECORDS</ThemedText>
        <View style={styles.headerSpacer} />
      </View>
      {uid ? (
        <PersonalRecordsList
          key={uid}
          uid={uid}
          ListHeaderComponent={<ThemedText style={styles.subtitle}>Most recently trained first</ThemedText>}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background.primary,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    height: 65,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  iconContainer: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  headerSpacer: {
    width: 40,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
    marginBottom: 14,
  },
});
