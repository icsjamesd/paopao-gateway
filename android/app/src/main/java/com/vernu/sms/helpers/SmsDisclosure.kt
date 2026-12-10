package com.vernu.sms.helpers

import android.Manifest
import android.content.Context
import com.vernu.sms.AppConstants

// The text shown before Android asks for an SMS permission
object SmsDisclosure {
    const val TITLE = "How PaoPao Gateway uses SMS"
    const val BODY = "PaoPao Connect sends wallet codes and opted-in campaign messages from this phone's business SIM. " +
        "Your carrier may charge for SMS. The gateway uses SIM details to let you choose the SIM and reports send status to PaoPao Connect."
    const val AGREE = "Agree and continue"
    const val NOT_NOW = "Not now"

    private val SMS_PERMISSIONS = setOf(Manifest.permission.SEND_SMS, Manifest.permission.RECEIVE_SMS)

    fun isAccepted(context: Context): Boolean = SharedPreferenceHelper.getSharedPreferenceBoolean(
        context, AppConstants.SHARED_PREFS_SMS_DISCLOSURE_ACCEPTED_KEY, false
    )

    fun accept(context: Context) {
        SharedPreferenceHelper.setSharedPreferenceBoolean(
            context, AppConstants.SHARED_PREFS_SMS_DISCLOSURE_ACCEPTED_KEY, true
        )
    }

    // True when a request for these permissions must show the disclosure first
    fun needed(accepted: Boolean, permissions: Collection<String>): Boolean =
        !accepted && permissions.any { it in SMS_PERMISSIONS }

    fun needed(context: Context, permissions: Collection<String>): Boolean =
        needed(isAccepted(context), permissions)
}
