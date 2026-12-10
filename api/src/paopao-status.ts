import { createHmac } from 'node:crypto'
import type { Connection } from 'mongoose'

export async function publishPaopaoStatus(
  db: Connection,
  batch: unknown,
  device: string,
  status: string,
) {
  const secret = process.env.PAOPAO_GATEWAY_CALLBACK_SECRET?.trim()
  const target = process.env.PAOPAO_CONNECT_STATUS_URL?.trim()
  if (!secret || secret.length < 32 || !target || !batch ||
      !['sent', 'delivered', 'failed'].includes(status)) return
  const url = new URL(target)
  if (url.protocol !== 'https:' || url.username || url.password) return
  const row = await db.collection('paopao_send_receipts').findOne({
    batch: String(batch), device,
  })
  if (!row || row.purpose !== 'CAMPAIGN') return
  const body = JSON.stringify({
    branchId: row.branch,
    providerMessageId: row._id,
    status: status.toUpperCase(),
  })
  const timestamp = String(Date.now())
  const signature = createHmac('sha256', secret).update(timestamp + '.').update(body).digest('hex')
  const result = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-gateway-timestamp': timestamp,
      'x-gateway-signature': signature,
    },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  })
  if (!result.ok) throw new Error('Gateway callback did not accept the status')
}
