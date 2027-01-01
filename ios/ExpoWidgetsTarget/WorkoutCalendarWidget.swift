import WidgetKit
import SwiftUI
internal import ExpoWidgets

struct WorkoutCalendarWidget: Widget {
  let name: String = "WorkoutCalendarWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: name, provider: WidgetsTimelineProvider(name: name)) { entry in
      WidgetsEntryView(entry: entry)
    }
    .configurationDisplayName("Workout Calendar")
    .description("See the days you trained in the last four weeks.")
    .supportedFamilies([.systemSmall, .systemMedium])
    .contentMarginsDisabled()
  }
}