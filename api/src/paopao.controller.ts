import {
  Body, ConflictException, Controller, Get, HttpCode,
  HttpException, Param, Post, Req, ServiceUnavailableException, UnauthorizedException,
  BadRequestException, NotFoundException,
} from '@nestjs/common'
import { ApiExcludeController } from '@nestjs/swagger'
import { InjectModel, InjectConnection } from '@nestjs/mongoose'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { Request } from 'express'
import { Connection, Model, Types } from 'mongoose'
import { DeviceLinksService } from './device-links/device-links.service'
import { DeviceLink, DeviceLinkDocument } from './device-links/schemas/device-link.schema'
import { Device, DeviceDocument } from './gateway/schemas/device.schema'
import { GatewayService } from './gateway/gateway.service'
import { reportsSmsPermissionOff } from './gateway/sms-permission-status'
import { User, UserDocument } from './users/schemas/user.schema'

type Receipt = {
  _id: string
  tenant: string
  branch: string
  device: string
  fingerprint: string
  purpose: string
  idempotencyKey?: string
  created: Date
  batch?: string
}
type Lock = { _id: string; until: Date }

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function tenantScope(req: Request) {
  const token = process.env.PAOPAO_GATEWAY_SERVICE_TOKEN?.trim()
  const offered = req.get('authorization') ?? ''
  if (!token || token.length < 32 ||
      !timingSafeEqual(Buffer.from(digest('Bearer ' + token)), Buffer.from(digest(offered)))) {
    throw new UnauthorizedException()
  }
  const tenant = req.get('x-paopao-tenant') ?? ''
  const branch = req.get('x-paopao-branch') ?? ''
  if (![tenant, branch].every((id) => /^[A-Za-z0-9_-]{1,90}$/.test(id)))
    throw new BadRequestException('Invalid store scope')
  return { tenant, branch, token }
}

function duplicate(error: unknown) {
  return (error as { code?: number })?.code === 11000
}

