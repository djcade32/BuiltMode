import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { Template } from "@/functions/src/types/template";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useUserTemplatesInfinite } from "@/hooks/workouts/useUserTemplatesInfinite";
import { getCrewErrorMessage, setCrewWorkout } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome6 } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, FlatList, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Where the owner picks one of their saved templates as this week's crew workout. */
export default function PickCrewWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useUserTemplatesInfinite(uid, 20);
  const templates = data?.pages.flatMap((page) => page.items) ?? [];

  const pick = useMutation({
    mutationFn: (templateId: string) => setCrewWorkout({ crewId, templateId }),
    onSuccess: () => router.back(),
    onError: (failure) => Alert.alert("Couldn't pick workout", getCrewErrorMessage(failure)),
    // Refresh either way: it can fail because a member just finished the current one.
    onSettled: () => queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) }),
  });

  const confirmPick = (template: Template) => {
    Alert.alert(
      `Pick ${template.name}?`,
      "It'll be your crew's workout for this week. You can change it until someone finishes it.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Pick Workout", onPress: () => pick.mutate(template.id) },
      ],
    );
  };

  const renderTemplate = ({ item }: { item: Template }) => (
    <TouchableOpacity
      activeOpacity={0.8}
      style={styles.row}
      onPress={() => confirmPick(item)}
      disabled={pick.isPending}
      accessibilityRole="button"
      accessibilityLabel={`Pick ${item.name}`}
    >
      <View style={styles.info}>
        <ThemedText style={styles.name} numberOfLines={1}>{item.name}</ThemedText>
        <ThemedText style={styles.meta}>
          {item.exercises.length} {item.exercises.length === 1 ? "exercise" : "exercises"}
        </ThemedText>
      </View>
      {pick.isPending && pick.variables === item.id
        ? <ActivityIndicator size="small" color={Colors.accent.primary} />
        : <FontAwesome6 name="chevron-right" size={14} color={Colors.icon} />}
    </TouchableOpacity>
  );

  const emptyMessage = error
    ? "Something went wrong loading your templates."
    : "You don't have any templates yet. Save a workout as a template, then pick it here.";

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="PICK A WORKOUT" />
      {isLoading ? (
        <ActivityIndicator accessibilityLabel="Loading templates" color={Colors.icon} style={styles.loading} />
      ) : (
        <FlatList
          data={templates}
          keyExtractor={(template) => template.id}
          renderItem={renderTemplate}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <ThemedText style={styles.meta}>
              Choose from your templates. Weights and notes aren&apos;t shared with your crew.
            </ThemedText>
          }
          ListEmptyComponent={<ThemedText style={styles.empty}>{emptyMessage}</ThemedText>}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) fetchNextPage();
          }}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={Colors.icon} /> : null}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  loading: { paddingVertical: 48 },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  meta: { fontSize: 13, color: Colors.text.secondary },
  empty: { paddingVertical: 48, fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
});
