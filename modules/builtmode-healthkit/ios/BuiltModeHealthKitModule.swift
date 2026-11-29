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

      // Export-only: no read access, energy, distance, or heart-rate permissions.
      try await self.healthStore.requestAuthorization(
        toShare: [HKObjectType.workoutType()],
        read: []
      )

      // Completing the permission sheet does not mean the user granted access.
      return self.workoutAuthorizationStatus()
    }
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
