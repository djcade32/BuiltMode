package expo.modules.builtmodehomewidgets

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

// The same colors as the iPhone widgets.
val BackgroundColor = Color(0xFF0F1113)
val WhiteColor = Color.White
val MutedColor = Color(0xFF9CA3AF)
val GoldColor = Color(0xFFC6A34A)
val BlueColor = Color(0xFF4A6C8C)
val UnfilledColor = Color(0xFF2A2E35)

/** The dark card behind both widgets. Tapping it opens BuiltMode. */
@Composable
fun WidgetCard(description: String, padding: Int, content: @Composable () -> Unit) {
  val context = LocalContext.current
  val openApp = requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
  Box(
    modifier = GlanceModifier
      .fillMaxSize()
      .appWidgetBackground()
      .background(BackgroundColor)
      .cornerRadius(24.dp)
      .padding(padding.dp)
      .clickable(actionStartActivity(openApp))
      .semantics { contentDescription = description },
    contentAlignment = Alignment.Center,
    content = content,
  )
}

/** Shown when signed out, or when the app hasn't been opened for two weeks. */
@Composable
fun OpenAppCard(message: String) {
  WidgetCard(description = message, padding = 16) {
    WidgetText(message, size = 15, color = WhiteColor, fontWeight = FontWeight.Bold, maxLines = 4)
  }
}

/** The week's title, day count, bars, detail and streak. */
@Composable
fun WeekProgress(state: HomeWidgetState, modifier: GlanceModifier = GlanceModifier) {
  val filledColor = if (state.status == "practice" || state.status == "deload") BlueColor else GoldColor
  Column(modifier = modifier) {
    WidgetText(state.title, size = 11, color = MutedColor, fontFamily = FontFamily.Monospace)
    Spacer(GlanceModifier.defaultWeight())
    Row(verticalAlignment = Alignment.Bottom) {
      WidgetText(
        "${state.activeDays}",
        size = 40,
        color = if (state.status == "met") GoldColor else WhiteColor,
        fontWeight = FontWeight.Bold,
      )
      WidgetText(
        " / ${state.targetDays}",
        size = 18,
        color = MutedColor,
        fontWeight = FontWeight.Medium,
        modifier = GlanceModifier.padding(bottom = 6.dp),
      )
    }
    Spacer(GlanceModifier.height(4.dp))
    Row(modifier = GlanceModifier.fillMaxWidth()) {
      // Padding makes the gaps because a Glance row holds at most 10 items.
      repeat(state.targetDays) { index ->
        Box(modifier = GlanceModifier.defaultWeight().padding(end = 4.dp)) {
          Spacer(
            GlanceModifier
              .fillMaxWidth()
              .height(6.dp)
              .cornerRadius(3.dp)
              .background(if (index < state.activeDays) filledColor else UnfilledColor),
          )
        }
      }
    }
    Spacer(GlanceModifier.height(8.dp))
    // Two lines, so "New week starts Monday" fits in a narrow widget.
    WidgetText(state.detail, size = 13, color = WhiteColor, fontWeight = FontWeight.Bold, maxLines = 2)
    if (state.status != "practice") StreakLine(state.streakWeeks)
  }
}

@Composable
private fun StreakLine(streakWeeks: Int) {
  Row(verticalAlignment = Alignment.CenterVertically) {
    Image(
      provider = ImageProvider(R.drawable.ic_flame),
      contentDescription = null,
      // Gray without a streak, so a gold flame always means one is running.
      colorFilter = ColorFilter.tint(ColorProvider(if (streakWeeks > 0) GoldColor else MutedColor)),
      modifier = GlanceModifier.size(14.dp),
    )
    Spacer(GlanceModifier.width(4.dp))
    WidgetText(streakLabel(streakWeeks), size = 12, color = MutedColor)
  }
}

@Composable
fun WidgetText(
  text: String,
  size: Int,
  color: Color,
  modifier: GlanceModifier = GlanceModifier,
  fontWeight: FontWeight = FontWeight.Normal,
  fontFamily: FontFamily? = null,
  maxLines: Int = 1,
) {
  Text(
    text,
    modifier = modifier,
    maxLines = maxLines,
    style = TextStyle(
      color = ColorProvider(color),
      fontSize = fixedTextSize(LocalContext.current, size),
      fontWeight = fontWeight,
      fontFamily = fontFamily,
    ),
  )
}

fun streakLabel(streakWeeks: Int) = "$streakWeeks-week streak"

fun weekDescription(state: HomeWidgetState) =
  "${state.activeDays} of ${state.targetDays} days this week. ${state.detail}. ${streakLabel(state.streakWeeks)}"

/** A widget can't grow with the phone's font size, so its text stays the size that fits. */
private fun fixedTextSize(context: Context, size: Int): TextUnit =
  (size / context.resources.configuration.fontScale).sp
