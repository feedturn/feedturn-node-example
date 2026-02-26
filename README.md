# FeedTurn Node.js SDK — Example

A working example demonstrating the **FeedTurn Node.js SDK** in a realistic server-side context.

The example is built around **Brew Journal**, a fictional coffee subscription service backend, and covers the three SDK methods: `capture()`, `identifyUser()`, and `dispatchEvent()`.

## Prerequisites

- Node.js 18 or higher
- The [feedsense monorepo](../feedsense) cloned at `../feedsense/` (sibling directory)
- The Feedturn platform running locally (`turbo run dev` in the monorepo)
- An API key and a project ID from the Feedturn dashboard

## Setup

### 1. Build the SDK

```bash
cd ../feedsense/packages/sdk-node
pnpm build          # compiles TypeScript → dist/
```

### 2. Install dependencies

```bash
cd /path/to/feedturn-node-example
npm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in your values:

| Variable | Where to find it |
|---|---|
| `FEEDTURN_API_KEY` | Dashboard → Settings → Security & API keys |
| `FEEDTURN_PROJECT_ID` | Dashboard → Project settings |
| `FEEDTURN_WORKSPACE_ID` | Dashboard → Workspace settings (URL slug maps to ID) |
| `FEEDTURN_BASE_URL` | `http://127.0.0.1:3000` for local dev |

> **Why `127.0.0.1` and not `localhost`?**
> On macOS, `localhost` resolves to IPv6 `[::1]` first. In local dev, the Nuxt devtools may occupy `[::1]:3000`, causing requests to miss the api-gateway. Using `127.0.0.1` forces IPv4 and hits the correct service.

## Usage

### Option A — CLI demo script

Runs four scenarios in sequence and prints a coloured summary:

```bash
npm run demo
```

Expected output:
```
  ╔══════════════════════════════════════╗
  ║      FeedTurn Node.js SDK Demo       ║
  ║   Brew Journal · Coffee Subscription  ║
  ╚══════════════════════════════════════╝

  API:     http://127.0.0.1:3000
  Project: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

Step 1 — Capture a feature request
  →  sdk.capture()  A customer asks for a "dark roast" filter on the shop page
  ✓  capture()      feedbackId: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

Step 2 — Capture a bug report
  →  sdk.capture()  An order confirmation email was never sent
  ✓  capture()      feedbackId: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

Step 3 — Identify a user
  →  sdk.identifyUser()  Customer just upgraded to Premium plan
  ✓  identifyUser()      user_bj_8821 identified

Step 4 — Dispatch a lifecycle event
  →  sdk.dispatchEvent()  Customer completed onboarding (subscription activated)
  ✓  dispatchEvent()      subscription.activated dispatched

  Summary
  ────────────────────────────────────────
  ✓  capture() — feature request ....... id: xxxxxxxx
  ✓  capture() — bug report ............ id: xxxxxxxx
  ✓  identifyUser() ..................... user_bj_8821
  ✓  dispatchEvent() ................... subscription.activated
```

### Option B — Web app

A real HTML web application with four pages, each demonstrating a different SDK method:

```bash
npm start
# Open http://127.0.0.1:4200 in your browser
```

| Page | Route | SDK method |
|---|---|---|
| Shop + feedback form | `/` | `sdk.capture()` |
| Account / sign-in | `/account` | `sdk.identifyUser()` |
| Orders / place an order | `/orders` | `sdk.dispatchEvent()` |
| Crash simulation | `/crash` | `sdk.capture({ type: 'bug' })` |

The **Crash demo** page shows how to wire the SDK into your server error handler so every unhandled exception is automatically captured as a bug report in FeedTurn — including the feedback ID returned in the 500 response.

**JSON API also available** (for curl / automation):

```bash
# Health check
curl http://127.0.0.1:4200/health

# Submit feedback → sdk.capture()
curl -X POST http://127.0.0.1:4200/api/feedback \
  -H 'Content-Type: application/json' \
  -d '{ "title": "Add dark roast filter", "type": "feature_request" }'

# Identify a user → sdk.identifyUser()
curl -X POST http://127.0.0.1:4200/api/identify \
  -H 'Content-Type: application/json' \
  -d '{ "userId": "user_bj_8821", "traits": { "plan": "premium" } }'

# Place an order → sdk.dispatchEvent()
curl -X POST http://127.0.0.1:4200/api/order \
  -H 'Content-Type: application/json' \
  -d '{ "event": "order.placed", "payload": { "orderId": "BJ-2892" } }'

# Trigger a crash + auto-capture → sdk.capture({ type: 'bug' })
curl http://127.0.0.1:4200/api/crash-simulate
```

## SDK reference

```js
import { FeedTurnNode } from '@feedturn/sdk-node'

const client = new FeedTurnNode({
  apiKey:    'ft_live_...',
  projectId: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
  baseUrl:   'http://127.0.0.1:3000',  // defaults to https://api.feedturn.io
})

// Capture a feedback item (bug, feature request, general feedback…)
const { feedbackId, trackingToken } = await client.capture({
  title:       'Title of the feedback',
  description: 'Detailed description',
  type:        'bug',                      // or 'feature_request', 'feedback'
  metadata:    { userId: '...', page: '/checkout' },
})

// Identify / update a user profile
await client.identifyUser('user_123', {
  email: 'user@example.com',
  plan:  'premium',
})

// Dispatch a workspace lifecycle event
await client.dispatchEvent('order.shipped', workspaceId, {
  orderId: 'BJ-2891',
  userId:  'user_123',
})
```

## Project structure

```
feedturn-node-example/
├── demo.js          CLI script — runs 4 SDK scenarios end-to-end
├── server.js        HTTP server — Brew Journal backend API (port 4200)
├── .env.example     Environment variable template
├── .env             Your local config (gitignored)
└── package.json
```
