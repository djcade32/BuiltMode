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

    AsyncFunction("getActiveCalories") { (startedAtMs: Double, completedAtMs: Double, preferredSource: String?) async throws -> [String: Any]? in
      guard startedAtMs.isFinite, completedAtMs.isFinite,
            startedAtMs > 0, completedAtMs > startedAtMs else { return nil }
      return try await self.activeCalories(
        from: Date(timeIntervalSince1970: startedAtMs / 1000),
        to: Date(timeIntervalSince1970: completedAtMs / 1000),
        preferredSource: preferredSource
      )
    }

    AsyncFunction("getOtherAppWorkouts") { (startedAtMs: Double, completedAtMs: Double) async throws -> [[String: Any]] in
      guard startedAtMs.isFinite, completedAtMs.isFinite,
            startedAtMs > 0, completedAtMs > startedAtMs else { return [] }
      return try await self.otherAppWorkouts(
        from: Date(timeIntervalSince1970: startedAtMs / 1000),
        to: Date(timeIntervalSince1970: completedAtMs / 1000)
      )
    }

    AsyncFunction("deleteWorkout") { (syncIdentifier: String) async throws in
      guard !syncIdentifier.isEmpty else { return }
      let savedByBuiltMode = NSCompoundPredicate(andPredicateWithSubpredicates: [
        HKQuery.predicateForObjects(from: HKSource.default()),
        HKQuery.predicateForObjects(
          withMetadataKey: HKMetadataKeySyncIdentifier,
          operatorType: .equalTo,
          value: syncIdentifier
        ),
      ])
      _ = try await self.healthStore.deleteObjects(of: HKObjectType.workoutType(), predicate: savedByBuiltMode)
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

      // Active calories are only read for display, and workouts only to avoid saving duplicates.
      // No distance or heart-rate permissions.
      try await self.healthStore.requestAuthorization(
        toShare: [HKObjectType.workoutType()],
        read: [self.activeEnergyType, HKObjectType.workoutType()]
      )

      // Completing the permission sheet does not mean the user granted access.
      return self.workoutAuthorizationStatus()
    }
  }

  // Apple Health returns only BuiltMode's own workouts when read access is denied.
  private func otherAppWorkouts(from start: Date, to end: Date) async throws -> [[String: Any]] {
    let timeRange = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
    let query = HKSampleQueryDescriptor(predicates: [.workout(timeRange)], sortDescriptors: [])
    return try await query.result(for: healthStore)
      .filter { $0.sourceRevision.source != HKSource.default() }
      .map {
        [
          "startedAtMs": $0.startDate.timeIntervalSince1970 * 1000,
          "completedAtMs": $0.endDate.timeIntervalSince1970 * 1000,
          "source": $0.sourceRevision.source.bundleIdentifier,
        ]
      }
  }

  // Apple Health returns no samples when read access is denied, so nil can mean either case.
  private func activeCalories(from start: Date, to end: Date, preferredSource: String?) async throws -> [String: Any]? {
    let timeRange = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
    let query = HKSampleQueryDescriptor(
      predicates: [.quantitySample(type: activeEnergyType, predicate: timeRange)],
      sortDescriptors: []
    )
    let samples = try await query.result(for: healthStore)

    var caloriesBySource: [String: Double] = [:]
    var namesBySource: [String: String] = [:]
    for sample in samples where !isPhoneEstimate(sample) {
      let calories = sample.quantity.doubleValue(for: .kilocalorie())
      let sampleDuration = sample.endDate.timeIntervalSince(sample.startDate)
      let overlap = min(sample.endDate, end).timeIntervalSince(max(sample.startDate, start))
      // Count only the part of the sample that falls inside the workout.
      let share = sampleDuration > 0 ? max(0, overlap) / sampleDuration : 1
      let source = sample.sourceRevision.source.bundleIdentifier
      caloriesBySource[source, default: 0] += calories * share
      namesBySource[source] = sourceName(of: sample)
    }
    // Sources can measure the same effort, so pick one instead of adding them:
    // the app that logged the matching workout, otherwise the highest total.
    let chosen: String?
    if let preferredSource, (caloriesBySource[preferredSource] ?? 0) > 0 {
      chosen = preferredSource
    } else {
      chosen = caloriesBySource.max { $0.value < $1.value }?.key
    }
    guard let chosen, let calories = caloriesBySource[chosen] else { return nil }
    return ["calories": calories, "source": chosen, "sourceName": namesBySource[chosen] as Any]
  }

  // An Apple Watch's own name often includes its owner's name, so it is shown only as "Apple Watch".
  private func sourceName(of sample: HKQuantitySample) -> String {
    if sample.sourceRevision.productType?.hasPrefix("Watch") == true { return "Apple Watch" }
    return sample.sourceRevision.source.name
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
