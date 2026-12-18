import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import {
  formatMissingFriendsCaption,
  getBlockingUids,
  getMissingFriendships,
  NotFriendsWith,
} from "@/lib/crews/inviteEligibility";
import { MaterialIcons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

export type PickerFriend = { uid: string; displayName: string; username: string };

type Props = {
  friends: PickerFriend[];
  /** Current crew members. Empty when creating a crew. */
  memberUids: string[];
  selectedUids: string[];
  onToggle: (uid: string) => void;
  notFriendsWith: NotFriendsWith;
  /** Friends who can't be invited, for a reason the app doesn't show. */
  unavailableUids: string[];
  /** Names of friends and members, for the "Not friends with" captions. */
  nameByUid: Record<string, string>;
  /** Called when a dimmed friend is tapped, with everyone they still need to befriend. */
  onShowMissing: (friend: PickerFriend, missingUids: string[]) => void;
  disabled?: boolean;
};

/**
 * A searchable checklist of friends for a crew. A friend can be ticked only if they are
 * friends with every member and every friend already ticked; anyone else is dimmed with
 * a short caption, and tapping them shows the full list.
 */
export default function FriendPickerList({
  friends, memberUids, selectedUids, onToggle, notFriendsWith, unavailableUids, nameByUid, onShowMissing, disabled,
}: Props) {
  const [search, setSearch] = useState("");

  const visibleFriends = useMemo(() => {
    const term = search.trim().toLowerCase().replace(/^@/, "");
    if (!term) return friends;
    return friends.filter((friend) =>
      friend.displayName.toLowerCase().includes(term) || friend.username.toLowerCase().includes(term));
  }, [friends, search]);

  // Friends who aren't friends with a current member can't be helped by unticking anyone.
  const unavailable = new Set(unavailableUids);
  const ready: PickerFriend[] = [];
  const needsFriendships: PickerFriend[] = [];
  const cantInvite: PickerFriend[] = [];
  for (const friend of visibleFriends) {
    if (unavailable.has(friend.uid)) cantInvite.push(friend);
    else if (getMissingFriendships(friend.uid, memberUids, notFriendsWith).length > 0) needsFriendships.push(friend);
    else ready.push(friend);
  }
  const showSectionTitles = needsFriendships.length > 0 || cantInvite.length > 0;

  const renderFriend = (friend: PickerFriend, isUnavailable: boolean) => {
    const isSelected = selectedUids.includes(friend.uid);
    const missingUids = isUnavailable ? [] : getBlockingUids(friend.uid, memberUids, selectedUids, notFriendsWith);
    const isDimmed = isUnavailable || (!isSelected && missingUids.length > 0);
    const caption = isUnavailable
      ? "Unavailable for this crew"
      : isDimmed
        ? formatMissingFriendsCaption(missingUids.map((uid) => nameByUid[uid] ?? "a member"))
        : `@${friend.username}`;

    const handlePress = () => {
      if (isUnavailable) return;
      if (isDimmed) onShowMissing(friend, missingUids);
      else onToggle(friend.uid);
    };

    return (
      <TouchableOpacity
        key={friend.uid}
        activeOpacity={0.8}
        style={styles.row}
        onPress={handlePress}
        disabled={disabled || isUnavailable}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelected, disabled: disabled || isDimmed }}
        accessibilityLabel={`${friend.displayName}, ${caption}`}
        accessibilityHint={isDimmed && !isUnavailable ? "Shows who they need to be friends with" : undefined}
      >
        <View style={[styles.rowContent, isDimmed && styles.dimmed]}>
          <Avatar uid={friend.uid} displayName={friend.displayName} size={40} />
          <View style={styles.rowText}>
            <ThemedText style={styles.name} numberOfLines={1}>{friend.displayName}</ThemedText>
            <ThemedText style={[styles.caption, isDimmed && !isUnavailable && styles.warningCaption]} numberOfLines={1}>
              {caption}
            </ThemedText>
          </View>
        </View>
        {isDimmed ? (
          !isUnavailable && <MaterialIcons name="info-outline" size={20} color={Colors.icon} />
        ) : (
          <View style={[styles.checkbox, isSelected && styles.checkboxSelected]}>
            {isSelected && <MaterialIcons name="check" size={16} color={Colors.background.primary} />}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderSection = (title: string, sectionFriends: PickerFriend[], isUnavailable = false) => {
    if (sectionFriends.length === 0) return null;
    return (
      <View style={styles.section}>
        {showSectionTitles && <ThemedText style={styles.sectionTitle}>{title}</ThemedText>}
        <View style={styles.list}>{sectionFriends.map((friend) => renderFriend(friend, isUnavailable))}</View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Input
        clearable
        placeholder="Search friends"
        placeholderTextColor={Colors.icon}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        accessibilityLabel="Search friends"
        preIcon={{ familyIcon: MaterialIcons, name: "search" }}
      />
      {visibleFriends.length === 0 ? (
        <ThemedText style={styles.empty}>{search.trim() ? "No friends match that search." : "No friends to show."}</ThemedText>
      ) : (
        <>
          {renderSection("CAN BE INVITED", ready)}
          {renderSection("NEEDS FRIENDSHIPS", needsFriendships)}
          {renderSection("CAN'T BE INVITED", cantInvite, true)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 12, letterSpacing: 0.35, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  list: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowContent: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  dimmed: { opacity: 0.45 },
  rowText: { flex: 1, gap: 3 },
  name: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  caption: { fontSize: 12, color: Colors.icon },
  warningCaption: { color: Colors.accent.primary },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: Border.radius.sm,
    borderWidth: 1.5,
    borderColor: Colors.inputBorder,
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxSelected: { backgroundColor: Colors.accent.primary, borderColor: Colors.accent.primary },
  empty: { fontSize: 13, color: Colors.icon, textAlign: "center", paddingVertical: 16 },
});
