import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { CREW_MILESTONE_INFO } from "@/lib/crews/milestones";
import { FontAwesome6 } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

/** Explains what each crew milestone counts. */
export default function CrewMilestoneInfoSheet({ onClose }: { onClose: () => void }) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>How milestones work</ThemedText>
        {CREW_MILESTONE_INFO.map(({ type, icon, name, description }) => (
          <View key={type} style={styles.row}>
            <View style={styles.icon}>
              <FontAwesome6 name={icon} size={16} color={Colors.accent.primary} />
            </View>
            <View style={styles.info}>
              <ThemedText style={styles.name}>{name}</ThemedText>
              <ThemedText style={styles.body}>{description}</ThemedText>
            </View>
          </View>
        ))}
        <ThemedText style={[styles.body, styles.rules]}>
          Deload and practice weeks don&apos;t count for or against your crew. Crew Streak and Full Weeks need at least two
          members counted that week.
        </ThemedText>
        <ThemedButton title="GOT IT" onPress={() => sheetRef.current?.dismiss()} />
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 40, gap: 18 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  row: { flexDirection: "row", gap: 12 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  body: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary },
  rules: { paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
});
