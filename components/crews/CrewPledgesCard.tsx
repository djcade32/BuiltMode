import CrewLinkRow from "@/components/crews/CrewLinkRow";
import PledgeCard from "@/components/crews/PledgeCard";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { CrewDetails } from "@builtmode/shared";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = { details: CrewDetails; viewerUid: string; onOpen: () => void };

/** The viewer's own pledge on Crew Details. Everyone else's are one tap away on the Pledges screen. */
export default function CrewPledgesCard({ details, viewerUid, onOpen }: Props) {
  // Missing until the server update is out.
  const active = (details.pledges ?? []).filter((pledge) => !pledge.isFinished);
  const own = active.find((pledge) => pledge.uid === viewerUid);
  const othersCount = active.filter((pledge) => pledge.uid !== viewerUid).length;
  const others = `${othersCount} crew ${othersCount === 1 ? "member has" : "members have"} a pledge`;

  if (!own) {
    return (
      <CrewLinkRow
        icon="handshake"
        title="Pledges"
        subtitle={othersCount > 0 ? others : "Make your crew a promise"}
        onPress={onOpen}
      />
    );
  }

  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onOpen} accessibilityRole="button">
      <PledgeCard
        isOwn
        pledge={own}
        header={
          <View style={styles.header}>
            <ThemedText style={[styles.label, styles.gold]}>YOUR PLEDGE</ThemedText>
            <ThemedText style={styles.label}>SEE ALL</ThemedText>
          </View>
        }
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between" },
  label: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  gold: { color: Colors.accent.primary },
});
