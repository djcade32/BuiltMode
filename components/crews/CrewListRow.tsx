import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { usePublicProfile } from "@/hooks/user/usePublicProfile";
import type { Crew } from "@builtmode/shared";
import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  crew: Crew;
  isOwner: boolean;
  /** True when another of your crews has the same name, so the owner is shown to tell them apart. */
  showOwnerName: boolean;
  onPress: () => void;
};

/** Up to two letters from the crew's name, used in place of a crew photo. */
export function getCrewInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

export default function CrewListRow({ crew, isOwner, showOwnerName, onPress }: Props) {
  const { profile: owner } = usePublicProfile(showOwnerName && !isOwner ? crew.ownerUid : "");
  const memberText = `${crew.memberCount} ${crew.memberCount === 1 ? "member" : "members"}`;
  const ownerText = showOwnerName && !isOwner && owner?.displayName ? ` · Owner: ${owner.displayName}` : "";

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.container}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${crew.name}, ${memberText}${isOwner ? ", you own this crew" : ""}`}
    >
      <View style={styles.initials}>
        <ThemedText style={styles.initialsText}>{getCrewInitials(crew.name)}</ThemedText>
      </View>
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <ThemedText style={styles.name} numberOfLines={1}>{crew.name}</ThemedText>
          {isOwner && (
            <View style={styles.ownerTag}>
              <ThemedText style={styles.ownerTagText}>OWNER</ThemedText>
            </View>
          )}
        </View>
        <ThemedText style={styles.meta} numberOfLines={1}>{memberText}{ownerText}</ThemedText>
      </View>
      <MaterialIcons name="keyboard-arrow-right" size={24} color={Colors.icon} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  initials: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  initialsText: { color: Colors.accent.primary, fontSize: 15, fontFamily: Typography.family.primary.bold },
  info: { flex: 1, gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flexShrink: 1, fontSize: 14, fontFamily: Typography.family.primary.bold },
  ownerTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Border.radius.sm,
    backgroundColor: "#c6a34a26",
  },
  ownerTagText: { color: Colors.accent.primary, fontSize: 9, letterSpacing: 0.6, fontFamily: Typography.family.primary.bold },
  meta: { fontSize: 12, color: Colors.icon },
});
