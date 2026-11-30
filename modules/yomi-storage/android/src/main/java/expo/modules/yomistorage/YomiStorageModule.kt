package expo.modules.yomistorage

import android.net.Uri
import android.os.Environment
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
  }
}
