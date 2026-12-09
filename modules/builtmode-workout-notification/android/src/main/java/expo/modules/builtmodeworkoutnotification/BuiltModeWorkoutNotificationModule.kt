package expo.modules.builtmodeworkoutnotification

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

internal const val WORKOUT_NOTIFICATION_ID = 48120
private const val CHANNEL_ID = "active-workout"

class BuiltModeWorkoutNotificationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BuiltModeWorkoutNotification")
    AsyncFunction("dismiss") {
      val context = requireNotNull(appContext.reactContext)
      context.getSystemService(NotificationManager::class.java).cancel(WORKOUT_NOTIFICATION_ID)
    }
    AsyncFunction("show") { data: Map<String, Any?> ->
      showNotification(requireNotNull(appContext.reactContext), data)
    }
  }

  private fun showNotification(context: Context, data: Map<String, Any?>): Boolean {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      val channel = NotificationChannel(CHANNEL_ID, "Active workout", NotificationManager.IMPORTANCE_LOW)
      channel.description = "Workout progress and Complete Set on the lock screen"
      channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      channel.setSound(null, null)
      channel.enableVibration(false)
      manager.createNotificationChannel(channel)
    }
    val channelBlocked = Build.VERSION.SDK_INT >= 26 &&
      manager.getNotificationChannel(CHANNEL_ID).importance == NotificationManager.IMPORTANCE_NONE
    if (!manager.areNotificationsEnabled() || channelBlocked ||
      (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) {
      manager.cancel(WORKOUT_NOTIFICATION_ID)
      return false
    }

    val openIntent = requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName)).apply {
      action = Intent.ACTION_VIEW
      setData(Uri.parse("builtmode://activeWorkout"))
      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val open = PendingIntent.getActivity(context, WORKOUT_NOTIFICATION_ID, openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    val builder = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL_ID)
      else Notification.Builder(context))
      .setSmallIcon(R.drawable.ic_workout_notification)
      .setContentTitle(data["title"] as String)
      .setContentText(data["text"] as String)
      .setStyle(Notification.BigTextStyle().bigText(data["text"] as String))
      .setContentIntent(open)
      .setCategory(Notification.CATEGORY_PROGRESS)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setWhen((data["timerStartedAtMs"] as Number).toLong())
      .setUsesChronometer(data["isPaused"] != true)
      .setShowWhen(data["isPaused"] != true)
    // Avoid leaving an abandoned workout on the lock screen indefinitely.
    if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(12 * 60 * 60 * 1000L)

    val exerciseId = data["exerciseId"] as? String
    val setId = data["setId"] as? String
    if (exerciseId != null && setId != null) {
      val actionIntent = Intent(context, WorkoutActionReceiver::class.java).apply {
        action = "builtmode.COMPLETE_SET"
        // Each set has its own immutable identity; old taps cannot target the next set.
        setData(Uri.Builder().scheme("builtmode-action").authority("complete")
          .appendPath(data["uid"] as String).appendPath(data["workoutId"] as String)
          .appendPath(exerciseId).appendPath(setId).build())
        for (key in listOf("uid", "workoutId", "exerciseId", "setId")) putExtra(key, data[key] as String)
      }
      val action = PendingIntent.getBroadcast(context, 0, actionIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      val actionLabel = data["actionLabel"] as? String ?: "Complete Set"
      builder.addAction(Notification.Action.Builder(null, actionLabel, action).build())
    }
    // The documented extra also works when compiling against SDK 36 rather than 36.1.
    if (Build.VERSION.SDK_INT >= 36) {
      builder.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
    }
    manager.notify(WORKOUT_NOTIFICATION_ID, builder.build())
    return true
  }
}
