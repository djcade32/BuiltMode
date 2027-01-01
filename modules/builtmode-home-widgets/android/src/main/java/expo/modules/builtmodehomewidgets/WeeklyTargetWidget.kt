package expo.modules.builtmodehomewidgets

import android.content.Context
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.fillMaxSize

/** This week's progress and streak. */
class WeeklyTargetWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    refreshAndScheduleNext(context)
    provideContent {
      val state by HomeWidgetStore.state.collectAsState()
      if (state.isEmpty) {
        OpenAppCard("Open BuiltMode to see your week")
      } else {
        WidgetCard(description = weekDescription(state), padding = 16) {
          WeekProgress(state, GlanceModifier.fillMaxSize())
        }
      }
    }
  }
}

class WeeklyTargetWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = WeeklyTargetWidget()
}
