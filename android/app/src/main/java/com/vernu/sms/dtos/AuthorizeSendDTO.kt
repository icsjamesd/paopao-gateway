package com.vernu.sms.dtos

data class AuthorizeSendRequest(val installId: String)

class AuthorizeSendResponse {
    var success: Boolean = false
    var data: PermitData? = null
}

class PermitData {
    var allowed: Boolean = false
    var permitExpiresAt: String? = null
    var serverTime: String? = null
    var message: String? = null
    var recipient: String? = null
}
