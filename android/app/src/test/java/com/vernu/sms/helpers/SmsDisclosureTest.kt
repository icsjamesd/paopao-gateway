package com.vernu.sms.helpers

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsDisclosureTest {
    @Test
    fun theTextIsWordForWord() {
        assertEquals("How PaoPao Gateway uses SMS", SmsDisclosure.TITLE)
        assertEquals(
            "PaoPao Connect sends wallet codes and opted-in campaign messages from this phone's business SIM. " +
                "Your carrier may charge for SMS. The gateway uses SIM details to let you choose the SIM and reports send status to PaoPao Connect.",
            SmsDisclosure.BODY,
        )
        assertEquals("Agree and continue", SmsDisclosure.AGREE)
        assertEquals("Not now", SmsDisclosure.NOT_NOW)
    }

    @Test
    fun shownOnlyBeforeAnSmsPermissionUntilAccepted() {
        assertTrue(SmsDisclosure.needed(false, listOf("android.permission.SEND_SMS")))
        assertTrue(SmsDisclosure.needed(false, listOf("android.permission.READ_PHONE_STATE", "android.permission.RECEIVE_SMS")))
        assertFalse(SmsDisclosure.needed(true, listOf("android.permission.SEND_SMS")))
        assertFalse(SmsDisclosure.needed(false, listOf("android.permission.READ_PHONE_STATE")))
        assertFalse(SmsDisclosure.needed(false, emptyList()))
    }
}
