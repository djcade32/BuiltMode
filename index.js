import "react-native-get-random-values";
import "./lib/intl-polyfills";
import { AppRegistry, Platform } from "react-native";

if (Platform.OS === "android") {
  AppRegistry.registerHeadlessTask("BuiltModeCompleteSet", () => async (data) => {
    const { completeSetFromNotification } = require("./services/workout-notification-task");
    await completeSetFromNotification(data);
  });
}

// Register background handlers before the router initializes the app.
require("expo-router/entry");
