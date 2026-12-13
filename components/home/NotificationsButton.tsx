import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { subscribeToUnseenNotificationCount } from "@/services/notification-inbox-service";
import { FontAwesome5 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

/** Opens the notification inbox and shows how many notifications the user has not seen. */
export default function NotificationsButton({ uid }: { uid: string }) {
  const router = useRouter();
  // Storing the uid with the count keeps one account's badge from showing for another.
  const [unseen, setUnseen] = useState({ uid, count: 0 });
  const count = unseen.uid === uid ? unseen.count : 0;
  const countLabel = count > 9 ? "9+" : String(count);

  useEffect(() => subscribeToUnseenNotificationCount(
    uid,
    (newCount) => setUnseen({ uid, count: newCount }),
    (error) => {
      setUnseen({ uid, count: 0 });
      console.warn("Unable to load unseen notification count:", error);
    },
  ), [uid]);

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={styles.button}
      onPress={() => router.push("/(protected)/notificationInbox")}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `Notifications, ${countLabel} unseen` : "Notifications"}
    >
      <FontAwesome5 name="bell" solid size={14} color={Colors.gray} />
      {count > 0 ? (
        <View pointerEvents="none" style={styles.badge}>
          <ThemedText style={styles.badgeText}>{countLabel}</ThemedText>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  badge: {
    position: "absolute",
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: Colors.accent.primary,
    borderWidth: 2,
    borderColor: Colors.background.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: Colors.background.primary,
    fontSize: 10,
    lineHeight: 14,
    fontFamily: Typography.family.primary.bold,
  },
});
