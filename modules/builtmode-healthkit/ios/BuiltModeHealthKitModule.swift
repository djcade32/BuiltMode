import ExpoModulesCore
import HealthKit

struct CompletedHealthWorkout: Record {
  @Field var syncIdentifier: String = ""
  @Field var activityType: String = ""
  @Field var startedAtMs: Double = 0
  @Field var completedAtMs: Double = 0
  @Field var durationSeconds: Double = 0
}

public class BuiltModeHealthKitModule: Module {
  private lazy var healthStore = HKHealthStore()
  private let activeEnergyType = HKQuantityType(.activeEnergyBurned)

  public func definition() -> ModuleDefinition {
    Name("BuiltModeHealthKit")

    AsyncFunction("saveWorkout") { (input: CompletedHealthWorkout) async throws in
      guard self.workoutAuthorizationStatus() == "authorized" else {
        throw NSError(domain: "BuiltModeHealthKit", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: "Workout write access is required."])
      }
      let elapsed = (input.completedAtMs - input.startedAtMs) / 1000
      guard !input.syncIdentifier.isEmpty,
            input.startedAtMs.isFinite, input.completedAtMs.isFinite,
            input.startedAtMs > 0, elapsed > 0,
            input.durationSeconds.isFinite, input.durationSeconds > 0,
            input.durationSeconds <= elapsed + 1 else {
        throw NSError(domain: "BuiltModeHealthKit", code: 2,
                      userInfo: [NSLocalizedDescriptionKey: "Invalid workout dates or duration."])
      }
      let activity: HKWorkoutActivityType
      switch input.activityType {
      case "traditionalStrengthTraining": activity = .traditionalStrengthTraining
      case "mixedCardio": activity = .mixedCardio
      case "crossTraining": activity = .crossTraining
      default: activity = .other
      }
      // BuiltMode records active duration but not individual pause timestamps.
      // This summary initializer preserves both actual dates and active duration;
      // a builder would require inventing pause events to reproduce that duration.
      let workout = HKWorkout(
        activityType: activity,
        start: Date(timeIntervalSince1970: input.startedAtMs / 1000),
        end: Date(timeIntervalSince1970: input.completedAtMs / 1000),
        duration: input.durationSeconds,
        totalEnergyBurned: nil,
        totalDistance: nil,
        metadata: [HKMetadataKeySyncIdentifier: input.syncIdentifier,
                   HKMetadataKeySyncVersion: 1]
      )
      try await self.healthStore.save(workout)
    }

    AsyncFunction("getActiveCalories") { (startedAtMs: Double, completedAtMs: Double) async throws -> Double? in
      guard startedAtMs.isFinite, completedAtMs.isFinite,
            startedAtMs > 0, completedAtMs > startedAtMs else { return nil }
      return try await self.activeCalories(
        from: Date(timeIntervalSince1970: startedAtMs / 1000),
        to: Date(timeIntervalSince1970: completedAtMs / 1000)
      )
    }

    Function("isAvailable") {
      HKHealthStore.isHealthDataAvailable()
    }

    AsyncFunction("getWorkoutAuthorizationStatus") { () -> String in
      self.workoutAuthorizationStatus()
    }

    AsyncFunction("requestWorkoutAuthorization") { () async throws -> String in
      guard HKHealthStore.isHealthDataAvailable() else {
        return "unavailable"
      }

      // Active calories are only read for display. No distance or heart-rate permissions.
      try await self.healthStore.requestAuthorization(
        toShare: [HKObjectType.workoutType()],
        read: [self.activeEnergyType]
      )

      // Completing the permission sheet does not mean the user granted access.
      return self.workoutAuthorizationStatus()
    }
  }

  // Apple Health returns no samples when read access is denied, so nil can mean either case.
  private func activeCalories(from start: Date, to end: Date) async throws -> Double? {
    let timeRange = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
    let query = HKSampleQueryDescriptor(
      predicates: [.quantitySample(type: activeEnergyType, predicate: timeRange)],
      sortDescriptors: []
    )
    let samples = try await query.result(for: healthStore)

    var caloriesBySource: [String: Double] = [:]
    for sample in samples where !isPhoneEstimate(sample) {
      let calories = sample.quantity.doubleValue(for: .kilocalorie())
      let sampleDuration = sample.endDate.timeIntervalSince(sample.startDate)
      let overlap = min(sample.endDate, end).timeIntervalSince(max(sample.startDate, start))
      // Count only the part of the sample that falls inside the workout.
      let share = sampleDuration > 0 ? max(0, overlap) / sampleDuration : 1
      caloriesBySource[sample.sourceRevision.source.bundleIdentifier, default: 0] += calories * share
    }
    // Sources can measure the same effort, so use the highest total instead of adding them.
    return caloriesBySource.values.max()
  }

  // An iPhone resting on a bench records almost nothing. Other apps on the iPhone
  // may be syncing a wearable, so only Apple's own iPhone samples are ignored.
  private func isPhoneEstimate(_ sample: HKQuantitySample) -> Bool {
    let revision = sample.sourceRevision
    return revision.productType?.hasPrefix("iPhone") == true
      && revision.source.bundleIdentifier.lowercased().hasPrefix("com.apple.health")
  }

  private func workoutAuthorizationStatus() -> String {
    guard HKHealthStore.isHealthDataAvailable() else {
      return "unavailable"
    }

    switch healthStore.authorizationStatus(for: HKObjectType.workoutType()) {
    case .notDetermined:
      return "notDetermined"
    case .sharingAuthorized:
      return "authorized"
    case .sharingDenied:
      return "denied"
    @unknown default:
      return "unavailable"
    }
  }
}
