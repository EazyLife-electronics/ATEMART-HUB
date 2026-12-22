package ng.atemart.hub

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import android.os.Build
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.time.ZoneId
import java.time.chrono.HijrahDate
import java.time.temporal.ChronoField
import java.util.concurrent.TimeUnit

/**
 * Keeps the launcher icon aligned with the public theme schedule, even when
 * the WebView is not running. The last valid public settings document is
 * cached so a temporary outage does not reset the current icon.
 */
class SeasonalIconWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        return try {
            val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val cached = prefs.getString(KEY_SETTINGS, null)
            val settings = try {
                val fresh = downloadSettings()
                prefs.edit().putString(KEY_SETTINGS, fresh.toString()).apply()
                fresh
            } catch (_: Exception) {
                if (cached.isNullOrBlank()) return Result.retry()
                JSONObject(cached)
            }
            val eventId = ThemeCalendar.resolve(settings)
            LauncherIcon.apply(applicationContext, ThemeCalendar.aliasFor(eventId))
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun downloadSettings(): JSONObject {
        val url = URL(
            "https://firestore.googleapis.com/v1/projects/atemart-hub/databases/(default)/documents/siteSettings/theme" +
                "?key=AIzaSyDAmcKTGnV6lRQUD73NosyGBJ7cEIdoby0"
        )
        val connection = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 10000
            readTimeout = 10000
            setRequestProperty("Accept", "application/json")
        }
        try {
            if (connection.responseCode !in 200..299) {
                throw IllegalStateException("Theme settings request failed: ${connection.responseCode}")
            }
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val fields = JSONObject(body).optJSONObject("fields")
                ?: throw IllegalStateException("Theme settings document has no fields")
            return FirestoreFields.decode(fields)
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val PREFS = "atemart_seasonal_launcher"
        const val KEY_SETTINGS = "last_valid_theme_settings"
    }
}

object SeasonalIconSync {
    fun schedule(context: Context) {
        val manager = WorkManager.getInstance(context)
        val periodic = PeriodicWorkRequestBuilder<SeasonalIconWorker>(15, TimeUnit.MINUTES).build()
        manager.enqueueUniquePeriodicWork(
            "atemart_seasonal_icon_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            periodic
        )
        val immediate = OneTimeWorkRequestBuilder<SeasonalIconWorker>().build()
        manager.enqueueUniqueWork(
            "atemart_seasonal_icon_sync_now",
            ExistingWorkPolicy.REPLACE,
            immediate
        )
    }
}

private object FirestoreFields {
    fun decode(fields: JSONObject): JSONObject {
        val out = JSONObject()
        out.put("mode", string(fields, "mode", "auto"))
        out.put("manualId", string(fields, "manualId", ""))
        out.put("manualUntil", string(fields, "manualUntil", ""))
        out.put("hijriOffset", number(fields, "hijriOffset", 0))
        out.put("enabled", map(fields.optJSONObject("enabled")) { it.optBoolean("booleanValue", true) })
        out.put("ranges", map(fields.optJSONObject("ranges")) { value ->
            val f = value.optJSONObject("mapValue")?.optJSONObject("fields") ?: JSONObject()
            JSONObject().put("from", string(f, "from", "")).put("to", string(f, "to", ""))
        })
        return out
    }

    private fun string(fields: JSONObject, key: String, fallback: String): String =
        fields.optJSONObject(key)?.optString("stringValue", fallback) ?: fallback

    private fun number(fields: JSONObject, key: String, fallback: Int): Int {
        val value = fields.optJSONObject(key) ?: return fallback
        return value.optString("integerValue", value.optString("doubleValue", fallback.toString())).toDoubleOrNull()?.toInt() ?: fallback
    }

    private fun map(source: JSONObject?, value: (JSONObject) -> Any): JSONObject {
        val entries = source?.optJSONObject("mapValue")?.optJSONObject("fields") ?: return JSONObject()
        val out = JSONObject()
        val keys = entries.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            out.put(key, value(entries.optJSONObject(key) ?: JSONObject()))
        }
        return out
    }
}

