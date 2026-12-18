import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { formatRank, getCrewLeaderboard } from "@/lib/crews/leaderboard";
import type { CrewMemberDetails } from "@builtmode/shared";
import { FontAwesome6 } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = { members: CrewMemberDetails[]; viewerUid: string; onPress: () => void };

/** The row on Crew Details that shows the viewer's place and opens the leaderboard. */
export default function CrewLeaderboardLink({ members, viewerUid, onPress }: Props) {
  const { ranked } = getCrewLeaderboard(members);
  const viewer = ranked.find((entry) => entry.member.uid === viewerUid);
  const status = viewer ? `You're ${formatRank(viewer.rank)} of ${ranked.length}` : "You'll be ranked after your practice week";

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Leaderboard, ${status}`}
    >
      <View style={styles.icon}>
        <FontAwesome6 name="trophy" size={16} color={Colors.accent.primary} />
      </View>
      <View style={styles.info}>
        <ThemedText style={styles.title}>Leaderboard</ThemedText>
        <ThemedText style={styles.status}>{status}</ThemedText>
      </View>
      <FontAwesome6 name="chevron-right" size={14} color={Colors.icon} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  status: { fontSize: 13, color: Colors.text.secondary },
});
