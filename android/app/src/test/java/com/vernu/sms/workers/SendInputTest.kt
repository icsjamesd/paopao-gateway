package com.vernu.sms.workers

import com.google.gson.Gson
import com.vernu.sms.helpers.messageExpired
import com.vernu.sms.models.SMSPayload
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SendInputTest {
    @Test fun `campaign envelope persists no customer content`() {
        val data = SmsSendWorker.sendInput("", "", "campaign-id", "batch-id", null, null, 1L, "device", 9000L, true)!!
        assertEquals("", data.getString(SmsSendWorker.KEY_PHONE))
        assertEquals("", data.getString(SmsSendWorker.KEY_MESSAGE))
        assertEquals(true, data.getBoolean(SmsSendWorker.KEY_REQUIRES_AUTHORIZATION, false))
    }
    @Test fun `campaign flag survives push json without content`() {
        val payload = Gson().fromJson("""{"smsId":"m1","smsBatchId":"b1","requiresAuthorization":true}""", SMSPayload::class.java)
        assertTrue(payload.requiresAuthorization)
        assertNull(payload.message)
        assertNull(payload.recipients)
    }
    private fun input(message: String) =
        SmsSendWorker.sendInput("+15555550100", message, "m1", "b1", null, 1, 42L)

    @Test
    fun aNewJobIsOnThePacedPath() {
        val data = input("hello")!!
        assertTrue(data.hasKeyWithValueOfType(SmsSendWorker.KEY_LEGACY_QUEUE, Boolean::class.javaObjectType))
        assertFalse(data.getBoolean(SmsSendWorker.KEY_LEGACY_QUEUE, true))
    }

    @Test
    fun theInputCarriesTheMessage() {
        val data = input("hello")!!
        assertEquals("+15555550100", data.getString(SmsSendWorker.KEY_PHONE))
        assertEquals("hello", data.getString(SmsSendWorker.KEY_MESSAGE))
        assertEquals("m1", data.getString(SmsSendWorker.KEY_SMS_ID))
        assertEquals("b1", data.getString(SmsSendWorker.KEY_SMS_BATCH_ID))
        assertEquals(-1, data.getInt(SmsSendWorker.KEY_SIM_SUBSCRIPTION_ID, 0))
        assertEquals(1, data.getInt(SmsSendWorker.KEY_SIM_SLOT_INDEX, 0))
        assertEquals(42L, data.getLong(SmsSendWorker.KEY_PUSH_RECEIVED_AT, 0))
    }

    @Test
    fun aMessageOverTheWorkManagerLimitGivesNoInput() {
        assertNotNull(input("a".repeat(9_000)))
        assertNull(input("a".repeat(10_240)))
    }

    // Text outside ASCII takes more than one byte per character
    @Test
    fun theLimitCountsBytesNotCharacters() {
        assertNotNull(input("é".repeat(4_000)))
        assertNull(input("é".repeat(6_000)))
    }

    @Test
    fun theInputNamesTheDeviceTheMessageCameInFor() {
        val withId = SmsSendWorker.sendInput("+15555550100", "hi", "m1", null, null, null, 0L, "6a1b2c3d4e5f60718293a4b5")!!
        assertEquals("6a1b2c3d4e5f60718293a4b5", withId.getString(SmsSendWorker.KEY_DEVICE_ID))
        assertNull(input("hi")!!.getString(SmsSendWorker.KEY_DEVICE_ID))
    }

    @Test
    fun theServerDeadlineSurvivesTheWorkManagerQueue() {
        val payload = Gson().fromJson("""{"expiresAtMillis":1700000000000}""", SMSPayload::class.java)
        val job = SmsSendWorker.sendInput(
            "+639171234567", "Verification code", "m1", "b1", null, null, 0L,
            expiresAtMillis = payload.expiresAtMillis
        )!!
        val deadline = job.keyValueMap[SmsSendWorker.KEY_EXPIRES_AT] as? Long

        assertEquals(1700000000000L, deadline)
        assertFalse(messageExpired(deadline, 1699999999999L))
        assertTrue(messageExpired(deadline, 1700000000000L))
        assertTrue(messageExpired(deadline, 1700000000001L))
        assertFalse(messageExpired(null, 1700000000001L))
    }
}
