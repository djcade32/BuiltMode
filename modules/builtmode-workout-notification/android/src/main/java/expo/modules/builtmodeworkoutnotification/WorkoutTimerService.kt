package expo.modules.builtmodeworkoutnotification

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

/** A running rest or manual timer, and the card data to draw it with. */
internal data class Countdown(val data: Map<String, Any?>, val timerId: String, val endsAtMs: Long)

/**
 * Runs only while a rest or manual timer counts down. Android pauses the app's JS
 * and delays ordinary alarms while the screen is off, so this foreground service
 * redraws the card every second and rings the bell itself when the timer ends.
 *
 * Everything here runs on the main thread, so a tick can never redraw a timer
 * that was just skipped or replaced.
 */
class WorkoutTimerService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val tick = Runnable { redraw() }
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BuiltMode:WorkoutTimer")
      .apply { setReferenceCounted(false) }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Android requires startForeground soon after startForegroundService, even if
    // the timer was skipped in the meantime, so start with whatever card is showing.
    val card = WorkoutNotifications.lastPosted
    val notification = card ?: WorkoutNotifications.placeholder(this)
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(WORKOUT_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(WORKOUT_NOTIFICATION_ID, notification)
    }
    // Only a service that is already in the foreground can be redrawn or stopped directly.
    instance = this
    if (countdown == null) leave(removeCard = card == null) else redraw()
    // If Android kills the app, the timer state is gone, so do not restart.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(tick)
    wakeLock?.release()
    if (instance === this) instance = null
    super.onDestroy()
  }

  /** Redraws the countdown, or finishes it once it reaches zero. */
  private fun redraw() {
    handler.removeCallbacks(tick)
    val current = countdown
    if (current == null) {
      leave(removeCard = false)
      return
    }
    val remainingMs = current.endsAtMs - System.currentTimeMillis()
    if (remainingMs <= 0) {
      countdown = null
      ringBell(this)
      leave(removeCard = false)
      WorkoutNotifications.post(this, WorkoutNotifications.exerciseView(this, current.data))
      return
    }
    WorkoutNotifications.post(this, WorkoutNotifications.restView(this, current))
    // Stay awake until the bell rings, with a little margin. Calling acquire again moves the timeout.
    wakeLock?.acquire(remainingMs + 10_000)
    handler.postDelayed(tick, minOf(1000L, remainingMs))
  }

  /** Stops the service. The card stays unless removeCard is true. */
  private fun leave(removeCard: Boolean) {
    handler.removeCallbacks(tick)
    stopForeground(if (removeCard) STOP_FOREGROUND_REMOVE else STOP_FOREGROUND_DETACH)
    stopSelf()
  }

  companion object {
    private var countdown: Countdown? = null
    private var instance: WorkoutTimerService? = null

    /** Shows a running countdown. Returns false if Android refused to start the service. */
    internal fun start(context: Context, next: Countdown): Boolean {
      countdown = next
      // Show the new time right away; the service keeps it updated from here.
      WorkoutNotifications.post(context, WorkoutNotifications.restView(context, next))
      val running = instance
      if (running != null) {
        running.redraw()
        return true
      }
      return try {
        val intent = Intent(context, WorkoutTimerService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
        true
      } catch (error: IllegalStateException) {
        // Android 12+ refuses to start it from the background unless the user just tapped the card.
        Log.w("BuiltModeWorkout", "Android prevented the rest timer service from starting", error)
        countdown = null
        false
      }
    }

    /**
     * Stops the countdown because the app removed the timer. If it already reached
     * zero, the app finished it before this service did, so the bell still rings.
     */
    fun stop(context: Context) {
      val current = countdown
      countdown = null
      if (current != null && System.currentTimeMillis() >= current.endsAtMs) ringBell(context)
      instance?.leave(removeCard = false)
    }

    /** Applies -15s or +15s right away, before the app's JS catches up. */
    fun adjust(timerId: String, seconds: Int) {
      val current = countdown?.takeIf { it.timerId == timerId } ?: return
      countdown = current.copy(endsAtMs = current.endsAtMs + seconds * 1000L)
      instance?.redraw()
    }

    /** Applies Skip right away, before the app's JS catches up. */
    fun skip(context: Context, timerId: String) {
      val current = countdown?.takeIf { it.timerId == timerId } ?: return
      countdown = null
      instance?.leave(removeCard = false)
      WorkoutNotifications.post(context, WorkoutNotifications.exerciseView(context, current.data))
    }

    /** Plays the bell on the alarm stream, which Silent Mode does not mute, and vibrates. */
    private fun ringBell(context: Context) {
      val soundId = context.resources.getIdentifier("double_bell", "raw", context.packageName)
      if (soundId != 0) {
        val player = MediaPlayer()
        try {
          player.setAudioAttributes(AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build())
          context.resources.openRawResourceFd(soundId).use { file ->
            player.setDataSource(file.fileDescriptor, file.startOffset, file.length)
          }
          // Keeps the phone awake until the sound finishes, even after the service stops.
          player.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK)
          player.setOnCompletionListener { it.release() }
          player.prepare()
          player.start()
        } catch (error: Exception) {
          player.release()
          Log.w("BuiltModeWorkout", "Unable to play the timer bell", error)
        }
      }
      val vibrator = context.getSystemService(Vibrator::class.java) ?: return
      if (Build.VERSION.SDK_INT >= 26) {
        vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 300, 150, 300), -1))
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(longArrayOf(0, 300, 150, 300), -1)
      }
    }
  }
}
