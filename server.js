/**
 * Brew Journal — exemple d'intégration FeedTurn Node.js SDK
 *
 * Site e-commerce café classique. Le SDK est invisible pour l'utilisateur :
 *   - sdk.capture()       → déclenché par le widget de feedback (icône en bas à droite)
 *   - sdk.identifyUser()  → appelé silencieusement à la connexion
 *   - sdk.dispatchEvent() → appelé silencieusement lors d'une commande
 *
 * Pages :
 *   GET  /          Boutique
 *   GET  /account   Connexion
 *   GET  /orders    Commandes
 *
 * API interne :
 *   GET  /health
 *   POST /api/feedback    → sdk.capture()
 *   POST /api/identify    → sdk.identifyUser()
 *   POST /api/order       → sdk.dispatchEvent()
 *
 * Routes legacy (demo.js / curl) :
 *   POST /feedback  |  POST /users/:id/identify  |  POST /events
 */

import 'dotenv/config'
import { createServer } from 'node:http'
import { FeedTurnNode } from '@feedturn/sdk-node'

// ─── Config ───────────────────────────────────────────────────────────────────

const API_KEY      = process.env.FEEDTURN_API_KEY
const PROJECT_ID   = process.env.FEEDTURN_PROJECT_ID
const WORKSPACE_ID = process.env.FEEDTURN_WORKSPACE_ID
const BASE_URL     = process.env.FEEDTURN_BASE_URL ?? 'http://127.0.0.1:3000'
const PORT         = Number(process.env.PORT ?? 4200)

if (!API_KEY || !PROJECT_ID) {
  console.error('Error: FEEDTURN_API_KEY and FEEDTURN_PROJECT_ID are required.')
  console.error('Copy .env.example to .env and fill in your values.')
  process.exit(1)
}

const feedturn = new FeedTurnNode({ apiKey: API_KEY, projectId: PROJECT_ID, baseUrl: BASE_URL })

// ─── A/B Testing ──────────────────────────────────────────────────────────────

const VARIANTS = ['shop_cta_control', 'shop_cta_treatment']

/** Lit le cookie _bj_variant ou en assigne un nouveau (50/50), persiste via Set-Cookie. */
function getOrAssignVariant(req, res) {
  const cookies = Object.fromEntries(
    (req.headers.cookie ?? '').split(';').map(c => c.trim().split('=')).filter(p => p.length === 2)
  )
  if (cookies['_bj_variant'] && VARIANTS.includes(cookies['_bj_variant'])) {
    return cookies['_bj_variant']
  }
  const variant = VARIANTS[Math.floor(Math.random() * VARIANTS.length)]
  res.setHeader('Set-Cookie', `_bj_variant=${variant}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax`)
  return variant
}

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', chunk => { data += chunk })
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}) }
      catch { reject(new Error('Invalid JSON body')) }
    })
    req.on('error', reject)
  })
}

function sendHtml(res, html) {
  const buf = Buffer.from(html, 'utf-8')
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length })
  res.end(buf)
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

const jsonOk  = (res, data)    => sendJson(res, 200, { ok: true,  data })
const jsonErr = (res, st, msg) => sendJson(res, st,  { ok: false, error: msg })

// ─── CSS ──────────────────────────────────────────────────────────────────────

