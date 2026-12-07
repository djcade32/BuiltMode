import { fromFeetToInches } from "@/lib/utils/conversions";
import { Gender, Metrics } from "@/packages/shared/src";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";

export type MetricsFormValues = {
  gender: Gender | undefined;
  feetHeight: string | undefined;
  inchHeight: string | undefined;
  weight: string | undefined;
  bodyFatPercentage: string | undefined;
};

/** Converts saved metrics (height in inches) into the string values the inputs expect. */
export const toMetricsFormValues = (metrics?: Metrics | null): MetricsFormValues => {
  if (!metrics) {
    return {
      gender: undefined,
      feetHeight: undefined,
      inchHeight: undefined,
      weight: undefined,
      bodyFatPercentage: undefined,
    };
  }

  return {
    gender: metrics.gender,
    feetHeight: String(Math.floor(metrics.height / 12)),
    inchHeight: String(metrics.height % 12),
    weight: String(metrics.weight),
    bodyFatPercentage: String(metrics.bodyFatPercentage),
  };
};

/** Converts completed form values back into the Metrics shape saved on the user. */
export const toMetrics = (values: MetricsFormValues): Metrics => ({
  gender: values.gender,
  height: fromFeetToInches(Number(values.feetHeight), Number(values.inchHeight)),
  weight: Number(values.weight),
  bodyFatPercentage: Number(values.bodyFatPercentage),
  system: "IMPERIAL",
});

/**
 * Form state for gender, height, weight, and body fat.
 * Shared by the onboarding metrics screen and the settings metrics modal.
 */
export const useMetricsForm = (initialMetrics?: Metrics | null) => {
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<MetricsFormValues>({ defaultValues: toMetricsFormValues(initialMetrics) });

  const values = useWatch({ control }) as MetricsFormValues;
  const { gender, feetHeight, inchHeight, weight, bodyFatPercentage } = values;

  const isFormValid = !!gender && !!feetHeight && !!inchHeight && !!weight && !!bodyFatPercentage;

  // Keep typed values within sensible limits.
  useEffect(() => {
    if (feetHeight) {
      if (feetHeight.length > 2) return setValue("feetHeight", feetHeight.slice(0, 2));
      if (Number(feetHeight) > 10) return setValue("feetHeight", "10");
    }

    if (inchHeight) {
      if (inchHeight.length > 2) return setValue("inchHeight", inchHeight.slice(0, 2));
      if (Number(inchHeight) > 11) return setValue("inchHeight", "11");
    }

    if (weight) {
      if (Number(weight) > 1000) return setValue("weight", "1000");
      if (weight.length > 4 && !weight.includes(".")) return setValue("weight", weight.slice(0, 3));
      if (weight.length > 5 && weight.includes(".")) return setValue("weight", weight.slice(0, 5));
    }

    if (bodyFatPercentage) {
      if (bodyFatPercentage.length > 3 && !bodyFatPercentage.includes("."))
        return setValue("bodyFatPercentage", bodyFatPercentage.slice(0, 2));
      if (bodyFatPercentage.length > 4 && bodyFatPercentage.includes("."))
        return setValue("bodyFatPercentage", bodyFatPercentage.slice(0, 4));
      if (Number(bodyFatPercentage) > 100) return setValue("bodyFatPercentage", "100");
      if (Number(bodyFatPercentage) < 0) return setValue("bodyFatPercentage", "0");
    }
  }, [bodyFatPercentage, inchHeight, feetHeight, weight, setValue]);

  return { control, errors, handleSubmit, reset, values, isFormValid };
};
