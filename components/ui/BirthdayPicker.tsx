import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import dayjs from "dayjs";
import React, { useState } from "react";
import { Platform, StyleSheet, TouchableOpacity } from "react-native";

// The picker works in UTC, so noon keeps these on the same day in nearby timezones.
const toDate = (birthday: string) => new Date(`${birthday}T12:00:00Z`);
const STARTING_DATE = toDate("2000-01-01");
const EARLIEST_DATE = toDate("1900-01-01");

type BirthdayPickerProps = {
  /** Calendar date like "1995-06-14". */
  value: string | undefined;
  onChange: (birthday: string) => void;
};

/** Date wheel on iOS. On Android, a field that opens the calendar dialog. */
const BirthdayPicker = ({ value, onChange }: BirthdayPickerProps) => {
  const [isAndroidPickerOpen, setIsAndroidPickerOpen] = useState(false);

  const picker = (
    <DateTimePicker
      testID="birthday-picker"
      value={value ? toDate(value) : STARTING_DATE}
      mode="date"
      display={Platform.OS === "ios" ? "spinner" : "default"}
      minimumDate={EARLIEST_DATE}
      maximumDate={new Date()}
      timeZoneName="UTC"
      themeVariant="dark"
      accentColor={Colors.accent.primary}
      onValueChange={(_event, date) => {
        setIsAndroidPickerOpen(false);
        // Android reports midnight UTC on the chosen day, and iOS is set to UTC to match.
        onChange(date.toISOString().slice(0, 10));
      }}
      onDismiss={() => setIsAndroidPickerOpen(false)}
    />
  );

  if (Platform.OS === "ios") return picker;
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        style={styles.dateField}
        onPress={() => setIsAndroidPickerOpen(true)}
      >
        <ThemedText style={styles.dateFieldText}>
          {value ? dayjs(value).format("MMMM D, YYYY") : "Select your birthday"}
        </ThemedText>
      </TouchableOpacity>
      {isAndroidPickerOpen && picker}
    </>
  );
};

export default BirthdayPicker;

const styles = StyleSheet.create({
  dateField: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  dateFieldText: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: Typography.size.sm,
  },
});
