import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import dayjs from "@/lib/dayjs";
import type { InboxNotification } from "@/services/notification-inbox-service";
import { FontAwesome5 } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

const ICONS: Record<string, string> = {
  friend_request: "user-plus",
  accepted_friend_request: "user-friends",
  milestone_achieved: "trophy",
  official_week_started: "flag-checkered",
  weekly_plan_reminder: "calendar-alt",
  weekly_target_reminder: "bullseye",
  year_recap: "star",
  crew_invite: "users",
  crew_invite_accepted: "user-check",
  crew_ownership_transferred: "crown",
  crew_removed: "user-minus",
  crew_deleted: "users-slash",
  crew_weekly_recap: "calendar-check",
  crew_nudge: "bell",
  crew_workout: "dumbbell",
  crew_pledge: "handshake",
};

type Props = {
  notification: InboxNotification;
  onOpen: (notification: InboxNotification) => void;
  onClear: (notification: InboxNotification) => void;
};

export default function NotificationRow({ notification, onOpen, onClear }: Props) {
  const { type, title, body, createdAt, isUnseen } = notification;
  const time = dayjs(createdAt.toMillis()).fromNow();

  return (
    <View style={[styles.row, isUnseen && styles.unseenRow]}>
      <TouchableOpacity
        style={styles.main}
        onPress={() => onOpen(notification)}
        accessibilityRole="button"
        accessibilityLabel={`${isUnseen ? "New. " : ""}${title}. ${body} ${time}`}
      >
        <View style={styles.icon}>
          <FontAwesome5 name={ICONS[type] ?? "bell"} size={14} color={Colors.accent.primary} />
        </View>
        <View style={styles.text}>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.body}>{body}</ThemedText>
          <ThemedText style={styles.time}>{time}</ThemedText>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.clear}
        onPress={() => onClear(notification)}
        accessibilityRole="button"
        accessibilityLabel={`Clear ${title}`}
      >
        <FontAwesome5 name="times" size={14} color={Colors.icon} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  unseenRow: {
    borderColor: Colors.accent.primary,
  },
  main: {
    flex: 1,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 16,
    paddingLeft: 16,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.input,
    justifyContent: "center",
    alignItems: "center",
  },
  text: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.family.primary.semibold,
  },
  body: {
    fontSize: 12,
    lineHeight: 18,
    color: Colors.gray,
  },
  time: {
    fontSize: 11,
    lineHeight: 16,
    color: Colors.icon,
  },
  // At least 44 points wide, so it is easy to hit without opening the notification.
  clear: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
});