private object LauncherIcon {
    private val aliases = listOf(
        "Icon_default", "Icon_blackfriday", "Icon_children", "Icon_christmas",
        "Icon_democracy", "Icon_easter", "Icon_eid_adha", "Icon_eid_fitr",
        "Icon_fathers_day", "Icon_flash_sale", "Icon_football_ng", "Icon_halloween",
        "Icon_independence", "Icon_islamic_new_year", "Icon_mawlid",
        "Icon_mothers_day", "Icon_newyear", "Icon_ramadan", "Icon_valentine",
        "Icon_womens_day", "Icon_workers"
    )

    fun apply(context: Context, alias: String) {
        val prefs = context.getSharedPreferences(SeasonalIconWorker.PREFS, Context.MODE_PRIVATE)
        if (prefs.getString("active_alias", null) == alias) return
        try {
            aliases.forEach { name ->
                val state = if (name == alias) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                context.packageManager.setComponentEnabledSetting(
                    ComponentName(context, MainActivity::class.java.name.substringBeforeLast(".") + "." + name),
                    state,
                    PackageManager.DONT_KILL_APP
                )
            }
            prefs.edit().putString("active_alias", alias).apply()
        } catch (e: Exception) {
            // Retain the last known working launcher component, but make failures diagnosable.
            Log.w("AtemartIcon", "Background worker could not switch launcher icon to $alias", e)
        }
    }
}

private object ThemeCalendar {
    private data class Event(val id: String, val priority: Int, val defaultOn: Boolean = true)
    private val events = listOf(
        Event("christmas", 60), Event("newyear", 70), Event("easter", 70),
        Event("ramadan", 60), Event("eid-fitr", 85), Event("eid-adha", 85),
        Event("islamic-new-year", 55), Event("mawlid", 55), Event("independence", 75),
        Event("democracy", 70), Event("workers", 55), Event("children", 50),
        Event("valentine", 50), Event("womens-day", 45), Event("mothers-day", 50),
        Event("fathers-day", 45), Event("blackfriday", 65), Event("halloween", 40, false),
        // Admin-scheduled events have no fixed calendar date; they activate from custom ranges.
        Event("football-ng", 80), Event("football-world", 80), Event("matchday", 82), Event("flash-sale", 78),
        Event("custom-a", 78), Event("custom-b", 78)
    )

    fun aliasFor(id: String?): String = when (id) {
        "christmas" -> "Icon_christmas"
        "newyear" -> "Icon_newyear"
        "easter" -> "Icon_easter"
        "ramadan" -> "Icon_ramadan"
        "eid-fitr" -> "Icon_eid_fitr"
        "eid-adha" -> "Icon_eid_adha"
        "islamic-new-year" -> "Icon_islamic_new_year"
        "mawlid" -> "Icon_mawlid"
        "independence" -> "Icon_independence"
        "democracy" -> "Icon_democracy"
        "workers" -> "Icon_workers"
        "children" -> "Icon_children"
        "valentine" -> "Icon_valentine"
        "womens-day" -> "Icon_womens_day"
        "mothers-day" -> "Icon_mothers_day"
        "fathers-day" -> "Icon_fathers_day"
        "blackfriday" -> "Icon_blackfriday"
        "halloween" -> "Icon_halloween"
        "football-ng", "football-world", "matchday" -> "Icon_football_ng"
        "flash-sale" -> "Icon_flash_sale"
        else -> "Icon_default"
    }

