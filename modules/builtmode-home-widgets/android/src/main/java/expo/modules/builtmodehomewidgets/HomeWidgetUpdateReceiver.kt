package expo.modules.builtmodehomewidgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** How late Android may run a change to save battery. 10 minutes is the shortest it allows. */
private const val UPDATE_WINDOW_MS = 10 * 60 * 1000L

/** Runs when the next scheduled widget change is due. */
class HomeWidgetUpdateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val result = goAsync()
    CoroutineScope(Dispatchers.Default).launch {
      try {
        redrawHomeWidgets(context.applicationContext)
      } finally {
        result.finish()
      }
    }
  }
}

/** Shows the current entry in every widget and schedules the next change. */
suspend fun redrawHomeWidgets(context: Context) {
  refreshAndScheduleNext(context)
  WeeklyTargetWidget().updateAll(context)
  WorkoutCalendarWidget().updateAll(context)
}

/** Also runs when Android redraws a widget itself, such as after a restart, which clears alarms. */
fun refreshAndScheduleNext(context: Context) {
  val nextChangeAtMs = HomeWidgetStore.refresh(context)
  val alarmManager = context.getSystemService(AlarmManager::class.java)
  val update = PendingIntent.getBroadcast(
    context,
    0,
    Intent(context, HomeWidgetUpdateReceiver::class.java),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
  if (nextChangeAtMs != null && hasHomeWidgets(context)) {
    // Doesn't wake the phone: a change that comes while it sleeps is drawn when it wakes.
    alarmManager.setWindow(AlarmManager.RTC, nextChangeAtMs, UPDATE_WINDOW_MS, update)
  } else {
    alarmManager.cancel(update)
  }
}

private fun hasHomeWidgets(context: Context): Boolean {
  val manager = AppWidgetManager.getInstance(context)
  return listOf(WeeklyTargetWidgetReceiver::class.java, WorkoutCalendarWidgetReceiver::class.java)
    .any { manager.getAppWidgetIds(ComponentName(context, it)).isNotEmpty() }
}