@ApiExcludeController()
@Controller('paopao')
export class PaopaoController {
  constructor(
    @InjectConnection() private readonly db: Connection,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Device.name) private readonly devices: Model<DeviceDocument>,
    @InjectModel(DeviceLink.name) private readonly links: Model<DeviceLinkDocument>,
    private readonly gateway: GatewayService,
    private readonly pairing: DeviceLinksService,
  ) {}

  private accountIdentity(tenant: string) {
    const hash = digest('paopao-gateway-tenant:' + tenant)
    return { _id: new Types.ObjectId(hash.slice(0, 24)), email: hash + '@gateway.invalid' }
  }

  private async provision(tenant: string) {
    const identity = this.accountIdentity(tenant)
    return this.users.findOneAndUpdate(identity, {
      $setOnInsert: { name: 'PaoPao business', emailVerifiedAt: new Date(), marketingOptIn: false },
    }, { upsert: true, returnDocument: 'after' })
  }

  private async activeDevice(tenant: string) {
    const devices = await this.devices.find({ user: this.accountIdentity(tenant)._id, enabled: true })
      .limit(2).lean()
    if (devices.length > 1) throw new ConflictException('Multiple active phones')
    return devices[0] ?? null
  }

  private problem(phone: Device) {
    const version = phone.appVersionInfo?.versionCode ?? phone.appVersionCode ?? 0
    if (version < 25) return 'APP_UPDATE'
    const seenAt = phone.lastHeartbeat?.getTime() ?? 0
    if (!phone.fcmToken || phone.fcmTokenInvalidatedAt || seenAt < Date.now() - 65 * 60_000)
      return 'OFFLINE'
    if (reportsSmsPermissionOff(phone, new Date())) return 'SMS_PERMISSION'
    if (phone.simInfo?.lastUpdated && phone.simInfo.sims?.length === 0) return 'NO_SIM'
    return undefined
  }

  private async lock(tenant: string) {
    const locks = this.db.collection<Lock>('paopao_pairing_locks')
    try {
      await locks.updateOne(
        { _id: tenant, until: { $lte: new Date() } },
        { $set: { until: new Date(Date.now() + 8 * 60_000) } },
        { upsert: true },
      )
    } catch (error) {
      if (duplicate(error)) throw new ConflictException('Pairing is already in progress')
      throw error
    }
    return locks
  }

  @Get('status')
  async status(@Req() req: Request) {
    const { tenant } = tenantScope(req)
    const phone = await this.activeDevice(tenant)
    const problem = phone ? this.problem(phone) : undefined
return {
      connected: !!phone,
      available: !!phone && !problem, problem,
      label: phone ? phone.name || phone.model || 'Android phone' : null,
    }
  }

  @Post('pair')
  @HttpCode(200)
  async pair(@Req() req: Request, @Body() body: { code?: unknown }) {
    const { tenant } = tenantScope(req)
    const code = body?.code
    if (typeof code !== 'string' || !/^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(code))
      throw new BadRequestException('Invalid pairing code')
    const locks = await this.lock(tenant)
    try {
      if (await this.activeDevice(tenant)) throw new ConflictException('Disconnect the current phone first')
      const user = await this.provision(tenant)
      await this.pairing.approve(user, code, {
        action: 'new',
        name: 'PaoPao Gateway',
        typedCode: code,
        makeDefault: true,
      }, req)
    } catch (error) {
      await locks.deleteOne({ _id: tenant })
      if (error instanceof HttpException) {
        throw new HttpException('Could not approve the device code', error.getStatus())
      }
      throw error
    }
    return { ok: true }
  }

  @Post('disconnect')
  @HttpCode(200)
  async disconnect(@Req() req: Request) {
    const { tenant } = tenantScope(req)
    const account = this.accountIdentity(tenant)
    await this.links.updateMany({ user: account._id, status: 'approved' }, {
      $set: { status: 'denied' },
    })
    for (const device of await this.devices.find({ user: account._id }).select('_id').lean())
      await this.gateway.deleteDevice(String(device._id))
    await this.db.collection<Lock>('paopao_pairing_locks').deleteOne({ _id: tenant })
    return { ok: true }
  }

  @Post('messages')
  @HttpCode(202)
  async send(@Req() req: Request, @Body() body: Record<string, unknown>) {
    const { tenant, branch, token } = tenantScope(req)
    const { to, body: message, idempotencyKey: key, purpose, expiresAt } = body ?? {}
    const deadline = typeof expiresAt === 'string' ? Date.parse(expiresAt) : NaN
    const now = new Date()
    if (
      typeof to !== 'string' || !/^\+639\d{9}$/.test(to) ||
      typeof message !== 'string' || !message.trim() || message.length > 1600 ||
      typeof key !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(key) ||
      !['OTP', 'CAMPAIGN', 'TEST'].includes(String(purpose)) ||
      ((purpose === 'OTP' || purpose === 'CAMPAIGN' || expiresAt !== undefined) &&
        (!Number.isFinite(deadline) || deadline > now.getTime() + (purpose === 'OTP' ? 300_000 : 86_400_000)))
    ) throw new BadRequestException('Invalid SMS request')

    const id = digest(JSON.stringify([tenant, key]))
    const fingerprint = createHmac('sha256', token)
      .update(JSON.stringify([branch, to, message, purpose, expiresAt])).digest('hex')
    const ledger = this.db.collection<Receipt>('paopao_send_receipts')
    const accepted = (row: Receipt) => {
      if (row.branch !== branch || row.fingerprint !== fingerprint)
        throw new ConflictException('Message key already used')
      return { providerMessageId: row._id, acceptedAt: row.created }
    }
    const old = await ledger.findOne({ _id: id, tenant })
    if (old) return accepted(old)
    const phone = await this.activeDevice(tenant)
    if (!phone || this.problem(phone)) throw new ServiceUnavailableException('Phone unavailable')
    if (purpose === 'CAMPAIGN' && (phone.appVersionInfo?.versionCode ?? phone.appVersionCode ?? 0) < 26)
      throw new ServiceUnavailableException('Update PaoPao Gateway before sending campaigns')
    if (Number.isFinite(deadline) && deadline <= Date.now())
      throw new BadRequestException('Verification expired')
    const row: Receipt = { _id: id, branch, tenant, device: String(phone._id), fingerprint, purpose: String(purpose), created: now,
      ...(purpose === 'CAMPAIGN' && { idempotencyKey: key }) }
    try {
      await ledger.insertOne(row)
    } catch (error) {
      if (!duplicate(error)) throw error
      const previous = await ledger.findOne({ _id: id, tenant })
      if (!previous) throw new ConflictException()
      return accepted(previous)
    }
    const result = await this.gateway.sendSMS(
      row.device, { message, recipients: [to], smsBody: message, receivers: [to] }, { source: 'api' },
      Number.isFinite(deadline) ? new Date(deadline) : undefined, purpose === 'OTP',
      purpose === 'CAMPAIGN',
      async (batch) => {
        const update = await ledger.updateOne({ _id: id, tenant, branch }, { $set: { batch } })
        if (update.matchedCount !== 1) throw new ServiceUnavailableException('Message receipt unavailable')
      },
    )
    const batch = String(result.smsBatchId ?? '')
    if (!Types.ObjectId.isValid(batch)) throw new ServiceUnavailableException('Send outcome unconfirmed')
    await ledger.updateOne({ _id: id }, { $set: { batch } })
    return accepted({ ...row, batch })
  }

  @Get('messages/:id')
  async message(@Req() req: Request, @Param('id') id: string) {
    const { tenant, branch } = tenantScope(req)
    if (!/^[a-f0-9]{64}$/.test(id)) throw new NotFoundException()
    const row = await this.db.collection<Receipt>('paopao_send_receipts').findOne({ _id: id, tenant, branch })
    if (!row) return { status: 'UNKNOWN' }
    if (!row.batch) return { status: Date.now() - row.created.getTime() < 60_000 ? 'ACCEPTED' : 'UNKNOWN' }
    try {
      const result = await this.gateway.getSmsBatchById(row.device, row.batch)
      const state = result.messages?.[0]?.status
      if (state === 'sent' || state === 'delivered' || state === 'failed')
        return { status: state.toUpperCase() }
      if (state === 'pending' || state === 'dispatched') return { status: 'ACCEPTED' }
      return { status: 'UNKNOWN' }
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return { status: 'UNKNOWN' }
      throw error
    }
  }
}
