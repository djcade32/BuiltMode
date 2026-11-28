import ExpoModulesCore
import HealthKit

public class BuiltModeHealthKitModule: Module {
  private lazy var healthStore = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("BuiltModeHealthKit")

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
