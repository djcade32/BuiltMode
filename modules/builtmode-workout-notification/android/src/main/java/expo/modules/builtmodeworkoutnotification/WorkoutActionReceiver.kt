package expo.modules.builtmodeworkoutnotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.facebook.react.HeadlessJsTaskService

class WorkoutActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != "builtmode.COMPLETE_SET") return
    val task = Intent(context, WorkoutActionTaskService::class.java)
    for (key in listOf("uid", "workoutId", "exerciseId", "setId")) {
      val value = intent.getStringExtra(key)?.takeIf { it.isNotBlank() } ?: return
      task.putExtra(key, value)
    }
    try {
      // A direct notification interaction grants a temporary background execution allowance.
      context.startService(task)
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } catch (error: IllegalStateException) {
      Log.w("BuiltModeWorkout", "Android prevented the workout action from starting", error)
    }
  }
}
