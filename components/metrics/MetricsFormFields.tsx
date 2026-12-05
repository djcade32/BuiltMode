import { ThemedText } from "@/components/themed-text";
import FormInput from "@/components/ui/FormInput";
import { Border, Colors, Typography } from "@/constants/theme";
import { MetricsFormValues } from "@/hooks/user/useMetricsForm";
import { Gender } from "@/packages/shared/src";
import React from "react";
import { Control, Controller, FieldErrors } from "react-hook-form";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type MetricsFormFieldsProps = {
  control: Control<MetricsFormValues>;
  errors: FieldErrors<MetricsFormValues>;
  disabled?: boolean;
};

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: "MALE", label: "MALE" },
  { value: "FEMALE", label: "FEMALE" },
];

const MetricsFormFields = ({ control, errors, disabled = false }: MetricsFormFieldsProps) => {
  return (
    <View style={styles.container}>
      <View>
        <ThemedText style={styles.inputLabel}>GENDER</ThemedText>
        <Controller
          control={control}
          name="gender"
          render={({ field: { value, onChange } }) => (
            <View style={styles.genderRow}>
              {GENDER_OPTIONS.map((option) => {
                const isSelected = value === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.genderOption, isSelected && styles.genderOptionSelected]}
                    onPress={() => onChange(option.value)}
                    disabled={disabled}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={option.label}
                  >
                    <ThemedText style={[styles.genderOptionText, isSelected && styles.genderOptionTextSelected]}>
                      {option.label}
                    </ThemedText>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        />
      </View>
      <View>
        <ThemedText style={styles.inputLabel}>HEIGHT</ThemedText>
        <View style={styles.heightRow}>
          <View style={{ flex: 1 }}>
            <FormInput
              name="feetHeight"
              control={control}
              errors={errors.feetHeight}
              placeholder="0"
              postText="FT"
              keyboardType="number-pad"
              editable={!disabled}
            />
          </View>
          <View style={{ flex: 1 }}>
            <FormInput
              name="inchHeight"
              control={control}
              errors={errors.inchHeight}
              placeholder="0"
              postText="IN"
              keyboardType="number-pad"
              editable={!disabled}
            />
          </View>
        </View>
      </View>
      <View>
        <ThemedText style={styles.inputLabel}>BODY WEIGHT</ThemedText>
        <FormInput
          name="weight"
          control={control}
          errors={errors.weight}
          placeholder="0.0"
          postText="LBS"
          keyboardType="numeric"
          editable={!disabled}
        />
      </View>
      <View>
        <ThemedText style={styles.inputLabel}>BODY FAT PERCENTAGE</ThemedText>
        <FormInput
          name="bodyFatPercentage"
          control={control}
          errors={errors.bodyFatPercentage}
          placeholder="0.0"
          postText="%"
          keyboardType="numeric"
          editable={!disabled}
        />
      </View>
    </View>
  );
};

export default MetricsFormFields;

const styles = StyleSheet.create({
  container: {
    gap: 15,
  },
  inputLabel: {
    color: Colors.gray,
    fontFamily: Typography.family.secondary.medium,
    marginBottom: 5,
    fontSize: Typography.size.xs,
  },
  heightRow: {
    flexDirection: "row",
    gap: 10,
  },
  genderRow: {
    flexDirection: "row",
    gap: 10,
  },
  genderOption: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  genderOptionSelected: {
    borderColor: Colors.accent.primary,
    backgroundColor: "#C6A34A14",
  },
  genderOptionText: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    letterSpacing: 0.8,
    color: Colors.text.secondary,
  },
  genderOptionTextSelected: {
    color: Colors.accent.primary,
  },
});
