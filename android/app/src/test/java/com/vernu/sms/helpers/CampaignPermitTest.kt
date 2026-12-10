package com.vernu.sms.helpers

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import com.vernu.sms.dtos.AuthorizeSendResponse
import com.vernu.sms.dtos.PermitData
import com.google.gson.Gson

class CampaignPermitTest {
    @Test fun `subtracts entire request duration and safety margin`() {
        assertEquals(3_900L, CampaignPermit.deadline(1_000L, 1_500L, 10_000L, 13_000L))
    }

    @Test fun `rejects expired malformed and overlong permits`() {
        assertNull(CampaignPermit.deadline(1_000L, 4_000L, 10_000L, 13_000L))
        assertNull(CampaignPermit.deadline(1_000L, 999L, 10_000L, 13_000L))
        assertNull(CampaignPermit.deadline(1_000L, 1_100L, 10_000L, 10_000L))
        assertNull(CampaignPermit.deadline(1_000L, 1_100L, 10_000L, 13_001L))
    }

    @Test fun `requires explicit authorization complete content and valid server times`() {
        val data = PermitData().apply {
            allowed = true
            recipient = "+639123456789"
            message = "offer"
            serverTime = "2026-12-10T12:00:00.000Z"
            permitExpiresAt = "2026-12-10T12:00:03.000Z"
        }
        val response = AuthorizeSendResponse().apply { success = true; this.data = data }
        assertEquals(3_900L, CampaignPermit.validate(response, 1_000L, 1_500L)?.deadlineElapsedMs)
        data.allowed = false
        assertNull(CampaignPermit.validate(response, 1_000L, 1_500L))
        data.allowed = true
        data.message = null
        assertNull(CampaignPermit.validate(response, 1_000L, 1_500L))
        data.message = "offer"
        data.serverTime = "invalid"
        assertNull(CampaignPermit.validate(response, 1_000L, 1_500L))
    }

    @Test fun `reads the gateway authorization response`() {
        val response = Gson().fromJson(
            """{"success":true,"data":{"allowed":true,"recipient":"+639123456789","message":"offer","serverTime":"2026-12-10T12:00:00.000Z","permitExpiresAt":"2026-12-10T12:00:03.000Z"}}""",
            AuthorizeSendResponse::class.java,
        )
        assertEquals("+639123456789", CampaignPermit.validate(response, 1_000L, 1_500L)?.recipient)
    }
}
