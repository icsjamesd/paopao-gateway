import { createHmac } from 'node:crypto'
import { PaopaoConsentService } from './paopao-consent.service'

describe('PaoPao campaign consent authorization', () => {
  const deviceId = '64b000000000000000000001'
  const smsId = '64b000000000000000000002'
  const installId = 'install_12345678'
  const secret = 'a'.repeat(48)
  const origin = 'https://paopao.ph/api/webhooks/gateway/authorize'
  const now = new Date('2026-12-10T12:00:00.000Z')
  let device: any, message: any, receipt: any, devices: any, messages: any, db: any

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now)
    process.env.PAOPAO_GATEWAY_CALLBACK_SECRET = secret
    process.env.PAOPAO_CONNECT_AUTHORIZE_URL = origin
    device = { enabled: true, ownerInstallId: installId, appVersionCode: 26 }
    message = { smsBatch: '64b000000000000000000003', message: 'A promotion',
      recipient: '+639123456789', expiresAt: new Date(now.getTime() + 60_000) }
    receipt = { _id: 'a'.repeat(64), tenant: 'tenant', branch: 'branch', idempotencyKey: 'delivery-key' }
    devices = { findById: jest.fn(() => ({ select: () => ({ lean: async () => device }) })), exists: jest.fn(async () => true) }
    messages = { findOne: jest.fn(() => ({ lean: async () => message })), exists: jest.fn(async () => true),
      findOneAndUpdate: jest.fn(async () => message), updateOne: jest.fn(async () => ({})) }
    db = { collection: jest.fn(() => ({ findOne: async () => receipt })) }
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ ok: true, data: {
      allowed: true, serverTime: now.toISOString(), permitExpiresAt: new Date(now.getTime() + 3000).toISOString(),
    } }) })) as any
  })
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); delete process.env.PAOPAO_GATEWAY_CALLBACK_SECRET; delete process.env.PAOPAO_CONNECT_AUTHORIZE_URL })

  it('sends a signed, device-scoped callback and returns content only with a short permit', async () => {
    const service = new PaopaoConsentService(db, devices, messages)
    const result = await service.authorize(deviceId, smsId, installId)
    expect(result).toMatchObject({ allowed: true, message: 'A promotion', recipient: '+639123456789' })
    const [url, options] = (global.fetch as jest.Mock).mock.calls[0] as any
    expect(String(url)).toBe(origin)
    expect(JSON.parse(options.body)).toEqual({ tenantId: 'tenant', branchId: 'branch', idempotencyKey: 'delivery-key',
      providerMessageId: 'a'.repeat(64), smsId, to: '+639123456789' })
    expect(options.headers['x-gateway-signature']).toBe(createHmac('sha256', secret)
      .update(options.headers['x-gateway-timestamp'] + '.').update(options.body).digest('hex'))
    expect(messages.findOne).toHaveBeenCalledWith(expect.objectContaining({ device: deviceId, requiresAuthorization: true }))
  })

  it('denies mismatched installs and old versions without calling Connect', async () => {
    const service = new PaopaoConsentService(db, devices, messages)
    expect((await service.authorize(deviceId, smsId, 'other_install')).allowed).toBe(false)
    device.appVersionCode = 25
    expect((await service.authorize(deviceId, smsId, installId)).allowed).toBe(false)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('fails closed without returning content when Connect denies, times out, or exceeds the permit limit', async () => {
    const service = new PaopaoConsentService(db, devices, messages)
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, data: { allowed: false } }) })
    expect(await service.authorize(deviceId, smsId, installId)).not.toHaveProperty('message')
    ;(global.fetch as jest.Mock).mockRejectedValueOnce(new Error('timeout'))
    await expect(service.authorize(deviceId, smsId, installId)).rejects.toThrow('unavailable')
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, data: {
      allowed: true, serverTime: now.toISOString(), permitExpiresAt: new Date(now.getTime() + 3001).toISOString(),
    } }) })
    expect(await service.authorize(deviceId, smsId, installId)).not.toHaveProperty('recipient')
  })

  it('denies when the device disconnects during consent authorization', async () => {
    devices.exists.mockResolvedValueOnce(false)
    const service = new PaopaoConsentService(db, devices, messages)
    expect((await service.authorize(deviceId, smsId, installId)).allowed).toBe(false)
  })

  it('rejects a second attempt and never calls Connect again', async () => {
    messages.findOneAndUpdate.mockResolvedValueOnce(null)
    const service = new PaopaoConsentService(db, devices, messages)
    expect((await service.authorize(deviceId, smsId, installId)).allowed).toBe(false)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('normalizes PostgreSQL timestamp offsets and microseconds for the Android parser', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, data: {
      allowed: true, serverTime: '2026-12-10T20:00:00.000123+08:00',
      permitExpiresAt: '2026-12-10T20:00:03.000123+08:00',
    } }) })
    const result = await new PaopaoConsentService(db, devices, messages).authorize(deviceId, smsId, installId)
    expect(result).toMatchObject({ allowed: true, serverTime: '2026-12-10T12:00:00.000Z',
      permitExpiresAt: '2026-12-10T12:00:03.000Z' })
  })
})
