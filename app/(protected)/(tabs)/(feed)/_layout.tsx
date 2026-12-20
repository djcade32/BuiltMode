import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";

export const unstable_settings = {
  initialRouteName: "feed",
};

const FeedLayout = () => {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
        <Stack.Screen name="feed" />
        <Stack.Screen name="friendsList" />
        <Stack.Screen name="findFriends" />
        <Stack.Screen name="(friendProfile)/[id]" />
        <Stack.Screen name="crews/create" />
        <Stack.Screen name="crews/[id]/index" />
        <Stack.Screen name="crews/[id]/edit" />
        <Stack.Screen name="crews/[id]/invite" />
        <Stack.Screen name="crews/[id]/leaderboard" />
        <Stack.Screen name="crews/[id]/progress" />
        <Stack.Screen name="crews/[id]/milestones" />
      </Stack>
    </GestureHandlerRootView>
  );
};

export default FeedLayout;
