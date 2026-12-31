import WidgetKit
import SwiftUI
internal import ExpoWidgets

struct WeeklyTargetWidget: Widget {
  let name: String = "WeeklyTargetWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: name, provider: WidgetsTimelineProvider(name: name)) { entry in
      WidgetsEntryView(entry: entry)
    }
    .configurationDisplayName("Weekly Target")
    .description("See this week's progress and your streak.")
    .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryCircular])
    .contentMarginsDisabled()
  }
}