import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import { Border, Colors, Typography } from "@/constants/theme";
import { getTimezoneOptions, TimezoneOption } from "@/constants/timezones";
import { MaterialIcons } from "@expo/vector-icons";
import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import Input from "../ui/Input";

type Props = {
  selectedTimezone: string;
  /** Called once the sheet has finished closing, after a pick or a cancel. */
  onClose: () => void;
  onSelect: (timezone: TimezoneOption) => void;
};

/** Mount only while open, so each opening starts with an empty search. */
const TimezonePickerSheet = ({ selectedTimezone, onClose, onSelect }: Props) => {
  const sheetRef = useRef<AppBottomSheetRef>(null);

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} height="78%">
      <TimezonePickerContent
        selectedTimezone={selectedTimezone}
        onSelect={onSelect}
        onDone={() => sheetRef.current?.dismiss()}
      />
    </AppBottomSheet>
  );
};

type ContentProps = Omit<Props, "onClose"> & { onDone: () => void };

/**
 * The search text lives here, inside the sheet, so the input gets each keystroke in the
 * same render. See "Controlled inputs" in AppBottomSheet.
 */
const TimezonePickerContent = ({ selectedTimezone, onSelect, onDone }: ContentProps) => {
  const [query, setQuery] = useState("");

  const timezoneOptions = useMemo(() => getTimezoneOptions(), []);

  const filteredTimezones = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (!normalized) return timezoneOptions;

    return timezoneOptions.filter((tz) => {
      return (
        tz.label.toLowerCase().includes(normalized) ||
        tz.subtitle.toLowerCase().includes(normalized) ||
        tz.id.toLowerCase().includes(normalized)
      );
    });
  }, [query, timezoneOptions]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <ThemedText type="defaultSemiBold" style={styles.title}>
          Select timezone
        </ThemedText>
        <TouchableOpacity onPress={onDone}>
          <ThemedText style={styles.closeText}>CLOSE</ThemedText>
        </TouchableOpacity>
      </View>

      <Input
        clearable
        value={query}
        onChangeText={setQuery}
        placeholder="Search city or timezone"
        containerStyle={{
          marginBottom: 16,
        }}
        preIcon={{
          familyIcon: MaterialIcons,
          name: "search",
        }}
      />

      <BottomSheetFlatList
        data={filteredTimezones}
        keyExtractor={(item: TimezoneOption) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        renderItem={({ item }: { item: TimezoneOption }) => {
          const isSelected = item.id === selectedTimezone;

          return (
            <TouchableOpacity
              style={[styles.row, isSelected && styles.selectedRow]}
              onPress={() => {
                onSelect(item);
                onDone();
              }}
            >
              <View style={styles.rowTextContainer}>
                <ThemedText type="defaultSemiBold">{item.label}</ThemedText>
                <ThemedText style={styles.rowSubtitle}>{item.subtitle}</ThemedText>
                <ThemedText style={styles.rowId}>{item.id}</ThemedText>
              </View>

              {isSelected ? (
                <View style={styles.selectedDot} />
              ) : (
                <View style={styles.unselectedDot} />
              )}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
};

export default TimezonePickerSheet;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 6,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: Typography.size.md,
  },
  closeText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
  },
  listContent: {
    paddingBottom: 44,
  },
  row: {
    minHeight: 72,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectedRow: {
    borderColor: Colors.accent.primary,
  },
  rowTextContainer: {
    flex: 1,
    paddingRight: 16,
    gap: 2,
  },
  rowSubtitle: {
    color: Colors.text.secondary,
    fontSize: Typography.size.xs,
  },
  rowId: {
    color: Colors.icon,
    fontSize: 11,
  },
  selectedDot: {
    width: 12,
    height: 12,
    borderRadius: 999,
    backgroundColor: Colors.accent.primary,
  },
  unselectedDot: {
    width: 12,
    height: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
});
