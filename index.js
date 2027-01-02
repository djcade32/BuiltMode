import "react-native-get-random-values";
import "./lib/intl-polyfills";
import { AppRegistry, Platform } from "react-native";

if (Platform.OS === "android") {
  // Handles every workout card button: Complete Set and the rest view's -15s, +15s, and Skip.
  AppRegistry.registerHeadlessTask("BuiltModeCompleteSet", () => async (data) => {
    const { completeSetFromNotification, controlTimerFromNotification } = require("./services/workout-notification-task");
    if (data?.action === "adjust-timer" || data?.action === "skip-timer") {
      await controlTimerFromNotification(data);
    } else {
      await completeSetFromNotification(data);
    }
  });
}

// Receives GPS points during a run, including while the phone is locked.
require("./services/run-location-service");

// Register background handlers before the router initializes the app.
require("expo-router/entry");
