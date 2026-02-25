/**
 * FeedTurn Node.js SDK — HTTP Server example
 *
 * A minimal Node.js HTTP API for "Brew Journal", a fictional coffee subscription service.
 * Demonstrates how the FeedTurn SDK integrates naturally into a real server-side application.
 *
 * Endpoints:
 *   GET  /health                     Health check
 *   POST /feedback                   Submit customer feedback  → sdk.capture()
 *   POST /users/:id/identify         Identify / update a user  → sdk.identifyUser()
 *   POST /events                     Dispatch a lifecycle event → sdk.dispatchEvent()
 *
 * Usage:
 *   node server.js
 *   # then in another terminal:
 *   curl -s http://localhost:4200/health
 *   curl -s -X POST http://localhost:4200/feedback \
 *     -H 'Content-Type: application/json' \
 *     -d '{"title":"Great Ethiopian beans!","type":"feedback","metadata":{"orderId":"BJ-001"}}'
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

function send(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function sendOk(res, data)  { send(res, 200, { ok: true, data }) }
function sendErr(res, status, message) { send(res, status, { ok: false, error: message }) }

// ─── Router ───────────────────────────────────────────────────────────────────

async function router(req, res) {
  const url  = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname
  const method = req.method

  console.log(`  ${method} ${path}`)

  // GET /health
  if (method === 'GET' && path === '/health') {
    sendOk(res, { service: 'Brew Journal API', version: '1.0.0', feedturn: 'connected' })
    return
  }

  // POST /feedback
  if (method === 'POST' && path === '/feedback') {
    let body
    try { body = await readBody(req) } catch { return sendErr(res, 400, 'Invalid JSON body') }

    const { title, description, type, metadata } = body
    if (!title) return sendErr(res, 400, '"title" is required')
    if (!type)  return sendErr(res, 400, '"type" is required (bug | feature_request | feedback)')

    try {
      const result = await feedturn.capture({ title, description, type, metadata })
      console.log(`     ✓ feedback captured — id: ${result.feedbackId}`)
      sendOk(res, result)
    } catch (err) {
      console.error(`     ✗ capture failed:`, err.message)
      sendErr(res, 502, err.message)
    }
    return
  }

  // POST /users/:id/identify
  const identifyMatch = path.match(/^\/users\/([^/]+)\/identify$/)
  if (method === 'POST' && identifyMatch) {
    const userId = decodeURIComponent(identifyMatch[1])
    let body
    try { body = await readBody(req) } catch { return sendErr(res, 400, 'Invalid JSON body') }

    try {
      await feedturn.identifyUser(userId, body)
      console.log(`     ✓ user identified — id: ${userId}`)
      sendOk(res, { userId, identified: true })
    } catch (err) {
      console.error(`     ✗ identifyUser failed:`, err.message)
      sendErr(res, 502, err.message)
    }
    return
  }

  // POST /events
  if (method === 'POST' && path === '/events') {
    if (!WORKSPACE_ID) return sendErr(res, 500, 'FEEDTURN_WORKSPACE_ID not configured')

    let body
    try { body = await readBody(req) } catch { return sendErr(res, 400, 'Invalid JSON body') }

    const { event, payload } = body
    if (!event) return sendErr(res, 400, '"event" is required')

    try {
      await feedturn.dispatchEvent(event, WORKSPACE_ID, payload ?? {})
      console.log(`     ✓ event dispatched — ${event}`)
      sendOk(res, { event, dispatched: true })
    } catch (err) {
      console.error(`     ✗ dispatchEvent failed:`, err.message)
      sendErr(res, 502, err.message)
    }
    return
  }

  sendErr(res, 404, `Route not found: ${method} ${path}`)
}

// ─── Start ────────────────────────────────────────────────────────────────────

const server = createServer((req, res) => {
  router(req, res).catch(err => {
    console.error('Unhandled error:', err)
    sendErr(res, 500, 'Internal server error')
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log()
  console.log('  Brew Journal API — powered by FeedTurn')
  console.log(`  Listening on http://127.0.0.1:${PORT}`)
  console.log(`  FeedTurn API:  ${BASE_URL}`)
  console.log()
  console.log('  Try it:')
  console.log(`    curl http://127.0.0.1:${PORT}/health`)
  console.log(`    curl -X POST http://127.0.0.1:${PORT}/feedback \\`)
  console.log(`         -H 'Content-Type: application/json' \\`)
  console.log(`         -d '{"title":"Great Ethiopian beans!","type":"feedback"}'`)
  console.log()
})
