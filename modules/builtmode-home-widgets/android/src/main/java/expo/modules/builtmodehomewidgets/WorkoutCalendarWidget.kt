package expo.modules.builtmodehomewidgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.unit.ColorProvider

private const val DAYS_IN_WEEK = 7
private const val WIDE_WIDTH = 250
private const val WIDE_GAP = 20
private const val CELL_GAP = 2
private val WEEKDAYS = listOf("M", "T", "W", "T", "F", "S", "S")
private val RestDayColor = Color(0xFF1F2228)

// Drawn as images because Glance can only round corners on Android 12 and later.
private val dayCircle by lazy { drawCircle(Paint.Style.FILL) }
private val todayRing by lazy { drawCircle(Paint.Style.STROKE) }

/** The last four weeks of workouts. A wide widget adds this week's progress. */
class WorkoutCalendarWidget : GlanceAppWidget() {
  override val sizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    refreshAndScheduleNext(context)
    provideContent {
      val state by HomeWidgetStore.state.collectAsState()
      if (state.isEmpty) {
        OpenAppCard("Open BuiltMode to see your workouts")
      } else {
        CalendarCard(state)
      }
    }
  }
}

class WorkoutCalendarWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = WorkoutCalendarWidget()
}

@Composable
private fun CalendarCard(state: HomeWidgetState) {
  val size = LocalSize.current
  val isWide = size.width >= WIDE_WIDTH.dp
  val padding = if (isWide) 16 else 8
  val trainedDays = "Trained ${state.calendarCells.count { it == '1' }} days in the last 4 weeks"

  WidgetCard(
    description = if (isWide) "${weekDescription(state)}. $trainedDays" else trainedDays,
    padding = padding,
  ) {
    if (isWide) {
      Row(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
        WeekProgress(state, GlanceModifier.defaultWeight().fillMaxHeight())
        Spacer(GlanceModifier.width(WIDE_GAP.dp))
        Calendar(state, cellSize(size, padding, isWide = true, state))
      }
    } else {
      Calendar(state, cellSize(size, padding, isWide = false, state))
    }
  }
}

/** The largest day circle that fits, so the calendar fills widgets of any size. */
private fun cellSize(size: DpSize, padding: Int, isWide: Boolean, state: HomeWidgetState): Int {
  val rows = state.calendarCells.length / DAYS_IN_WEEK + 1 // One more for the weekday letters.
  val width = size.width.value - padding * 2
  val calendarWidth = if (isWide) (width - WIDE_GAP) / 2 else width
  val height = size.height.value - padding * 2
  return (minOf(calendarWidth / DAYS_IN_WEEK, height / rows).toInt() - CELL_GAP).coerceIn(12, 30)
}

@Composable
private fun Calendar(state: HomeWidgetState, cellSize: Int) {
  val textSize = (cellSize * 0.55f).toInt()
  Column {
    Row {
      WEEKDAYS.forEach { day ->
        CalendarCell(cellSize) { WidgetText(day, size = textSize, color = MutedColor, fontWeight = FontWeight.Medium) }
      }
    }
    state.calendarCells.chunked(DAYS_IN_WEEK).forEachIndexed { row, cells ->
      Row {
        cells.forEachIndexed { column, cell ->
          val index = row * DAYS_IN_WEEK + column
          CalendarCell(cellSize) {
            if (cell != '-') DayCircle(state.calendarDays[index], cell == '1', index == state.todayCell, cellSize, textSize)
          }
        }
      }
    }
  }
}

@Composable
private fun CalendarCell(cellSize: Int, content: @Composable () -> Unit) {
  Box(
    modifier = GlanceModifier.size((cellSize + CELL_GAP).dp),
    contentAlignment = Alignment.Center,
    content = content,
  )
}

@Composable
private fun DayCircle(day: Int, isTrained: Boolean, isToday: Boolean, cellSize: Int, textSize: Int) {
  TintedCircle(dayCircle, if (isTrained) GoldColor else RestDayColor, cellSize)
  if (isToday && !isTrained) TintedCircle(todayRing, GoldColor, cellSize)
  WidgetText(
    "$day",
    size = textSize,
    color = if (isTrained) BackgroundColor else MutedColor,
    fontWeight = FontWeight.Bold,
  )
}

@Composable
private fun TintedCircle(circle: Bitmap, color: Color, size: Int) {
  Image(
    provider = ImageProvider(circle),
    contentDescription = null,
    colorFilter = ColorFilter.tint(ColorProvider(color)),
    modifier = GlanceModifier.size(size.dp),
  )
}

private fun drawCircle(style: Paint.Style): Bitmap {
  val size = 96
  val lineWidth = 8f
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = android.graphics.Color.WHITE
    this.style = style
    strokeWidth = lineWidth
  }
  val radius = if (style == Paint.Style.STROKE) (size - lineWidth) / 2 else size / 2f
  return Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also {
    Canvas(it).drawCircle(size / 2f, size / 2f, radius, paint)
  }
}