const CSS = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f9f3ec;color:#2d1a0e;min-height:100vh;display:flex;flex-direction:column}
a{color:inherit;text-decoration:none}
header{background:#3d1c02;color:#f9f3ec;padding:0 2rem}
nav{max-width:960px;margin:0 auto;height:56px;display:flex;align-items:center;justify-content:space-between}
.brand{font-size:1.05rem;font-weight:700}
.nav-links{display:flex;gap:1.5rem;font-size:.875rem}
.nav-links a{opacity:.65;transition:opacity .15s}
.nav-links a:hover,.nav-links a.active{opacity:1}
main{flex:1;max-width:960px;margin:0 auto;padding:2rem;width:100%}
footer{background:#2d1a0e;color:#c8a97e;text-align:center;padding:.9rem;font-size:.78rem}
.hero{margin-bottom:2rem}
.hero h1{font-size:1.85rem;font-weight:800;line-height:1.25;color:#3d1c02;margin-bottom:.5rem}
.hero p{color:#6f4e37;font-size:.95rem}
.hero-actions{display:flex;gap:.75rem;margin-top:1.25rem;flex-wrap:wrap}
.products{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:1rem;margin-bottom:2rem}
.product-card{background:#fff;border:1px solid #e8d5bb;border-radius:12px;padding:1.25rem}
.product-card .origin{font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#6f4e37;margin-bottom:.35rem}
.product-card h3{font-size:.95rem;font-weight:700;color:#3d1c02;margin-bottom:.4rem}
.product-card .desc{font-size:.8rem;color:#5a3e30;line-height:1.55;margin-bottom:.75rem}
.product-card .price{font-weight:700;color:#3d1c02;font-size:.875rem;margin-bottom:.75rem}
.card{background:#fff;border:1px solid #e8d5bb;border-radius:12px;padding:1.5rem;margin-bottom:1.5rem}
.card-sm{max-width:420px;margin:0 auto}
.card h2{font-size:.95rem;font-weight:700;color:#3d1c02;margin-bottom:.75rem}
.row{margin-bottom:.85rem}
label{display:block;font-size:.75rem;font-weight:600;color:#5a3e30;margin-bottom:.3rem}
input,select,textarea{width:100%;padding:.5rem .75rem;border:1.5px solid #e8d5bb;border-radius:8px;font-size:.875rem;font-family:inherit;color:#2d1a0e;background:#fdf8f3;transition:border-color .15s}
input:focus,select:focus,textarea:focus{outline:none;border-color:#6f4e37}
.btn{display:inline-flex;align-items:center;padding:.5rem 1.1rem;border-radius:8px;border:none;font-size:.875rem;font-weight:600;cursor:pointer;transition:opacity .15s;font-family:inherit}
.btn-primary{background:#6f4e37;color:#fff}.btn-primary:hover{opacity:.85}
.btn-outline{background:transparent;border:1.5px solid #6f4e37;color:#6f4e37}.btn-outline:hover{background:#6f4e37;color:#fff}
.btn-sm{padding:.35rem .8rem;font-size:.8rem}
.btn:disabled{opacity:.4;cursor:not-allowed}
.msg{padding:.65rem 1rem;border-radius:8px;font-size:.82rem;margin-top:.85rem;display:none}
.msg.show{display:block}
.msg-ok{background:#d4edda;color:#155724;border:1px solid #c3e6cb}
.msg-fail{background:#f8d7da;color:#721c24;border:1px solid #f5c6cb}
table{width:100%;border-collapse:collapse;font-size:.85rem}
th{text-align:left;padding:.5rem .75rem;font-weight:600;color:#5a3e30;border-bottom:2px solid #e8d5bb;font-size:.72rem;text-transform:uppercase;letter-spacing:.4px}
td{padding:.65rem .75rem;border-bottom:1px solid #f0e6d8}
tr:last-child td{border-bottom:none}
.badge{display:inline-block;font-size:.72rem;font-weight:600;padding:.15rem .55rem;border-radius:999px}
.badge-green{background:#d4edda;color:#155724}
.badge-blue{background:#cce5ff;color:#004085}
.divider{border:none;border-top:1px solid #e8d5bb;margin:1.5rem 0}

/* ── Feedback widget ─────────────────────────────────────────────────────── */
#fw{position:fixed;bottom:1.5rem;right:1.5rem;z-index:9999;display:flex;flex-direction:column;align-items:flex-end;gap:.75rem}
#fw-panel{background:#fff;border-radius:14px;box-shadow:0 8px 32px rgba(0,0,0,.16);width:320px;overflow:hidden;display:none;transform-origin:bottom right}
#fw-panel.open{display:block}
#fw-head{background:#3d1c02;color:#f9f3ec;padding:1rem 1.1rem;display:flex;justify-content:space-between;align-items:flex-start}
#fw-head-text h4{font-size:.9rem;font-weight:700;margin-bottom:.15rem}
#fw-head-text p{font-size:.75rem;opacity:.75}
#fw-x{background:none;border:none;color:#f9f3ec;cursor:pointer;font-size:1.25rem;line-height:1;padding:.1rem;opacity:.7}
#fw-x:hover{opacity:1}
#fw-body{padding:1rem 1.1rem 1.1rem}
#fw-body .row{margin-bottom:.75rem}
#fw-body label{font-size:.73rem}
#fw-body input,#fw-body select,#fw-body textarea{font-size:.82rem;padding:.45rem .7rem}
#fw-body textarea{min-height:72px;resize:vertical}
#fw-body .btn{width:100%;justify-content:center}
#fw-thanks{padding:1.5rem;text-align:center;display:none}
#fw-thanks .icon{font-size:2rem;margin-bottom:.5rem}
#fw-thanks p{font-size:.875rem;color:#5a3e30;line-height:1.5}
#fw-btn{width:52px;height:52px;border-radius:50%;background:#6f4e37;color:#fff;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 16px rgba(0,0,0,.2);transition:transform .2s,opacity .2s}
#fw-btn:hover{transform:scale(1.08)}
`

// ─── Feedback widget (injecté dans chaque page) ───────────────────────────────

const WIDGET = `
<div id="fw">
  <div id="fw-panel">
    <div id="fw-head">
      <div id="fw-head-text">
        <h4>Share feedback</h4>
        <p>Help us improve Brew Journal</p>
      </div>
      <button id="fw-x" onclick="toggleFW()" aria-label="Close">✕</button>
    </div>
    <div id="fw-body">
      <form id="fw-form">
        <div class="row">
          <label>Type</label>
          <select name="type">
            <option value="feature_request">💡 Feature request</option>
            <option value="bug">🐛 Bug report</option>
            <option value="feedback">💬 General feedback</option>
          </select>
        </div>
        <div class="row">
          <label>Title</label>
          <input name="title" placeholder="What's on your mind?" required>
        </div>
        <div class="row">
          <label>Description <span style="opacity:.5;font-weight:400">(optional)</span></label>
          <textarea name="description" placeholder="More details…"></textarea>
        </div>
        <button type="submit" class="btn btn-primary" id="fw-submit">Send feedback</button>
      </form>
    </div>
    <div id="fw-thanks">
      <div class="icon">✓</div>
      <p><strong>Thank you!</strong><br>Your feedback has been received.<br>We'll review it shortly.</p>
    </div>
  </div>
  <button id="fw-btn" onclick="toggleFW()" aria-label="Feedback">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
  </button>
</div>
<script>
function toggleFW() {
  const p = document.getElementById('fw-panel')
  p.classList.toggle('open')
}
document.getElementById('fw-form').addEventListener('submit', async e => {
  e.preventDefault()
  const btn = document.getElementById('fw-submit')
  btn.disabled = true; btn.textContent = 'Sending…'
  const data = Object.fromEntries(new FormData(e.target))
  if (window._VARIANT) data.abVariant = window._VARIANT
  try {
    await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  } catch (_) {}
  document.getElementById('fw-body').style.display = 'none'
  document.getElementById('fw-thanks').style.display = 'block'
  setTimeout(() => {
    document.getElementById('fw-panel').classList.remove('open')
    setTimeout(() => {
      document.getElementById('fw-body').style.display = 'block'
      document.getElementById('fw-thanks').style.display = 'none'
      btn.disabled = false; btn.textContent = 'Send feedback'
      e.target.reset()
    }, 400)
  }, 2500)
})
</script>
`

// ─── Layout ───────────────────────────────────────────────────────────────────

function layout(title, activeNav, body, variant = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — Brew Journal</title>
<style>${CSS}</style>
</head>
<body>
<header>
  <nav>
    <a class="brand" href="/">☕ Brew Journal</a>
    <div class="nav-links">
      <a href="/" ${activeNav === 'shop' ? 'class="active"' : ''}>Shop</a>
      <a href="/account" ${activeNav === 'account' ? 'class="active"' : ''}>Account</a>
      <a href="/orders" ${activeNav === 'orders' ? 'class="active"' : ''}>Orders</a>
    </div>
  </nav>
</header>
<main>${body}</main>
<footer><p>© 2026 Brew Journal. All rights reserved.</p></footer>
<script>window._VARIANT = '${variant}'</script>
${WIDGET}
</body>
</html>`
}

// ─── Pages ────────────────────────────────────────────────────────────────────

function shopPage(variant = 'shop_cta_control') {
  const isTreatment = variant === 'shop_cta_treatment'
  // Treatment : CTA "Try free" en vert, sous-titre différent, badge "Free trial"
  const heroCta    = isTreatment
    ? `<a href="/orders" class="btn btn-primary" style="background:#2d7a4f">Start free trial</a>
       <a href="/account" class="btn btn-outline" style="border-color:#2d7a4f;color:#2d7a4f">Learn more</a>`
    : `<a href="/orders" class="btn btn-primary">Browse subscriptions</a>
       <a href="/account" class="btn btn-outline">Sign in</a>`
  const heroSub    = isTreatment
    ? 'Try any blend free for 14 days — no credit card required.'
    : 'Specialty single-origin beans roasted to order — Ethiopia, Colombia &amp; Brazil.'
  const cardCta    = isTreatment ? 'Try free' : 'Subscribe'
  const cardStyle  = isTreatment ? 'style="background:#2d7a4f"' : ''
  const variantBadge = isTreatment
    ? '<span style="font-size:.7rem;background:#d4edda;color:#155724;padding:.15rem .5rem;border-radius:999px;font-weight:600;margin-left:.5rem">14-day trial</span>'
    : ''

  return layout('Shop', 'shop', `
<div class="hero">
  <h1>Premium coffees,<br>delivered monthly.</h1>
  <p>${heroSub}</p>
  <div class="hero-actions">${heroCta}</div>
</div>

<div class="products">
  <div class="product-card">
    <div class="origin">Ethiopia · Yirgacheffe</div>
    <h3>Sunrise Blend${variantBadge}</h3>
    <p class="desc">Bright and fruity — jasmine, blueberry and citrus zest. Light roast.</p>
    <p class="price">€18.90 / 250g</p>
    <a href="/checkout?product=Sunrise%20Blend" class="btn btn-primary btn-sm" ${cardStyle}>${cardCta}</a>
  </div>
  <div class="product-card">
    <div class="origin">Colombia · Huila</div>
    <h3>Altitude Dark${variantBadge}</h3>
    <p class="desc">Balanced and smooth — dark chocolate, walnut and caramel finish. Medium-dark roast.</p>
    <p class="price">€17.50 / 250g</p>
    <a href="/checkout?product=Altitude%20Dark" class="btn btn-primary btn-sm" ${cardStyle}>${cardCta}</a>
  </div>
  <div class="product-card">
    <div class="origin">Brazil · Cerrado</div>
    <h3>Cerrado Espresso${variantBadge}</h3>
    <p class="desc">Full-bodied and creamy — dark chocolate and toasted almonds. Dark roast.</p>
    <p class="price">€16.80 / 250g</p>
    <a href="/checkout?product=Cerrado%20Espresso" class="btn btn-primary btn-sm" ${cardStyle}>${cardCta}</a>
  </div>
</div>
`, variant)
}

function accountPage() {
  return layout('Account', 'account', `
<div style="max-width:380px;margin:2rem auto">
  <h1 style="font-size:1.5rem;font-weight:800;color:#3d1c02;margin-bottom:.5rem">Sign in</h1>
  <p style="color:#6f4e37;font-size:.9rem;margin-bottom:1.5rem">Welcome back to Brew Journal.</p>
  <div class="card">
    <form id="login-form">
      <div class="row"><label>Email</label><input name="email" type="email" placeholder="marie@example.com" required></div>
      <div class="row"><label>Password</label><input name="password" type="password" placeholder="••••••••" required></div>
      <button type="submit" class="btn btn-primary" id="login-btn" style="width:100%;justify-content:center;margin-top:.25rem">Sign in</button>
      <div class="msg" id="login-msg"></div>
    </form>
  </div>
  <p style="text-align:center;font-size:.8rem;color:#6f4e37">
    No account? <a href="/register" style="color:#6f4e37;font-weight:600;text-decoration:underline">Create one</a>
  </p>
</div>

<script>
document.getElementById('login-form').addEventListener('submit', async e => {
  e.preventDefault()
  const btn = document.getElementById('login-btn')
  const msg = document.getElementById('login-msg')
  btn.disabled = true; btn.textContent = 'Signing in…'
  const { email } = Object.fromEntries(new FormData(e.target))
  const userId = 'user_' + email.split('@')[0].replace(/[^a-z0-9]/gi, '_')
  // SDK call — invisible to the user
  await fetch('/api/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, traits: { email, plan: 'premium' } }),
  }).catch(() => {})
  msg.className = 'msg msg-ok show'
  msg.textContent = 'Welcome back! Redirecting…'
  setTimeout(() => { window.location.href = '/orders' }, 1200)
})
</script>
`)
}

function ordersPage() {
  return layout('Orders', 'orders', `
<div class="hero">
  <h1>My orders</h1>
  <p>Your recent Brew Journal deliveries.</p>
</div>

<div class="card">
  <h2>Order history</h2>
  <table>
    <thead>
      <tr><th>Order</th><th>Product</th><th>Date</th><th>Amount</th><th>Status</th></tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>BJ-2891</strong></td>
        <td>Sunrise Blend × 2</td>
        <td>12 Feb 2026</td>
        <td>€37.80</td>
        <td><span class="badge badge-green">Delivered</span></td>
      </tr>
      <tr>
        <td><strong>BJ-2756</strong></td>
        <td>Altitude Dark × 1</td>
        <td>15 Jan 2026</td>
        <td>€17.50</td>
        <td><span class="badge badge-green">Delivered</span></td>
      </tr>
      <tr>
        <td><strong>BJ-2634</strong></td>
        <td>Cerrado Espresso × 3</td>
        <td>20 Dec 2025</td>
        <td>€50.40</td>
        <td><span class="badge badge-green">Delivered</span></td>
      </tr>
    </tbody>
  </table>
</div>

<hr class="divider">

<div class="card" style="max-width:420px">
  <h2>New order</h2>
  <form id="order-form">
    <div class="row"><label>Product</label>
      <select name="product">
        <option>Sunrise Blend</option>
        <option>Altitude Dark</option>
        <option>Cerrado Espresso</option>
      </select>
    </div>
    <div class="row"><label>Quantity</label>
      <select name="qty">
        <option value="1">1 bag — 250g</option>
        <option value="2">2 bags — 500g</option>
        <option value="3">3 bags — 750g</option>
      </select>
    </div>
    <button type="submit" class="btn btn-primary" id="order-btn">Place order</button>
    <div class="msg" id="order-msg"></div>
  </form>
</div>

<script>
document.getElementById('order-form').addEventListener('submit', async e => {
  e.preventDefault()
  const btn = document.getElementById('order-btn')
  const msg = document.getElementById('order-msg')
  btn.disabled = true; btn.textContent = 'Placing order…'
  const { product, qty } = Object.fromEntries(new FormData(e.target))
  const orderId = 'BJ-' + Math.floor(3000 + Math.random() * 1000)
  // SDK call — invisible to the user
  await fetch('/api/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'order.placed', payload: { orderId, product, qty: Number(qty), userId: 'user_bj_8821' } }),
  }).catch(() => {})
  msg.className = 'msg msg-ok show'
  msg.innerHTML = 'Order <strong>' + orderId + '</strong> placed! You\'ll receive a confirmation email shortly.'
  btn.disabled = false; btn.textContent = 'Place order'
  e.target.reset()
})
</script>
`)
}

function registerPage() {
  return layout('Create account', 'account', `
<div style="max-width:380px;margin:2rem auto">
  <h1 style="font-size:1.5rem;font-weight:800;color:#3d1c02;margin-bottom:.5rem">Create account</h1>
  <p style="color:#6f4e37;font-size:.9rem;margin-bottom:1.5rem">Join Brew Journal and start your subscription.</p>
  <div class="card">
    <form id="reg-form">
      <div class="row"><label>Full name</label><input name="name" placeholder="Marie Dupont" required></div>
      <div class="row"><label>Email</label><input name="email" type="email" placeholder="marie@example.com" required></div>
      <div class="row"><label>Password</label><input name="password" type="password" placeholder="••••••••" required minlength="8"></div>
      <button type="submit" class="btn btn-primary" id="reg-btn" style="width:100%;justify-content:center;margin-top:.25rem">Create account</button>
      <div class="msg" id="reg-msg"></div>
    </form>
  </div>
  <p style="text-align:center;font-size:.8rem;color:#6f4e37">
    Already have an account? <a href="/account" style="color:#6f4e37;font-weight:600;text-decoration:underline">Sign in</a>
  </p>
</div>

<script>
document.getElementById('reg-form').addEventListener('submit', async e => {
  e.preventDefault()
  const btn = document.getElementById('reg-btn')
  const msg = document.getElementById('reg-msg')
  btn.disabled = true; btn.textContent = 'Creating account…'
  const { name, email } = Object.fromEntries(new FormData(e.target))
  const userId = 'user_' + email.split('@')[0].replace(/[^a-z0-9]/gi, '_')
  await fetch('/api/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, traits: { name, email, plan: 'free', registeredAt: new Date().toISOString() } }),
  }).catch(() => {})
  msg.className = 'msg msg-ok show'
  msg.textContent = 'Account created! Redirecting…'
  setTimeout(() => { window.location.href = '/orders' }, 1200)
})
</script>
`)
}

function checkoutPage(product, qty) {
  const PRICES = { 'Sunrise Blend': 18.90, 'Altitude Dark': 17.50, 'Cerrado Espresso': 16.80 }
  const price = PRICES[product] ?? 0
  const total = (price * qty).toFixed(2)
  return layout('Checkout', '', `
<div style="max-width:480px;margin:2rem auto">
  <h1 style="font-size:1.5rem;font-weight:800;color:#3d1c02;margin-bottom:1.5rem">Checkout</h1>
  <div class="card">
    <h2>Order summary</h2>
    <table>
      <tbody>
        <tr><td>${product}</td><td style="text-align:right">€${price.toFixed(2)} × ${qty}</td></tr>
        <tr><td>Shipping</td><td style="text-align:right">Free</td></tr>
        <tr><td><strong>Total</strong></td><td style="text-align:right"><strong>€${total}</strong></td></tr>
      </tbody>
    </table>
  </div>
  <div class="card">
    <h2>Payment details</h2>
    <div class="row"><label>Card number</label><input placeholder="1234 5678 9012 3456"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
      <div class="row"><label>Expiry</label><input placeholder="MM / YY"></div>
      <div class="row"><label>CVC</label><input placeholder="•••"></div>
    </div>
    <button class="btn btn-primary" style="width:100%;justify-content:center">Pay €${total}</button>
  </div>
</div>
`)
}

function errorPage() {
  return layout('Error', '', `
<div style="text-align:center;padding:4rem 1rem">
  <div style="font-size:3rem;margin-bottom:1rem">⚠️</div>
  <h1 style="font-size:1.5rem;font-weight:800;color:#3d1c02;margin-bottom:.6rem">Something went wrong</h1>
  <p style="color:#6f4e37;font-size:.9rem;max-width:380px;margin:0 auto 1.75rem;line-height:1.65">
    We're sorry — an unexpected error occurred while loading this page.
    Our team has been notified and is looking into it.
  </p>
  <a href="/" class="btn btn-primary">Back to shop</a>
</div>
`)
}

// ─── Router ───────────────────────────────────────────────────────────────────

async function router(req, res) {
  const url    = new URL(req.url, `http://localhost:${PORT}`)
  const path   = url.pathname
  const method = req.method

  console.log(`  ${method} ${path}`)

  // ── Pages HTML ─────────────────────────────────────────────────────────────
  const variant = getOrAssignVariant(req, res)
  if (method === 'GET' && path === '/')         return sendHtml(res, shopPage(variant))
  if (method === 'GET' && path === '/account')  return sendHtml(res, accountPage())
  if (method === 'GET' && path === '/register') return sendHtml(res, registerPage())
  if (method === 'GET' && path === '/orders')   return sendHtml(res, ordersPage())

  // ── GET /checkout → crash réel capturé silencieusement par le SDK ──────────
  if (method === 'GET' && path === '/checkout') {
    const product = url.searchParams.get('product') ?? 'Sunrise Blend'
    const qty     = Number(url.searchParams.get('qty') ?? 1)
    try {
      // Bug : la config du service de paiement n'est pas initialisée
      // (variable d'environnement PAYMENT_SECRET manquante en production)
      const PAYMENT_CONFIG = process.env.PAYMENT_SECRET
        ? JSON.parse(process.env.PAYMENT_SECRET)
        : undefined
      // TypeError: Cannot read properties of undefined (reading 'publicKey')
      const sessionId = `cs_${PAYMENT_CONFIG.publicKey}_${Date.now()}`
      return sendHtml(res, checkoutPage(product, qty, sessionId))
    } catch (crashErr) {
      console.error(`    💥 GET /checkout crashed: ${crashErr.message}`)
      // Capture silencieuse — l'utilisateur voit juste la page d'erreur
      feedturn.reportCrash({
        title:      `Checkout crash: ${crashErr.message}`,
        rawStack:   crashErr.stack ?? crashErr.message,
        crashType:  crashErr.constructor?.name ?? 'Error',
        platform:   'node',
        appVersion: '1.0.0',
        metadata:   { url: '/checkout', product },
      })
        .then(r => console.log(`    ✓ Crash capturé     → feedbackId: ${r.feedbackId}  crashReportId: ${r.crashReportId}`))
        .catch(e => console.error(`    ✗ reportCrash failed: ${e.message}`))
      return sendHtml(res, errorPage())
    }
  }

  // ── Health ─────────────────────────────────────────────────────────────────
  if (method === 'GET' && path === '/health') {
    return jsonOk(res, { service: 'Brew Journal', version: '1.0.0' })
  }

  // ── POST /api/feedback → sdk.capture() ────────────────────────────────────
  if (method === 'POST' && path === '/api/feedback') {
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    const { title, description, type, metadata, abVariant } = body
    if (!title) return jsonErr(res, 400, '"title" is required')
    if (!type)  return jsonErr(res, 400, '"type" is required')
    try {
      const result = await feedturn.capture({ title, description, type, metadata, abVariant })
      console.log(`    ✓ sdk.capture()       → feedbackId: ${result.feedbackId}${abVariant ? `  variant: ${abVariant}` : ''}`)
      return jsonOk(res, result)
    } catch (e) {
      console.error(`    ✗ sdk.capture() failed:`, e.message)
      return jsonErr(res, 502, e.message)
    }
  }

  // ── POST /api/identify → sdk.identifyUser() ────────────────────────────────
  if (method === 'POST' && path === '/api/identify') {
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    const { userId, traits = {} } = body
    if (!userId) return jsonErr(res, 400, '"userId" is required')
    try {
      await feedturn.identifyUser(userId, traits)
      console.log(`    ✓ sdk.identifyUser()  → ${userId}`)
      return jsonOk(res, { userId, identified: true })
    } catch (e) {
      console.error(`    ✗ sdk.identifyUser() failed:`, e.message)
      return jsonErr(res, 502, e.message)
    }
  }

  // ── POST /api/order → sdk.dispatchEvent() ──────────────────────────────────
  if (method === 'POST' && path === '/api/order') {
    if (!WORKSPACE_ID) return jsonErr(res, 500, 'FEEDTURN_WORKSPACE_ID not set in .env')
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    const { event, payload = {} } = body
    if (!event) return jsonErr(res, 400, '"event" is required')
    try {
      await feedturn.dispatchEvent(event, WORKSPACE_ID, payload)
      console.log(`    ✓ sdk.dispatchEvent() → ${event}`)
      return jsonOk(res, { event, dispatched: true })
    } catch (e) {
      console.error(`    ✗ sdk.dispatchEvent() failed:`, e.message)
      return jsonErr(res, 502, e.message)
    }
  }

  // ── Routes legacy (demo.js + curl) ─────────────────────────────────────────

  if (method === 'POST' && path === '/feedback') {
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    const { title, description, type, metadata } = body
    if (!title) return jsonErr(res, 400, '"title" is required')
    if (!type)  return jsonErr(res, 400, '"type" is required')
    try {
      const result = await feedturn.capture({ title, description, type, metadata })
      console.log(`    ✓ sdk.capture()       → feedbackId: ${result.feedbackId}`)
      return jsonOk(res, result)
    } catch (e) { return jsonErr(res, 502, e.message) }
  }

  const identifyMatch = path.match(/^\/users\/([^/]+)\/identify$/)
  if (method === 'POST' && identifyMatch) {
    const userId = decodeURIComponent(identifyMatch[1])
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    try {
      await feedturn.identifyUser(userId, body)
      console.log(`    ✓ sdk.identifyUser()  → ${userId}`)
      return jsonOk(res, { userId, identified: true })
    } catch (e) { return jsonErr(res, 502, e.message) }
  }

  if (method === 'POST' && path === '/events') {
    if (!WORKSPACE_ID) return jsonErr(res, 500, 'FEEDTURN_WORKSPACE_ID not set')
    let body
    try { body = await readBody(req) } catch { return jsonErr(res, 400, 'Invalid JSON') }
    const { event, payload = {} } = body
    if (!event) return jsonErr(res, 400, '"event" is required')
    try {
      await feedturn.dispatchEvent(event, WORKSPACE_ID, payload)
      console.log(`    ✓ sdk.dispatchEvent() → ${event}`)
      return jsonOk(res, { event, dispatched: true })
    } catch (e) { return jsonErr(res, 502, e.message) }
  }

  jsonErr(res, 404, `Not found: ${method} ${path}`)
}

// ─── Start ────────────────────────────────────────────────────────────────────

const server = createServer((req, res) => {
  router(req, res).catch(err => {
    console.error('Unhandled error:', err)
    sendJson(res, 500, { ok: false, error: 'Internal server error' })
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log()
  console.log('  ☕ Brew Journal — http://127.0.0.1:' + PORT)
  console.log()
  console.log('  Pages:')
  console.log('    /          Boutique')
  console.log('    /account   Connexion  (déclenche sdk.identifyUser)')
  console.log('    /orders    Commandes  (déclenche sdk.dispatchEvent)')
  console.log()
  console.log('  Widget de feedback visible en bas à droite de chaque page.')
  console.log()
})
