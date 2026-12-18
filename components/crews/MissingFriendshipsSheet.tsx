import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import Avatar from "@/components/ui/Avatar";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { getFirstName } from "@/lib/crews/inviteEligibility";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

export type MissingFriend = { uid: string; displayName: string; isSelected: boolean };

type Props = {
  friendName: string;
  people: MissingFriend[];
  onClose: () => void;
};

/** Lists everyone a dimmed friend still needs to befriend before they can be invited. */
export default function MissingFriendshipsSheet({ friendName, people, onClose }: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const firstName = getFirstName(friendName);
  const anySelected = people.some((person) => person.isSelected);

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>Can&apos;t invite {firstName} yet</ThemedText>
        <ThemedText style={styles.body}>
          Everyone in a crew is friends with everyone else. To invite {firstName}, they need to be friends with:
        </ThemedText>
        <View style={styles.list}>
          {people.map((person) => (
            <View key={person.uid} style={styles.row}>
              <Avatar uid={person.uid} displayName={person.displayName} size={36} />
              <ThemedText style={styles.name} numberOfLines={1}>{person.displayName}</ThemedText>
              {person.isSelected && <ThemedText style={styles.tag}>SELECTED</ThemedText>}
            </View>
          ))}
        </View>
        <ThemedText style={styles.body}>
          {anySelected
            ? `Untick the selected friends, or ask ${firstName} to connect with them first.`
            : `Ask ${firstName} to connect with them first.`}
        </ThemedText>
        <ThemedButton title="GOT IT" onPress={() => sheetRef.current?.dismiss()} />
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 40, gap: 14 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  body: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary },
  list: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { flex: 1, fontSize: 14, fontFamily: Typography.family.primary.semibold },
  tag: { fontSize: 10, letterSpacing: 0.6, color: Colors.accent.primary, fontFamily: Typography.family.primary.bold },
});
