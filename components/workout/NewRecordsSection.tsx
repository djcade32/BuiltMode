import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { groupNewRecords } from "@/lib/utils/exerciseRecordDisplay";
import type { NewExerciseRecord } from "@/packages/shared/src/types/workout";
import { FontAwesome6 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  newRecords: NewExerciseRecord[] | undefined;
};

/** The PRs the workout just set, one card per exercise. Hidden when there are none. */
export default function NewRecordsSection({ newRecords }: Props) {
  const router = useRouter();
  const groups = groupNewRecords(newRecords ?? []);
  if (!groups.length) return null;

  return (
    <View style={styles.section}>
      <View style={styles.frame}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>NEW PERSONAL RECORDS</ThemedText>
          <View style={styles.countBadge}>
            <ThemedText style={styles.countText}>{newRecords?.length}</ThemedText>
          </View>
        </View>

        {groups.map((group) => (
          <TouchableOpacity
            key={group.exerciseId}
            activeOpacity={0.85}
            style={styles.card}
            accessibilityRole="button"
            accessibilityLabel={`View ${group.name} records`}
            onPress={() =>
              router.push({
                pathname: "/exercise/[exerciseId]",
                params: { exerciseId: group.exerciseId, name: group.name },
              })
            }
          >
            <View style={styles.nameRow}>
              <View style={styles.iconContainer}>
                <FontAwesome6 name="trophy" size={14} color={Colors.accent.primary} />
              </View>
              <ThemedText style={styles.name} numberOfLines={1}>
                {group.name}
              </ThemedText>
            </View>
            {group.records.map((record) => (
              <View key={record.type} style={styles.recordRow}>
                <ThemedText style={styles.recordLabel}>{record.label}</ThemedText>
                <ThemedText style={styles.recordValue} numberOfLines={1}>
                  {record.value}
                </ThemedText>
              </View>
            ))}
          </TouchableOpacity>
        ))}

        <ThemedText style={styles.hint}>Tap a record to see your history</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 32,
    paddingHorizontal: 24,
  },
  frame: {
    gap: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Colors.accent.primary,
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 10,
    marginHorizontal: -10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  title: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    color: Colors.icon,
  },
  countBadge: {
    backgroundColor: Colors.accent.primary,
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  countText: {
    fontSize: 12,
    lineHeight: 16,
    color: Colors.background.primary,
    fontFamily: Typography.family.secondary.bold,
  },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: "#3A3220",
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 18,
    gap: 12,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#2A2416",
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    flex: 1,
    fontSize: 17,
    fontFamily: Typography.family.primary.semibold,
  },
  recordRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  recordLabel: {
    fontSize: 11,
    letterSpacing: 1,
    color: Colors.accent.primary,
    fontFamily: Typography.family.secondary.regular,
  },
  recordValue: {
    flexShrink: 1,
    fontSize: 14,
    textAlign: "right",
    fontFamily: Typography.family.secondary.regular,
  },
  hint: {
    fontSize: 12,
    color: Colors.accent.primary,
    textAlign: "center",
    paddingVertical: 6,
  },
});
