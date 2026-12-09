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

internal const val WORKOUT_NOTIFICATION_ID = 48120
private const val CHANNEL_ID = "active-workout"

internal const val ACTION_COMPLETE_SET = "builtmode.COMPLETE_SET"
internal const val ACTION_ADJUST_TIMER = "builtmode.ADJUST_TIMER"
internal const val ACTION_SKIP_TIMER = "builtmode.SKIP_TIMER"

/**
 * Builds the active workout card. While a rest or manual timer runs, the card
 * shows the rest view, kept live by WorkoutTimerService. Call only on the main thread.
 */
internal object WorkoutNotifications {
  /** The card posted last, which WorkoutTimerService starts with. */
  var lastPosted: Notification? = null
    private set

  fun show(context: Context, data: Map<String, Any?>): Boolean {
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
      dismiss(context)
      return false
    }

    @Suppress("UNCHECKED_CAST")
    val timer = data["timer"] as? Map<String, Any?>
    val endsAtMs = (timer?.get("endsAtMs") as? Number)?.toLong()
    if (timer != null && endsAtMs != null && endsAtMs > System.currentTimeMillis()) {
      val countdown = Countdown(data, timer["timerId"] as String, endsAtMs)
      // If Android refuses the service, the card still counts down but cannot ring or switch back.
      WorkoutTimerService.start(context, countdown)
      return true
    }

    WorkoutTimerService.stop(context)
    val isTimerPaused = timer != null && endsAtMs == null
    post(context, if (isTimerPaused) pausedView(context, data, timer!!) else exerciseView(context, data))
    return true
  }

  fun dismiss(context: Context) {
    WorkoutTimerService.stop(context)
    lastPosted = null
    context.getSystemService(NotificationManager::class.java).cancel(WORKOUT_NOTIFICATION_ID)
  }

  fun post(context: Context, notification: Notification) {
    lastPosted = notification
    context.getSystemService(NotificationManager::class.java).notify(WORKOUT_NOTIFICATION_ID, notification)
  }

  /** The workout's exercise view, shown when no timer runs. */
  fun exerciseView(context: Context, data: Map<String, Any?>): Notification {
    val text = data["text"] as String
    val builder = baseBuilder(context)
      .setContentTitle(data["title"] as String)
      .setContentText(text)
      .setStyle(Notification.BigTextStyle().bigText(text))
      .setWhen((data["timerStartedAtMs"] as Number).toLong())
      .setUsesChronometer(data["isPaused"] != true)
      .setShowWhen(data["isPaused"] != true)

    val exerciseId = data["exerciseId"] as? String
    val setId = data["setId"] as? String
    if (exerciseId != null && setId != null) {
      val actionIntent = Intent(context, WorkoutActionReceiver::class.java).apply {
        action = ACTION_COMPLETE_SET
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
    return builder.build()
  }

  /** The rest view while a timer counts down. */
  fun restView(context: Context, countdown: Countdown): Notification {
    @Suppress("UNCHECKED_CAST")
    val timer = countdown.data["timer"] as Map<String, Any?>
    val remainingSeconds = ((countdown.endsAtMs - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0)
    val builder = restBuilder(context, countdown.data, timer, timer["text"] as String, remainingSeconds)
      .setWhen(countdown.endsAtMs)
      .setUsesChronometer(true)
      .setShowWhen(true)
    if (Build.VERSION.SDK_INT >= 24) builder.setChronometerCountDown(true)
    return builder.build()
  }

  /** A blank card for the rare case where the service must start after the card was removed. */
  fun placeholder(context: Context): Notification = baseBuilder(context).setContentTitle("BuiltMode").build()

  /** The rest view while a timer is paused. */
  private fun pausedView(context: Context, data: Map<String, Any?>, timer: Map<String, Any?>): Notification {
    val pausedSeconds = (timer["pausedSeconds"] as? Number)?.toLong() ?: 0L
    val text = "Paused · ${formatSeconds(pausedSeconds)} · ${timer["text"]}"
    return restBuilder(context, data, timer, text, pausedSeconds)
      .setUsesChronometer(false)
      .setShowWhen(false)
      .build()
  }

  private fun restBuilder(
    context: Context, data: Map<String, Any?>, timer: Map<String, Any?>, text: String, remainingSeconds: Long,
  ): Notification.Builder {
    val builder = baseBuilder(context)
      .setContentTitle(timer["title"] as String)
      .setContentText(text)
      .setStyle(Notification.BigTextStyle().bigText(text))

    // The bar fills as the rest passes. WorkoutTimerService redraws it every second.
    val totalSeconds = (timer["totalSeconds"] as? Number)?.toInt()
    if (totalSeconds != null && totalSeconds > 0) {
      val elapsed = (totalSeconds - remainingSeconds.toInt()).coerceIn(0, totalSeconds)
      builder.setProgress(totalSeconds, elapsed, false)
    }

    val uid = data["uid"] as String
    val workoutId = data["workoutId"] as String
    val timerId = timer["timerId"] as String
    builder.addAction(timerAction(context, "−15s", ACTION_ADJUST_TIMER, uid, workoutId, timerId, "-15", 1))
    builder.addAction(timerAction(context, "+15s", ACTION_ADJUST_TIMER, uid, workoutId, timerId, "15", 2))
    builder.addAction(timerAction(context, "Skip", ACTION_SKIP_TIMER, uid, workoutId, timerId, null, 3))
    return builder
  }

  private fun baseBuilder(context: Context): Notification.Builder {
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
      .setContentIntent(open)
      .setCategory(Notification.CATEGORY_PROGRESS)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
    // Avoid leaving an abandoned workout on the lock screen indefinitely.
    if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(12 * 60 * 60 * 1000L)
    // The documented extra also works when compiling against SDK 36 rather than 36.1.
    if (Build.VERSION.SDK_INT >= 36) {
      builder.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
    }
    // Show the card right away when the timer service starts, not after Android's usual delay.
    if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    return builder
  }

  private fun timerAction(
    context: Context, label: String, intentAction: String, uid: String, workoutId: String,
    timerId: String, seconds: String?, requestCode: Int,
  ): Notification.Action {
    val intent = Intent(context, WorkoutActionReceiver::class.java).apply {
      action = intentAction
      // Taps carry the timer's identity, so a tap on a replaced timer is ignored.
      setData(Uri.Builder().scheme("builtmode-action").authority("timer")
        .appendPath(uid).appendPath(workoutId).appendPath(timerId).appendPath(seconds ?: "skip").build())
      putExtra("uid", uid)
      putExtra("workoutId", workoutId)
      putExtra("timerId", timerId)
      if (seconds != null) putExtra("seconds", seconds)
    }
    val pending = PendingIntent.getBroadcast(context, requestCode, intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return Notification.Action.Builder(null, label, pending).build()
  }

  private fun formatSeconds(totalSeconds: Long): String = "%d:%02d".format(totalSeconds / 60, totalSeconds % 60)
}
