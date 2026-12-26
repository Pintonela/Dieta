package expo.modules.descanso

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "descanso-contagem"
private const val ID = 7301

/** Contagem regressiva do descanso na barra de notificações. O próprio Android conta: funciona com o app parado. */
class DescansoModule : Module() {
  private val context: Context?
    get() = appContext.reactContext
  private val manager: NotificationManager?
    get() = context?.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

  override fun definition() = ModuleDefinition {
    Name("Descanso")

    Function("start") { until: Double, title: String, body: String -> show(until.toLong(), title, body) }

    Function("stop") { manager?.cancel(ID) }
  }

  private fun show(until: Long, title: String, body: String) {
    val context = this.context ?: return
    val manager = this.manager ?: return
    val left = until - System.currentTimeMillis()
    if (left <= 0) return
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Contagem do descanso", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val notification = Notification.Builder(context, CHANNEL)
      .setSmallIcon(if (icon != 0) icon else context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setWhen(until)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_STOPWATCH)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setTimeoutAfter(left)
    if (open != null) notification.setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    manager.notify(ID, notification.build())
  }
}