    fun resolve(raw: JSONObject): String? {
        val mode = raw.optString("mode", "auto")
        if (mode == "off") return null
        val today = LocalDate.now(ZoneId.of("Africa/Lagos"))
        val manualId = raw.optString("manualId", "")
        if (mode == "manual" && manualId.isNotBlank()) {
            val until = runCatching { LocalDate.parse(raw.optString("manualUntil")) }.getOrNull()
            if (until == null || !today.isAfter(until)) return manualId
        }
        val enabled = raw.optJSONObject("enabled") ?: JSONObject()
        val ranges = raw.optJSONObject("ranges") ?: JSONObject()
        return events.filter { event ->
            if (enabled.has(event.id) && !enabled.optBoolean(event.id, event.defaultOn)) return@filter false
            val custom = ranges.optJSONObject(event.id)
            if (custom != null) {
                val from = runCatching { LocalDate.parse(custom.optString("from")) }.getOrNull()
                val to = runCatching { LocalDate.parse(custom.optString("to")) }.getOrNull()
                from != null && to != null && !today.isBefore(from) && !today.isAfter(to)
            } else matchesBuiltIn(event.id, today, raw.optInt("hijriOffset", 0))
        }.maxByOrNull { it.priority }?.id
    }

    private fun matchesBuiltIn(id: String, date: LocalDate, hijriOffset: Int): Boolean {
        val md = date.monthValue * 100 + date.dayOfMonth
        fun range(from: Int, to: Int): Boolean = if (from <= to) md in from..to else md >= from || md <= to
        when (id) {
            "christmas" -> return range(1201, 1226)
            "newyear" -> return range(1227, 1231) || range(101, 103)
            "independence" -> return range(928, 1002)
            "democracy" -> return range(611, 612)
            "workers" -> return range(430, 501)
            "children" -> return md == 527
            "valentine" -> return range(210, 214)
            "womens-day" -> return range(307, 308)
            "halloween" -> return range(1030, 1031)
            "easter" -> return date in easter(date.year).minusDays(2)..easter(date.year).plusDays(1)
            "mothers-day" -> return date in nthWeekday(date.year, 5, 7, 2).minusDays(3)..nthWeekday(date.year, 5, 7, 2)
            "fathers-day" -> return date in nthWeekday(date.year, 6, 7, 3).minusDays(3)..nthWeekday(date.year, 6, 7, 3)
            "blackfriday" -> return date in nthWeekday(date.year, 11, 5, 4).minusDays(7)..nthWeekday(date.year, 11, 5, 4).plusDays(3)
            "ramadan", "eid-fitr", "eid-adha", "islamic-new-year", "mawlid" -> return hijriMatch(date, id, hijriOffset)
        }
        return false
    }

    private fun hijriMatch(date: LocalDate, id: String, offset: Int): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        return try {
            val h = HijrahDate.from(date.plusDays(offset.toLong()))
            val month = h.get(ChronoField.MONTH_OF_YEAR)
            val day = h.get(ChronoField.DAY_OF_MONTH)
            when (id) {
                "ramadan" -> month == 9 && day in 1..30
                "eid-fitr" -> month == 10 && day in 1..3
                "eid-adha" -> month == 12 && day in 8..13
                "islamic-new-year" -> month == 1 && day in 1..2
                "mawlid" -> month == 3 && day in 11..12
                else -> false
            }
        } catch (_: Exception) { false }
    }

    private fun nthWeekday(year: Int, month: Int, weekday: Int, n: Int): LocalDate {
        val first = LocalDate.of(year, month, 1)
        val shift = (weekday - first.dayOfWeek.value + 7) % 7
        return first.plusDays((shift + (n - 1) * 7).toLong())
    }

    private fun easter(year: Int): LocalDate {
        val a = year % 19; val b = year / 100; val c = year % 100
        val d = b / 4; val e = b % 4; val f = (b + 8) / 25
        val g = (b - f + 1) / 3; val h = (19 * a + b - d - g + 15) % 30
        val i = c / 4; val k = c % 4; val l = (32 + 2 * e + 2 * i - h - k) % 7
        val m = (a + 11 * h + 22 * l) / 451
        val month = (h + l - 7 * m + 114) / 31
        val day = (h + l - 7 * m + 114) % 31 + 1
        return LocalDate.of(year, month, day)
    }
}
