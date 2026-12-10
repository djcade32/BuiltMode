import ExerciseRecordRow from "@/components/exercises/ExerciseRecordRow";
import { ThemedText } from "@/components/themed-text";
import { Colors } from "@/constants/theme";
import { useExerciseStatsListInfinite } from "@/hooks/workouts/useExerciseStats";
import { ReactElement } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";

type Props = {
  uid: string;
  ListHeaderComponent?: ReactElement;
};

/**
 * Every exercise the user has logged with its headline PR, most recently trained first.
 * Shared so a future Progress tab can show the same list.
 */
const PersonalRecordsList = ({ uid, ListHeaderComponent }: Props) => {
  const query = useExerciseStatsListInfinite(uid);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <FlatList
      data={items}
      keyExtractor={(stats) => stats.exerciseId}
      renderItem={({ item }) => <ExerciseRecordRow stats={item} />}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListHeaderComponent={ListHeaderComponent}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      ListEmptyComponent={
        query.isPending ? (
          <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading personal records" />
        ) : query.isError ? (
          <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
            <ThemedText style={styles.muted}>Unable to load personal records. Tap to retry.</ThemedText>
          </Pressable>
        ) : (
          <ThemedText style={styles.muted}>Finish a workout and your personal records will show up here.</ThemedText>
        )
      }
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={styles.footer} /> : null}
    />
  );
};

export default PersonalRecordsList;

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
  },
  separator: {
    height: 10,
  },
  muted: {
    fontSize: 12,
    color: Colors.text.secondary,
    textAlign: "center",
  },
  footer: {
    paddingTop: 16,
  },
});
