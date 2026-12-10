import { Injectable, ServiceUnavailableException } from '@nestjs/common'
import { InjectConnection, InjectModel } from '@nestjs/mongoose'
import { createHmac } from 'node:crypto'
import { Connection, Model, Types } from 'mongoose'
import { Device } from './schemas/device.schema'
import { SMS } from './schemas/sms.schema'
import { publishPaopaoStatus } from '../paopao-status'

// A permit is single-use and short-lived. Failure or ambiguity never grants it.
@Injectable()
export class PaopaoConsentService {
  constructor(
    @InjectConnection() private readonly db: Connection,
    @InjectModel(Device.name) private readonly devices: Model<Device>,
    @InjectModel(SMS.name) private readonly messages: Model<SMS>,
  ) {}

  async authorize(deviceId: string, smsId: string, installId: unknown) {
    const denied = () => ({ allowed: false, serverTime: new Date().toISOString(), permitExpiresAt: null })
    if (!Types.ObjectId.isValid(deviceId) || !/^[a-f0-9]{24}$/.test(smsId) ||
        typeof installId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(installId)) return denied()
    const phone = await this.devices.findById(deviceId).select('+ownerInstallId').lean()
    if (!phone || !phone.enabled || phone.ownerInstallId !== installId ||
        (phone.appVersionInfo?.versionCode ?? phone.appVersionCode ?? 0) < 26) return denied()
    const sms = await this.messages.findOne({ _id: smsId, device: deviceId, requiresAuthorization: true,
      status: { $in: ['pending', 'dispatched'] }, expiresAt: { $gt: new Date() } }).lean()
    if (!sms || !sms.smsBatch || typeof sms.message !== 'string' ||
        typeof sms.recipient !== 'string' || !/^\+639\d{9}$/.test(sms.recipient)) return denied()
    const row = await this.db.collection('paopao_send_receipts').findOne({
      batch: String(sms.smsBatch), device: deviceId, purpose: 'CAMPAIGN',
    })
    if (!row || typeof row.tenant !== 'string' || typeof row.branch !== 'string' ||
        typeof row.idempotencyKey !== 'string' || typeof row._id !== 'string') return denied()
    // Commit the one-shot attempt before any network request. A lost response
    // is unknown and must never be handed to this or another install again.
    const claimed = await this.messages.findOneAndUpdate({ _id: smsId, device: deviceId,
      requiresAuthorization: true, authorizationAttemptAt: { $exists: false },
      status: { $in: ['pending', 'dispatched'] }, expiresAt: { $gt: new Date() } },
      { $set: { authorizationAttemptAt: new Date(), status: 'unknown', errorCode: 'AUTHORIZATION_UNKNOWN' } })
    if (!claimed) return denied()
    const close = async (status: 'failed' | 'unknown', errorCode: string) => {
      await this.messages.updateOne({ _id: smsId, device: deviceId, status: { $in: ['pending', 'dispatched', 'unknown'] } },
        { $set: { status, errorCode, ...(status === 'failed' && { failedAt: new Date() }) } })
      if (status === 'failed') await publishPaopaoStatus(this.db, sms.smsBatch, deviceId, status).catch(() => {})
    }
    const secret = process.env.PAOPAO_GATEWAY_CALLBACK_SECRET?.trim()
    const target = process.env.PAOPAO_CONNECT_AUTHORIZE_URL?.trim()
    if (!secret || secret.length < 32 || !target) {
      await close('unknown', 'AUTHORIZATION_UNKNOWN')
      throw new ServiceUnavailableException('Campaign authorization unavailable')
    }
    let url: URL
    try { url = new URL(target) } catch { await close('unknown', 'AUTHORIZATION_UNKNOWN'); throw new ServiceUnavailableException('Campaign authorization unavailable') }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      await close('unknown', 'AUTHORIZATION_UNKNOWN')
      throw new ServiceUnavailableException('Campaign authorization unavailable')
    }
    const body = JSON.stringify({ tenantId: row.tenant, branchId: row.branch,
      idempotencyKey: row.idempotencyKey, providerMessageId: row._id, smsId, to: sms.recipient })
    const timestamp = String(Date.now())
    const signature = createHmac('sha256', secret).update(timestamp + '.').update(body).digest('hex')
    let answer: any
    try {
      const res = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2500),
        headers: { 'content-type': 'application/json', 'x-gateway-timestamp': timestamp,
          'x-gateway-signature': signature }, body })
      if (!res.ok) throw new Error('callback failed')
      answer = await res.json()
    } catch { await close('unknown', 'AUTHORIZATION_UNKNOWN'); throw new ServiceUnavailableException('Campaign authorization unavailable') }
    const grant = answer?.data
    if (answer?.ok === true && grant?.allowed === false) {
      await close('failed', 'CONSENT_DENIED')
      return denied()
    }
    if (answer?.ok !== true || grant?.allowed !== true) {
      await close('unknown', 'AUTHORIZATION_UNKNOWN')
      throw new ServiceUnavailableException('Campaign authorization unavailable')
    }
    const serverTime = Date.parse(grant.serverTime)
    const expiry = Date.parse(grant.permitExpiresAt)
    if (!Number.isFinite(serverTime) || !Number.isFinite(expiry) || expiry <= Date.now() ||
        expiry > serverTime + 3000 || Math.abs(serverTime - Date.now()) > 10000 ||
        expiry > new Date(sms.expiresAt).getTime()) {
      await close('unknown', 'AUTHORIZATION_UNKNOWN')
      return denied()
    }
    // A disconnect or terminal status during authorization invalidates the response.
    const stillPhone = await this.devices.exists({ _id: deviceId, enabled: true, ownerInstallId: installId })
    const stillPending = await this.messages.exists({ _id: smsId, device: deviceId,
      requiresAuthorization: true, status: 'unknown', authorizationAttemptAt: { $exists: true }, expiresAt: { $gt: new Date() } })
    if (!stillPhone || !stillPending || Date.now() >= expiry) {
      await close('unknown', 'AUTHORIZATION_UNKNOWN')
      return denied()
    }
    return { allowed: true, serverTime: new Date(serverTime).toISOString(), permitExpiresAt: new Date(expiry).toISOString(),
      message: sms.message, recipient: sms.recipient }
  }
}
