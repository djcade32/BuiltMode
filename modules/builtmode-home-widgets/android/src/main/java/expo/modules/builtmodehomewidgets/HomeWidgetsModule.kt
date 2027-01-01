package expo.modules.builtmodehomewidgets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.launch

class HomeWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BuiltModeHomeWidgets")
    // Saves before returning, so signing out can't be overwritten by an earlier refresh.
    Function("setTimeline") { timelineJson: String ->
      val context = requireNotNull(appContext.reactContext).applicationContext
      HomeWidgetStore.save(context, timelineJson)
      appContext.backgroundCoroutineScope.launch { redrawHomeWidgets(context) }
      Unit
    }
  }
}
