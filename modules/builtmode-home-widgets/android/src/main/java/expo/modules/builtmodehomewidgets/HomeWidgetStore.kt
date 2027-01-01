package expo.modules.builtmodehomewidgets

import android.content.Context
import android.util.AtomicFile
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** What the widgets draw. Mirrors HomeWidgetState in lib/utils/widgetState.ts, which explains each field. */
data class HomeWidgetState(
  val status: String = "empty",
  val title: String = "",
  val activeDays: Int = 0,
  val targetDays: Int = 0,
  val detail: String = "",
  val streakWeeks: Int = 0,
  val calendarCells: String = "",
  val calendarDays: List<Int> = emptyList(),
  val todayCell: Int = -1,
) {
  val isEmpty get() = status == "empty"
}

private data class TimelineEntry(val startsAtMs: Long, val state: HomeWidgetState)

/** Keeps the schedule the app sends, a JSON list of { startsAtMs, state } with the oldest first. */
object HomeWidgetStore {
  private val currentState = MutableStateFlow(HomeWidgetState())

  /** The widgets watch this, so one that is already being drawn still picks up new data. */
  val state: StateFlow<HomeWidgetState> = currentState

  @Synchronized
  fun save(context: Context, timelineJson: String) {
    val file = timelineFile(context)
    val output = file.startWrite()
    try {
      output.write(timelineJson.toByteArray())
      file.finishWrite(output)
    } catch (error: Exception) {
      file.failWrite(output)
      throw error
    }
  }

  /** Switches to the entry for the current time. Returns when the next one starts, or null after the last. */
  @Synchronized
  fun refresh(context: Context): Long? {
    val now = System.currentTimeMillis()
    val timeline = readTimeline(context)
    currentState.value = timeline.lastOrNull { it.startsAtMs <= now }?.state ?: HomeWidgetState()
    return timeline.firstOrNull { it.startsAtMs > now }?.startsAtMs
  }

  private fun readTimeline(context: Context): List<TimelineEntry> {
    val file = timelineFile(context)
    if (!file.baseFile.exists()) return emptyList()
    return try {
      val entries = JSONArray(String(file.readFully()))
      List(entries.length()) { index ->
        val entry = entries.getJSONObject(index)
        TimelineEntry(entry.getLong("startsAtMs"), parseState(entry.getJSONObject("state")))
      }
    } catch (error: Exception) {
      Log.w("HomeWidgetStore", "Couldn't read the widget schedule", error)
      emptyList()
    }
  }

  private fun parseState(json: JSONObject): HomeWidgetState {
    val calendarDays = json.getJSONArray("calendarDays")
    return HomeWidgetState(
      status = json.getString("status"),
      title = json.getString("title"),
      activeDays = json.getInt("activeDays"),
      targetDays = json.getInt("targetDays"),
      detail = json.getString("detail"),
      streakWeeks = json.getInt("streakWeeks"),
      calendarCells = json.getString("calendarCells"),
      calendarDays = List(calendarDays.length()) { calendarDays.getInt(it) },
      todayCell = json.getInt("todayCell"),
    )
  }

  // Not backed up, so a new phone never shows progress before the user signs in.
  private fun timelineFile(context: Context) = AtomicFile(File(context.noBackupFilesDir, "home-widgets.json"))
}
