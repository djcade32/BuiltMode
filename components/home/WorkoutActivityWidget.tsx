import { ThemedText } from "@/components/themed-text";
import WorkoutDaySheet from "@/components/workout/workoutHistory/WorkoutDaySheet";
import { Border, Colors, Typography } from "@/constants/theme";
import { useWorkoutActivity } from "@/hooks/user/useWorkoutActivity";
import { useOpenWorkoutDay } from "@/hooks/workouts/useOpenWorkoutDay";
import { FontAwesome5 } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

export default function WorkoutActivityWidget() {
  const { available, activity, isPending, isError, refetch } = useWorkoutActivity();
  const { openDay, openWorkout, loadingDate, sheetDay, closeSheet } = useOpenWorkoutDay();
  if (!available) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <FontAwesome5 name="calendar-alt" size={16} color={Colors.accent.primary} />
          <ThemedText style={styles.title}>WORKOUT ACTIVITY</ThemedText>
        </View>
        <ThemedText style={styles.caption}>LAST 4 WEEKS</ThemedText>
      </View>
      {isPending ? (
        <View style={styles.status} accessibilityLabel="Loading workout activity">
          <ActivityIndicator color={Colors.accent.primary} />
        </View>
      ) : isError ? (
        <View style={styles.status}>
          <ThemedText style={styles.secondary}>Unable to load workout activity.</ThemedText>
          <Pressable accessibilityRole="button" onPress={() => void refetch()} style={styles.retry}>
            <ThemedText style={styles.title}>Try again</ThemedText>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.summary}>
            <ThemedText style={styles.count}>{activity.activeDays}</ThemedText>
            <View style={styles.summaryText}>
              <ThemedText style={styles.summaryTitle}>
                {activity.activeDays === 1 ? "Active day" : "Active days"}
              </ThemedText>
              <ThemedText style={styles.secondary}>{activity.label}</ThemedText>
            </View>
          </View>
          <View style={styles.calendar}>
            <View
              style={styles.weekdays}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {weekdays.map((day, index) => (
                <ThemedText key={index} style={styles.weekday}>
                  {day}
                </ThemedText>
              ))}
            </View>
            <View style={styles.grid}>
              {activity.cells.map((day, index) => (
                <View key={day?.date ?? `blank-${index}`} style={styles.cell}>
                  {day && (
                    <Pressable
                      accessibilityRole={day.trained ? "button" : undefined}
                      accessibilityLabel={`${day.label}: ${day.trained ? "Trained" : "No workout"}${day.isToday ? ", Today" : ""}`}
                      accessibilityHint={day.trained ? "Shows what you did this day" : undefined}
                      accessibilityState={day.trained ? { busy: loadingDate === day.date } : undefined}
                      disabled={!day.trained}
                      onPress={() => void openDay(day.date)}
                      style={({ pressed }) => [
                        styles.dayOutline,
                        day.isToday && styles.today,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={[styles.circle, day.trained && styles.trained]}>
                        {loadingDate === day.date ? (
                          <ActivityIndicator size="small" color={Colors.background.primary} />
                        ) : (
                          <ThemedText style={[styles.dayNumber, day.trained && styles.trainedText]}>
                            {day.day}
                          </ThemedText>
                        )}
                      </View>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          </View>
          <View style={styles.legend}>
            {(["Trained", "No workout", "Today"] as const).map((label) => (
              <View key={label} style={styles.legendItem}>
                <View
                  style={[styles.dot, label === "Trained" && styles.trained, label === "Today" && styles.todayDot]}
                />
                <ThemedText style={styles.caption}>{label}</ThemedText>
              </View>
            ))}
          </View>
        </>
      )}
      {sheetDay && (
        <WorkoutDaySheet
          title={sheetDay.title}
          workouts={sheetDay.workouts}
          onSelectWorkout={openWorkout}
          onClose={closeSheet}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: Border.radius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    gap: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: {
    color: Colors.accent.primary,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.family.primary.medium,
  },
  caption: { color: Colors.gray, fontSize: 10, lineHeight: 16 },
  summary: { flexDirection: "row", alignItems: "center", gap: 12 },
  count: {
    color: Colors.accent.primary,
    fontSize: 40,
    lineHeight: 48,
    fontFamily: Typography.family.primary.semibold,
  },
  summaryText: { flex: 1, gap: 2 },
  summaryTitle: { fontSize: 16, lineHeight: 22, fontFamily: Typography.family.primary.semibold },
  secondary: { color: Colors.gray, fontSize: 12, lineHeight: 18 },
  calendar: { borderTopWidth: 1, borderTopColor: Colors.inputBorder, paddingTop: 16, gap: 10 },
  weekdays: { flexDirection: "row" },
  weekday: {
    width: "14.285714%",
    textAlign: "center",
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.family.primary.semibold,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.285714%", alignItems: "center", justifyContent: "center", paddingVertical: 4 },
  dayOutline: {
    width: "96%",
    maxWidth: 48,
    aspectRatio: 1,
    borderRadius: 100,
    borderWidth: 2,
    borderColor: "transparent",
    padding: 2,
  },
  today: { borderColor: Colors.accent.primary },
  pressed: { opacity: 0.6 },
  circle: {
    flex: 1,
    borderRadius: 100,
    backgroundColor: Colors.input,
    alignItems: "center",
    justifyContent: "center",
  },
  trained: { backgroundColor: Colors.accent.primary },
  dayNumber: {
    color: Colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Typography.family.primary.semibold,
  },
  trainedText: { color: Colors.background.primary },
  legend: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.input },
  todayDot: { backgroundColor: "transparent", borderColor: Colors.accent.primary, borderWidth: 1 },
  status: { minHeight: 100, alignItems: "center", justifyContent: "center", gap: 8 },
  retry: { padding: 12 },
});
