package expo.modules.yomistorage

import android.content.Intent
import android.net.Uri
import android.os.Environment
import androidx.core.content.ContextCompat
import java.io.File
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Finds the app's own folder on a removable card. Writing there needs no permission.
 * The downloads folder is made here: expo-file-system cannot create paths on a card.
 */
class YomiStorageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("YomiStorage")

    Function("removableVolumes") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.getExternalFilesDirs(null)
        .filterNotNull()
        .filter {
          Environment.isExternalStorageRemovable(it) &&
            Environment.getExternalStorageState(it) == Environment.MEDIA_MOUNTED
        }
        .mapNotNull {
          val downloads = File(it, "r2-downloads")
          if (!downloads.isDirectory && !downloads.mkdirs()) return@mapNotNull null
          mapOf(
            "downloads" to Uri.fromFile(downloads).toString(),
            "free" to it.usableSpace.toDouble()
          )
        }
    }

    // Shows, or updates, the ongoing download notification and keeps the app alive for it.
    Function("showDownload") { title: String, text: String, big: String, percent: Int ->
      val context = appContext.reactContext
      if (context != null) {
        if (!DownloadService.running) {
          val intent = Intent(context, DownloadService::class.java)
            .putExtra("title", title).putExtra("text", text).putExtra("big", big).putExtra("percent", percent)
          try {
            ContextCompat.startForegroundService(context, intent)
          } catch (e: Exception) {
            // Android refused to start it from the background. The notice below still shows.
          }
        }
        DownloadNotifier.showProgress(context, title, text, big, percent)
      }
      null
    }

    Function("clearDownload") {
      val context = appContext.reactContext
      if (context != null) {
        context.stopService(Intent(context, DownloadService::class.java))
        DownloadNotifier.clearProgress(context)
      }
      null
    }

    // A notice that stays after the download ends.
    Function("showDownloadResult") { title: String, text: String ->
      val context = appContext.reactContext
      if (context != null) DownloadNotifier.showResult(context, title, text)
      null
    }
  }
}
