/**
 * FeedTurn Node.js SDK — Demo script
 *
 * Simulates a realistic SaaS backend (a coffee subscription service called "Brew Journal")
 * to demonstrate all three SDK methods: capture, identifyUser, dispatchEvent.
 *
 * Usage:
 *   node demo.js
 */

import 'dotenv/config'
import { FeedTurnNode } from '@feedturn/sdk-node'

// ─── ANSI helpers ─────────────────────────────────────────────────────────────

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  white: '\x1b[97m',
}

function log(symbol, label, msg) {
  console.log(`  ${symbol}  ${c.bold}${label}${c.reset}  ${c.gray}${msg}${c.reset}`)
}
function ok(label, msg)   { log(`${c.green}✓${c.reset}`, label, msg) }
function fail(label, msg) { log(`${c.red}✗${c.reset}`, label, msg) }
function info(label, msg) { log(`${c.cyan}→${c.reset}`, label, msg) }
function step(n, label)   { console.log(`\n${c.bold}${c.white}Step ${n} — ${label}${c.reset}`) }

function printHeader() {
  console.log()
  console.log(`${c.bold}${c.cyan}  ╔══════════════════════════════════════╗${c.reset}`)
  console.log(`${c.bold}${c.cyan}  ║      FeedTurn Node.js SDK Demo       ║${c.reset}`)
  console.log(`${c.bold}${c.cyan}  ║   Brew Journal · Coffee Subscription  ║${c.reset}`)
  console.log(`${c.bold}${c.cyan}  ╚══════════════════════════════════════╝${c.reset}`)
  console.log()
}

function printResult(label, data) {
  console.log(`     ${c.dim}${label}:${c.reset}`, JSON.stringify(data, null, 2).replace(/\n/g, '\n     '))
}

function printSummary(results) {
  console.log(`\n${c.bold}${c.white}  Summary${c.reset}`)
  console.log(`  ${'─'.repeat(40)}`)
  for (const { label, ok: success, detail } of results) {
    const sym = success ? `${c.green}✓${c.reset}` : `${c.red}✗${c.reset}`
    console.log(`  ${sym}  ${label.padEnd(30, '.')} ${c.dim}${detail}${c.reset}`)
  }
  console.log()
}

// ─── Config ───────────────────────────────────────────────────────────────────

const API_KEY      = process.env.FEEDTURN_API_KEY
const PROJECT_ID   = process.env.FEEDTURN_PROJECT_ID
const WORKSPACE_ID = process.env.FEEDTURN_WORKSPACE_ID
const BASE_URL     = process.env.FEEDTURN_BASE_URL ?? 'http://127.0.0.1:3000'

if (!API_KEY || !PROJECT_ID) {
  console.error(`\n${c.red}${c.bold}  Error:${c.reset} FEEDTURN_API_KEY and FEEDTURN_PROJECT_ID are required.\n`)
  console.error(`  Copy ${c.bold}.env.example${c.reset} to ${c.bold}.env${c.reset} and fill in your values.\n`)
  process.exit(1)
}

// ─── Run ──────────────────────────────────────────────────────────────────────

printHeader()

console.log(`  ${c.dim}API:${c.reset}     ${BASE_URL}`)
console.log(`  ${c.dim}Project:${c.reset} ${PROJECT_ID}`)
console.log()

const client = new FeedTurnNode({ apiKey: API_KEY, projectId: PROJECT_ID, baseUrl: BASE_URL })

const results = []

// ── Step 1: capture a feature request ────────────────────────────────────────
step(1, 'Capture a feature request')
info('sdk.capture()', 'A customer asks for a "dark roast" filter on the shop page')

try {
  const res = await client.capture({
    title: 'Add dark roast filter to shop page',
    description:
      'When browsing the shop I cannot filter by roast level. ' +
      'A "dark roast" filter would help me find products faster.',
    type: 'feature_request',
    metadata: {
      page: '/shop',
      plan: 'premium',
      country: 'FR',
    },
  })
  ok('capture()', `feedbackId: ${res.feedbackId}`)
  printResult('Response', res)
  results.push({ label: 'capture() — feature request', ok: true, detail: `id: ${res.feedbackId}` })
} catch (err) {
  fail('capture()', err.message)
  results.push({ label: 'capture() — feature request', ok: false, detail: err.message })
}

// ── Step 2: capture a bug report ─────────────────────────────────────────────
step(2, 'Capture a bug report')
info('sdk.capture()', 'An order confirmation email was never sent')

try {
  const res = await client.capture({
    title: 'Order confirmation email not received',
    description:
      'After placing order #BJ-2891, the customer reported they never received ' +
      'the confirmation email. The email service logs show a delivery failure.',
    type: 'bug',
    metadata: {
      orderId: 'BJ-2891',
      userEmail: 'customer@example.com',
      severity: 'high',
      affectedVersion: '2.4.1',
    },
  })
  ok('capture()', `feedbackId: ${res.feedbackId}`)
  printResult('Response', res)
  results.push({ label: 'capture() — bug report', ok: true, detail: `id: ${res.feedbackId}` })
} catch (err) {
  fail('capture()', err.message)
  results.push({ label: 'capture() — bug report', ok: false, detail: err.message })
}

// ── Step 3: identify a user ───────────────────────────────────────────────────
step(3, 'Identify a user')
info('sdk.identifyUser()', 'Customer just upgraded to Premium plan')

try {
  await client.identifyUser('user_bj_8821', {
    email: 'marie.dupont@example.com',
    name: 'Marie Dupont',
    plan: 'premium',
    roastPreference: 'medium-dark',
    subscriptionStartedAt: new Date().toISOString(),
    country: 'FR',
  })
  ok('identifyUser()', 'user_bj_8821 identified')
  results.push({ label: 'identifyUser()', ok: true, detail: 'user_bj_8821' })
} catch (err) {
  fail('identifyUser()', err.message)
  results.push({ label: 'identifyUser()', ok: false, detail: err.message })
}

// ── Step 4: dispatch a lifecycle event ───────────────────────────────────────
step(4, 'Dispatch a lifecycle event')

if (!WORKSPACE_ID) {
  fail('sdk.dispatchEvent()', 'FEEDTURN_WORKSPACE_ID not set — skipping')
  results.push({ label: 'dispatchEvent()', ok: false, detail: 'WORKSPACE_ID missing' })
} else {
  info('sdk.dispatchEvent()', 'Customer completed onboarding (subscription activated)')

  try {
    await client.dispatchEvent('subscription.activated', WORKSPACE_ID, {
      userId: 'user_bj_8821',
      plan: 'premium',
      activatedAt: new Date().toISOString(),
      trialDays: 0,
      source: 'checkout',
    })
    ok('dispatchEvent()', 'subscription.activated dispatched')
    results.push({ label: 'dispatchEvent()', ok: true, detail: 'subscription.activated' })
  } catch (err) {
    fail('dispatchEvent()', err.message)
    results.push({ label: 'dispatchEvent()', ok: false, detail: err.message })
  }
}

// ── Summary ───────────────────────────────────────────────────────────────────
printSummary(results)
