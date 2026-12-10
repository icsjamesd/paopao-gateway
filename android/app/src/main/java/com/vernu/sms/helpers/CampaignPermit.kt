package com.vernu.sms.helpers

import android.content.Context
import android.os.SystemClock
import com.vernu.sms.ApiManager
import com.vernu.sms.AppConstants
import com.vernu.sms.dtos.AuthorizeSendRequest
import com.vernu.sms.dtos.AuthorizeSendResponse
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** A permit is requested only after all pacing and SIM checks. A lost reply is never retried. */
object CampaignPermit {
    private const val MAX_LIFETIME_MS = 3_000L
    private const val SAFETY_MARGIN_MS = 100L
    data class Granted(val recipient: String, val message: String, val deadlineElapsedMs: Long)

    /** Use monotonic time and subtract the entire request duration, including any transit delay. */
    fun deadline(startMs: Long, receivedMs: Long, serverMs: Long, expiresMs: Long): Long? {
        if (startMs < 0 || receivedMs < startMs || expiresMs <= serverMs) return null
        val lifetime = expiresMs - serverMs
        if (lifetime !in 1..MAX_LIFETIME_MS) return null
        val remaining = lifetime - (receivedMs - startMs) - SAFETY_MARGIN_MS
        if (remaining <= 0 || receivedMs > Long.MAX_VALUE - remaining) return null
        return receivedMs + remaining
    }

    private fun utcMillis(value: String?): Long? {
        if (value == null || !value.matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z"))) return null
        return try {
            SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
                isLenient = false
            }.parse(value)?.time
        } catch (_: Exception) { null }
    }

    internal fun validate(body: AuthorizeSendResponse?, started: Long, received: Long): Granted? {
        val data = body?.data
        if (body?.success != true || data?.allowed != true) return null
        val recipient = data.recipient?.takeIf { it.isNotBlank() } ?: return null
        val message = data.message?.takeIf { it.isNotBlank() } ?: return null
        val serverMs = utcMillis(data.serverTime) ?: return null
        val expiresMs = utcMillis(data.permitExpiresAt) ?: return null
        val deadlineMs = deadline(started, received, serverMs, expiresMs) ?: return null
        return Granted(recipient, message, deadlineMs)
    }

    fun obtain(context: Context, smsId: String): Granted? {
        val deviceId = SharedPreferenceHelper.getSharedPreferenceString(context, AppConstants.SHARED_PREFS_DEVICE_ID_KEY, "").orEmpty()
        val apiKey = SharedPreferenceHelper.getSharedPreferenceString(context, AppConstants.SHARED_PREFS_API_KEY_KEY, "").orEmpty()
        val installId = InstallId.storedOrNull(context) ?: return null
        if (deviceId.isBlank() || apiKey.isBlank() || smsId.isBlank()) return null
        val started = SystemClock.elapsedRealtime()
        return try {
            val call = ApiManager.getDirectApiService().authorizeSend(deviceId, smsId, apiKey, AuthorizeSendRequest(installId))
            call.timeout().timeout(3, TimeUnit.SECONDS)
            val response = call.execute()
            val received = SystemClock.elapsedRealtime()
            ApiKeyStatus.record(context, response.code(), apiKey)
            if (!response.isSuccessful) return null
            validate(response.body(), started, received)
        } catch (_: Exception) {
            // Outcome may be unknown after a lost permit response. Never retry automatically.
            null
        }
    }
}
