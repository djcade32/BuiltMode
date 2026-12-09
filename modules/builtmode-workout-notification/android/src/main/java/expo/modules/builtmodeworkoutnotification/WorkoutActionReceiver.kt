package expo.modules.builtmodeworkoutnotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.facebook.react.HeadlessJsTaskService

class WorkoutActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val task = Intent(context, WorkoutActionTaskService::class.java)
    when (intent.action) {
      ACTION_COMPLETE_SET -> {
        if (!copyExtras(intent, task, listOf("uid", "workoutId", "exerciseId", "setId"))) return
        task.putExtra("action", "complete-set")
      }
      ACTION_ADJUST_TIMER -> {
        if (!copyExtras(intent, task, listOf("uid", "workoutId", "timerId", "seconds"))) return
        task.putExtra("action", "adjust-timer")
        // Update the card now; the JS task then updates the app's timer to match.
        val seconds = intent.getStringExtra("seconds")?.toIntOrNull()
        if (seconds == 15 || seconds == -15) WorkoutTimerService.adjust(intent.getStringExtra("timerId")!!, seconds)
      }
      ACTION_SKIP_TIMER -> {
        if (!copyExtras(intent, task, listOf("uid", "workoutId", "timerId"))) return
        task.putExtra("action", "skip-timer")
        WorkoutTimerService.skip(context, intent.getStringExtra("timerId")!!)
      }
      else -> return
    }
    try {
      // A direct notification interaction grants a temporary background execution allowance.
      context.startService(task)
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } catch (error: IllegalStateException) {
      Log.w("BuiltModeWorkout", "Android prevented the workout action from starting", error)
    }
  }

  /** Copies the required string extras, or returns false if any is missing. */
  private fun copyExtras(from: Intent, to: Intent, keys: List<String>): Boolean {
    for (key in keys) {
      val value = from.getStringExtra(key)?.takeIf { it.isNotBlank() } ?: return false
      to.putExtra(key, value)
    }
    return true
  }
}
