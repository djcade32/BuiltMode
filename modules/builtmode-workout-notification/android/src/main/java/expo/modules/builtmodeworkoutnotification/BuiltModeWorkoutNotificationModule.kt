package expo.modules.builtmodeworkoutnotification

import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BuiltModeWorkoutNotificationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BuiltModeWorkoutNotification")
    // Both run on the main thread, like WorkoutTimerService, so card updates never race.
    AsyncFunction("dismiss") {
      WorkoutNotifications.dismiss(requireNotNull(appContext.reactContext))
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("show") { data: Map<String, Any?> ->
      WorkoutNotifications.show(requireNotNull(appContext.reactContext), data)
    }.runOnQueue(Queues.MAIN)
  }
}
