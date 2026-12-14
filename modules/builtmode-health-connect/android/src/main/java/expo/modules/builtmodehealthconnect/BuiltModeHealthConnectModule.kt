package expo.modules.builtmodehealthconnect

import android.content.Context
import android.content.Intent
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.time.Duration
import java.time.Instant

class CompletedHealthWorkout : Record {
  @Field var syncIdentifier: String = ""
  @Field var activityType: String = ""
  @Field var startedAtMs: Double = 0.0
  @Field var completedAtMs: Double = 0.0
  @Field var durationSeconds: Double = 0.0
}

class BuiltModeHealthConnectModule : Module() {
  // Active calories are only read for display. No distance or heart-rate permissions.
  private val writeExercise = HealthPermission.getWritePermission(ExerciseSessionRecord::class)
  private val readCalories = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
  private lateinit var permissionLauncher: AppContextActivityResultLauncher<HashSet<String>, Set<String>>

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is unavailable." }

  override fun definition() = ModuleDefinition {
    Name("BuiltModeHealthConnect")

    RegisterActivityContracts {
      permissionLauncher = registerForActivityResult(HealthPermissionContract())
    }

    Function("isAvailable") {
      isAvailable()
    }

    AsyncFunction("getWorkoutAuthorizationStatus") Coroutine { ->
      workoutAuthorizationStatus()
    }

    AsyncFunction("requestWorkoutAuthorization") Coroutine { ->
      if (!isAvailable()) return@Coroutine "unavailable"
      val requested = hashSetOf(writeExercise, readCalories)
      if (grantedPermissions().containsAll(requested)) return@Coroutine "authorized"
      permissionLauncher.launch(requested)
      // Calories are optional, so only workout access decides whether the account is connected.
      // Android stops showing the dialog after repeated denials, so "denied" sends people to Health Connect.
      if (writeExercise in grantedPermissions()) "authorized" else "denied"
    }

    AsyncFunction("getActiveCalories") Coroutine { startedAtMs: Double, completedAtMs: Double ->
      if (!startedAtMs.isFinite() || !completedAtMs.isFinite() ||
        startedAtMs <= 0 || completedAtMs <= startedAtMs ||
        !isAvailable() || readCalories !in grantedPermissions()
      ) {
        return@Coroutine null
      }
      activeCalories(
        Instant.ofEpochMilli(startedAtMs.toLong()),
        Instant.ofEpochMilli(completedAtMs.toLong()),
      )
    }

    AsyncFunction("saveWorkout") Coroutine { input: CompletedHealthWorkout ->
      if (workoutAuthorizationStatus() != "authorized") {
        throw HealthConnectException("Workout write access is required.")
      }
      val elapsed = (input.completedAtMs - input.startedAtMs) / 1000
      if (input.syncIdentifier.isEmpty() ||
        !input.startedAtMs.isFinite() || !input.completedAtMs.isFinite() ||
        input.startedAtMs <= 0 || elapsed <= 0 ||
        !input.durationSeconds.isFinite() || input.durationSeconds <= 0 ||
        input.durationSeconds > elapsed + 1
      ) {
        throw HealthConnectException("Invalid workout dates or duration.")
      }
      // Health Connect sessions have only start and end times. BuiltMode does not keep
      // pause timestamps, so the session spans the full workout, pauses included.
      val record = ExerciseSessionRecord(
        startTime = Instant.ofEpochMilli(input.startedAtMs.toLong()),
        startZoneOffset = null,
        endTime = Instant.ofEpochMilli(input.completedAtMs.toLong()),
        endZoneOffset = null,
        exerciseType = exerciseType(input.activityType),
        title = "BuiltMode workout",
        // The same client ID and version make retries replace the record instead of duplicating it.
        metadata = Metadata.activelyRecorded(
          device = Device(type = Device.TYPE_PHONE),
          clientRecordId = input.syncIdentifier,
          clientRecordVersion = 1L,
        ),
      )
      HealthConnectClient.getOrCreate(context).insertRecords(listOf(record))
      Unit
    }
  }

  private fun isAvailable(): Boolean =
    HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

  private suspend fun workoutAuthorizationStatus(): String {
    if (!isAvailable()) return "unavailable"
    // Health Connect does not report whether access was asked for before, only whether it is granted.
    return if (writeExercise in grantedPermissions()) "authorized" else "notDetermined"
  }

  private suspend fun grantedPermissions(): Set<String> =
    HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()

  private suspend fun activeCalories(start: Instant, end: Instant): Double? {
    val records = HealthConnectClient.getOrCreate(context).readRecords(
      ReadRecordsRequest(
        recordType = ActiveCaloriesBurnedRecord::class,
        timeRangeFilter = TimeRangeFilter.between(start, end),
        pageSize = 5000,
      ),
    ).records

    // Phone estimates are ignored: a phone resting on a bench records almost nothing.
    // Sources can measure the same effort, so use the highest total instead of adding them.
    return records
      .filter { it.metadata.device?.type != Device.TYPE_PHONE }
      .groupBy { it.metadata.dataOrigin.packageName }
      .values
      .maxOfOrNull { source -> source.sumOf { caloriesDuring(it, start, end) } }
  }

  // Counts only the part of the record that falls inside the workout.
  private fun caloriesDuring(record: ActiveCaloriesBurnedRecord, start: Instant, end: Instant): Double {
    val recordMs = Duration.between(record.startTime, record.endTime).toMillis()
    if (recordMs <= 0) return record.energy.inKilocalories
    val overlapMs = Duration.between(maxOf(record.startTime, start), minOf(record.endTime, end)).toMillis()
    return record.energy.inKilocalories * maxOf(0L, overlapMs) / recordMs
  }

  private fun exerciseType(activityType: String): Int = when (activityType) {
    "traditionalStrengthTraining" -> ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING
    "crossTraining" -> ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING
    // Health Connect has no general cardio type.
    else -> ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT
  }
}

// Adapts Health Connect's permission contract to Expo's activity-result API.
private class HealthPermissionContract : AppContextActivityResultContract<HashSet<String>, Set<String>> {
  private val contract = PermissionController.createRequestPermissionResultContract()

  override fun createIntent(context: Context, input: HashSet<String>): Intent =
    contract.createIntent(context, input)

  override fun parseResult(input: HashSet<String>, resultCode: Int, intent: Intent?): Set<String> =
    contract.parseResult(resultCode, intent)
}

private class HealthConnectException(message: String) : CodedException(message)
