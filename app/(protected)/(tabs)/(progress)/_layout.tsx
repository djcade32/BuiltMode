import { Stack } from "expo-router";

export const unstable_settings = {
  initialRouteName: "progress",
};

const ProgressLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
      <Stack.Screen name="progress" />
    </Stack>
  );
};

export default ProgressLayout;
