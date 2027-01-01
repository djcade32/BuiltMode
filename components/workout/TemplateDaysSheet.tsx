import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { Template } from "@/functions/src/types/template";
import { useScheduledTemplates } from "@/hooks/workouts/useScheduledTemplates";
import { setTemplateDays } from "@/services/template-service";
import { FontAwesome6 } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Turns ISO weekdays into a short list, such as "Mon · Thu". */
export const formatWeekdays = (weekdays: number[]) =>
  weekdays.map((weekday) => WEEKDAYS[weekday - 1].slice(0, 3)).join(" · ");

type Props = {
  template: Template;
  onClose: () => void;
};

/** Chooses the days Home offers a template on. Mount only while open so unsaved changes are dropped. */
export default function TemplateDaysSheet({ template, onClose }: Props) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const [selectedDays, setSelectedDays] = useState(template.weekdays ?? []);
  const { data: scheduledTemplates, isError } = useScheduledTemplates();

  const { mutate: saveDays, isPending } = useMutation({
    mutationFn: () => setTemplateDays({ id: template.id, weekdays: selectedDays }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["templates", template.uid] });
      sheetRef.current?.dismiss();
    },
    onError: () => Alert.alert("Unable to save days", "Please check your connection and try again."),
  });

  const toggleDay = (weekday: number) =>
    setSelectedDays((days) => (days.includes(weekday) ? days.filter((day) => day !== weekday) : [...days, weekday]));

  const renderDay = (name: string, index: number) => {
    const weekday = index + 1;
    const isSelected = selectedDays.includes(weekday);
    const otherTemplate = scheduledTemplates?.find(({ id, weekdays }) => id !== template.id && weekdays?.includes(weekday));
    const note = otherTemplate && (isSelected ? `Moves from ${otherTemplate.name}` : otherTemplate.name);

    return (
      <Pressable
        key={name}
        style={styles.day}
        disabled={isPending}
        onPress={() => toggleDay(weekday)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelected, disabled: isPending }}
        accessibilityLabel={note ? `${name}, ${note}` : name}
      >
        <View style={[styles.check, isSelected && styles.checkSelected]}>
          {isSelected && <FontAwesome6 name="check" size={12} color={Colors.background.primary} />}
        </View>
        <ThemedText>{name}</ThemedText>
        {note && (
          <ThemedText style={[styles.note, isSelected && styles.gold]} numberOfLines={1}>{note}</ThemedText>
        )}
      </Pressable>
    );
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!isPending}>
      <BottomSheetScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Set Days</ThemedText>
          <Pressable
            accessibilityRole="button"
            disabled={isPending}
            onPress={() => sheetRef.current?.dismiss()}
            hitSlop={12}
          >
            <ThemedText style={[styles.close, styles.gold]}>CLOSE</ThemedText>
          </Pressable>
        </View>
        <ThemedText type="defaultSemiBold" numberOfLines={1}>{template.name}</ThemedText>
        <ThemedText style={styles.muted}>Home will offer this template on these days.</ThemedText>
        {/* Wait for the other templates, so a day never moves without the user seeing it. */}
        {scheduledTemplates ? (
          <>
            <View>{WEEKDAYS.map(renderDay)}</View>
            <ThemedButton title="SAVE DAYS" isLoading={isPending} disabled={isPending} onPress={() => saveDays()} />
          </>
        ) : isError ? (
          <ThemedText style={styles.status}>Unable to load your days. Close this and try again.</ThemedText>
        ) : (
          <ActivityIndicator style={styles.status} color={Colors.accent.primary} />
        )}
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 20, paddingTop: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 20, fontFamily: Typography.family.primary.bold },
  close: { fontSize: 12 },
  gold: { color: Colors.accent.primary },
  muted: { color: Colors.icon, fontSize: 12 },
  day: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Colors.icon,
    alignItems: "center",
    justifyContent: "center",
  },
  checkSelected: { backgroundColor: Colors.accent.primary, borderColor: Colors.accent.primary },
  note: { flex: 1, textAlign: "right", fontSize: 12, color: Colors.gray },
  status: { paddingVertical: 24, textAlign: "center" },
});
