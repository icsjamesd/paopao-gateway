import { createServer } from 'node:http'

const escape = (value) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])

function url(name, fallback = '') {
  try {
    const parsed = new URL(process.env[name] || fallback)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed : null
  } catch {
    return null
  }
}

const connect = url('PAOPAO_CONNECT_URL', 'https://paopao.ph')
const source = url('PAOPAO_GATEWAY_SOURCE_URL', 'https://github.com/icsjamesd/paopao-gateway')
const apk = url('PAOPAO_GATEWAY_APK_URL')
const settings = new URL('/staff/settings?section=gateway', connect)
const css = ':root{color-scheme:light;font-family:Geist,system-ui,sans-serif;color:#382738;background:#fbf6ef}*{box-sizing:border-box}body{margin:0}main{margin:8vh auto;width:min(42rem,calc(100% - 2.5rem));padding:clamp(1.25rem,5vw,3rem);background:#fffdf9;border:1px solid #e8dce6;border-radius:1.5rem}h1{font-size:clamp(2rem,8vw,3.75rem);letter-spacing:-.05em;line-height:1;margin:.6rem 0 1rem}p,li{line-height:1.6}a{color:#613e60}a:focus-visible{outline:3px solid #8f5c8d;outline-offset:4px}.primary{display:inline-block;padding:.8rem 1rem;background:#573554;color:#fff;border-radius:.75rem;text-decoration:none;font-weight:650}ol{padding-left:1.4rem}footer{margin-top:2rem;border-top:1px solid #e8dce6;padding-top:1rem;font-size:.9rem}'

if (!connect || !source) throw new Error('Set valid HTTPS Connect and source URLs.')

const page = [
  '<!doctype html><html lang="en"><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>PaoPao Gateway</title><link rel="stylesheet" href="/gateway.css">',
  '<main><strong>PaoPao Connect</strong><h1>PaoPao Gateway</h1>',
  '<p>Use your business’s Android phone and SIM to send wallet verification codes and opted-in campaigns.</p>',
  '<p><a class="primary" href="' + escape(settings.href) + '">Open SMS Gateway settings</a></p>',
  '<ol><li>' + (apk ? '<a href="' + escape(apk.href) + '">Download the signed Android app</a>.' : 'Get the PaoPao Gateway Android app from your PaoPao administrator.') + '</li>',
  '<li>Open the app, allow SMS, and select your sending SIM.</li>',
  '<li>Enter the phone’s pairing code in Branch Studio → SMS Gateway, then send a test to your own number.</li></ol>',
  '<footer>Based on TextBee. <a href="' + escape(source.href) + '">Corresponding source and license (AGPL-3.0)</a></footer></main></html>',
].join('')

createServer((req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'")
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  const path = req.url?.split('?')[0]
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  let body = ''
  if (path === '/source') return res.writeHead(302, { Location: source.href }).end()
  if (path === '/health') {
    res.setHeader('Content-Type', 'application/json')
    body = '{"status":"ok"}'
  } else if (path === '/gateway.css') {
    res.setHeader('Content-Type', 'text/css; charset=utf-8')
    body = css
  } else if (path === '/' || path === '/link-device') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    body = page
  } else {
    return res.writeHead(404).end()
  }
  res.end(req.method === 'HEAD' ? undefined : body)
}).listen(3000, '0.0.0.0')
