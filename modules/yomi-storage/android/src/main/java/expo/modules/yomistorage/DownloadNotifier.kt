package expo.modules.yomistorage

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat

/** The download notice in the phone's notification area. */
object DownloadNotifier {
  private const val CHANNEL = "yomi_downloads"
  const val ONGOING_ID = 4101
  private var nextResultId = 4200

  private fun manager(context: Context) = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val manager = manager(context)
    if (manager.getNotificationChannel(CHANNEL) != null) return
    // Low importance: no sound or pop-up for every progress update.
    val channel = NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW)
    channel.setShowBadge(false)
    manager.createNotificationChannel(channel)
  }

  /** `percent` below zero shows a bar with no known end. */
  fun build(context: Context, title: String, text: String, big: String, percent: Int, ongoing: Boolean): Notification {
    ensureChannel(context)
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(if (ongoing) android.R.drawable.stat_sys_download else android.R.drawable.stat_sys_download_done)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(if (big.isEmpty()) text else big))
      .setOnlyAlertOnce(true)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setCategory(if (ongoing) NotificationCompat.CATEGORY_PROGRESS else NotificationCompat.CATEGORY_STATUS)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
    if (ongoing) {
      builder.setProgress(100, percent.coerceIn(0, 100), percent < 0)
      builder.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    }
    // Tapping opens the app.
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launch != null) {
      builder.setContentIntent(
        PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      )
    }
    return builder.build()
  }

  fun showProgress(context: Context, title: String, text: String, big: String, percent: Int) {
    manager(context).notify(ONGOING_ID, build(context, title, text, big, percent, true))
  }

  fun showResult(context: Context, title: String, text: String) {
    manager(context).notify(nextResultId++, build(context, title, text, "", 100, false))
  }

  fun clearProgress(context: Context) {
    manager(context).cancel(ONGOING_ID)
  }
}
