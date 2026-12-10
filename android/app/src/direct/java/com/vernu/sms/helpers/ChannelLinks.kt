package com.vernu.sms.helpers

import com.vernu.sms.BuildConfig

object ChannelLinks {
    val home: String? = BuildConfig.GATEWAY_WEB_URL
    val register: String? = null
    val dashboard: String? = BuildConfig.GATEWAY_WEB_URL
    val account: String? = null
    val pricing: String? = null
    val quotaUpgrade: String? = null
    val docs: String? = null
    val smsPermissionGuide: String? = null
    val SUPPORT = BuildConfig.GATEWAY_WEB_URL

    // Fixed texts for limit errors. Null shows the server message.
    val sendLimitText: String? = null
    val deviceLimitText: String? = null

    // Intro of the restricted settings steps. Null keeps the shared text.
    val restrictedSettingsIntro: String? = null
}
