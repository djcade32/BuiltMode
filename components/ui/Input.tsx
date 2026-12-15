import { Border, Colors, Typography } from "@/constants/theme";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { MaterialIcons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  TextInput,
  TextInputProps,
  TextStyle,
  ViewStyle,
} from "react-native";

type props = TextInputProps & {
  containerStyle?: ViewStyle;
  preIcon?: { familyIcon: any; name: string; color?: string };
  postIcon?: { familyIcon: any; name: string; color?: string };
  preText?: string;
  preTextStyle?: TextStyle;
  postText?: string;
  postTextStyle?: TextStyle;
  /** Set when the input is inside an AppBottomSheet, so the sheet moves above the keyboard. */
  inBottomSheet?: boolean;
  /**
   * Shows a ✕ button while there is text. Tapping it calls `onChangeText("")`, just like
   * deleting the text by hand, and keeps the keyboard open to type again.
   */
  clearable?: boolean;
};

const Input = ({
  containerStyle,
  preIcon,
  postIcon,
  preText,
  preTextStyle,
  postText,
  postTextStyle,
  inBottomSheet = false,
  clearable = false,
  style,
  onBlur,
  onFocus,
  ...rest
}: props) => {
  const textInputRef = useRef<TextInput>(null);
  // BottomSheetTextInput renders a TextInput and forwards the ref to it; only its ref type differs.
  const TextInputComponent = (inBottomSheet ? BottomSheetTextInput : TextInput) as typeof TextInput;
  const [isFocused, setIsFocused] = useState<boolean>(false);

  const renderIcon = (familyIcon: any, name: string) => {
    return React.createElement(familyIcon, {
      name: name,
      size: 16,
      color: isFocused ? Colors.accent.primary : Colors.icon,
    });
  };

  const preIconComponent = preText ? (
    <Text maxFontSizeMultiplier={Typography.maxFontScale.default} style={[styles.postText, preTextStyle]}>{preText}</Text>
  ) : (
    preIcon && renderIcon(preIcon.familyIcon, preIcon.name)
  );

  const postIconComponent = postText ? (
    <Text maxFontSizeMultiplier={Typography.maxFontScale.default} style={[styles.postText, postTextStyle]}>{postText}</Text>
  ) : (
    postIcon && renderIcon(postIcon.familyIcon, postIcon.name)
  );

  const clearButton = clearable && !!rest.value && (
    <Pressable
      onPress={() => {
        rest.onChangeText?.("");
        textInputRef.current?.focus();
      }}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Clear search"
    >
      {/* A light filled circle, so it stands out on the dark input. */}
      <View style={styles.clearButton}>
        <MaterialIcons name="close" size={14} color={Colors.background.primary} />
      </View>
    </Pressable>
  );

  return (
    <Pressable
      onPress={() => textInputRef.current?.focus()}
      style={[
        styles.container,
        {
          ...containerStyle,
          borderColor: isFocused
            ? Colors.accent.primary
            : (containerStyle?.borderColor ?? Colors.cardBorder),
        },
      ]}
    >
      {preIconComponent}
      <TextInputComponent
        maxFontSizeMultiplier={Typography.maxFontScale.default}
        {...rest}
        ref={textInputRef}
        style={[styles.textInput, style]}
        onBlur={(e) => {
          setIsFocused(false);
          onBlur?.(e);
        }}
        onFocus={(e) => {
          setIsFocused(true);
          onFocus?.(e);
        }}
        cursorColor={Colors.text.primary}
        selectionColor={Colors.text.primary}
      />
      {clearButton}
      {postIconComponent}
    </Pressable>
  );
};

export default Input;

const styles = StyleSheet.create({
  container: {
    height: 48,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    paddingHorizontal: 14,
    backgroundColor: Colors.background.secondary,
    flexDirection: "row",
    gap: 15,
    alignItems: "center",
  },
  textInput: {
    color: Colors.text.primary,
    paddingVertical: 15,
    paddingHorizontal: 5,
    flex: 1,
  },
  clearButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.gray,
    justifyContent: "center",
    alignItems: "center",
  },
  postText: {
    fontFamily: Typography.family.secondary.medium,
    color: Colors.gray,
  },
});
