import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import Avatar from "@/components/ui/Avatar";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import type { CrewMemberDetails } from "@builtmode/shared";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  title: string;
  description: string;
  confirmLabel: string;
  /** The members to choose from, without the person choosing. */
  members: CrewMemberDetails[];
  isSaving: boolean;
  onConfirm: (uid: string) => void;
  onClose: () => void;
};

/** Picks one crew member, for "Transfer ownership" and for an owner leaving the crew. */
export default function ChooseCrewMemberSheet({
  title, description, confirmLabel, members, isSaving, onConfirm, onClose,
}: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!isSaving}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        <ThemedText style={styles.description}>{description}</ThemedText>
        <View style={styles.list}>
          {members.map((member) => {
            const isSelected = member.uid === selectedUid;
            return (
              <TouchableOpacity
                key={member.uid}
                style={styles.row}
                onPress={() => setSelectedUid(member.uid)}
                disabled={isSaving}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={member.displayName}
              >
                <Avatar uid={member.uid} avatarUrl={member.avatarUrl} displayName={member.displayName} size={36} />
                <View style={styles.info}>
                  <ThemedText style={styles.name} numberOfLines={1}>{member.displayName}</ThemedText>
                  <ThemedText style={styles.username} numberOfLines={1}>@{member.username}</ThemedText>
                </View>
                <View style={[styles.radio, isSelected && styles.radioSelected]}>
                  {isSelected && <View style={styles.radioDot} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        <ThemedButton
          title={confirmLabel}
          disabled={!selectedUid || isSaving}
          isLoading={isSaving}
          onPress={() => selectedUid && onConfirm(selectedUid)}
        />
        <TouchableOpacity style={styles.cancel} disabled={isSaving} onPress={() => sheetRef.current?.dismiss()}>
          <ThemedText style={styles.cancelText}>Cancel</ThemedText>
        </TouchableOpacity>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 40, gap: 14 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  description: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary },
  list: { gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  username: { fontSize: 12, color: Colors.icon },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Colors.inputBorder,
    justifyContent: "center",
    alignItems: "center",
  },
  radioSelected: { borderColor: Colors.accent.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.accent.primary },
  cancel: { alignItems: "center", padding: 8 },
  cancelText: { color: Colors.text.secondary },
});
