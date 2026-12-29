import { createLogger, requestIdMiddleware } from '@postpilot/logger'
const logger = createLogger('api-gateway')

// API Gateway — Express HTTP server
// Routes client requests to microservices; handles JWT validation and rate limiting.

import http from 'http'
import express, {
  Express,
  type Request,
  type Response,
  type NextFunction,
  type RequestHandler,
} from 'express'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import { createProxyMiddleware } from 'http-proxy-middleware'
import jwt from 'jsonwebtoken'
import type { IncomingMessage } from 'http'
import { getIdToken, primeIdTokens } from './idToken.js'

const app: Express = express()

// Cloud Run sits behind Google's front end, so trust one proxy hop for req.ip.
app.set('trust proxy', 1)

// ─── Security headers ──────────────────────────────────────────────────────
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})

// ─── Global rate limit (per IP) ─────────────────────────────────────────────
const ipRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 300, // 300 requests per IP per minute
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Rate limit exceeded. Please slow down.' })
  },
})
app.use(ipRateLimit)

// ─── CORS ─────────────────────────────────────────────────────────────────
// The web app calls this API from a different origin. In production set
// CORS_ORIGIN to the web URL (comma-separated list allowed).
const corsOrigin = process.env.CORS_ORIGIN
app.use(
  cors({
    origin: corsOrigin ? corsOrigin.split(',').map((o) => o.trim()) : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
)

// ─── Request ID — generate and forward to all downstream services ──────────
// Must be first so all subsequent middleware and proxies see the header.
app.use(requestIdMiddleware(logger))

// ─── Request logging ───────────────────────────────────────────────────────
app.use((req: Request, _res: Response, next: NextFunction) => {
  req.log?.info({ method: req.method, url: req.url, creatorId: req.creator?.creator_id }, 'incoming request')
  next()
})

// ─── Service URLs ──────────────────────────────────────────────────────────
const SERVICES = {
  asset: process.env.ASSET_SERVICE_URL ?? 'http://localhost:3001',
  auth: process.env.AUTH_SERVICE_URL ?? 'http://localhost:3004',
  publishing: process.env.PUBLISHING_SERVICE_URL ?? 'http://localhost:3005',
  analytics: process.env.ANALYTICS_SERVICE_URL ?? 'http://localhost:3007',
  targeting: process.env.TARGETING_SERVICE_URL ?? 'http://localhost:3006',
  notification: process.env.NOTIFICATION_SERVICE_URL ?? 'http://localhost:3008',
  repurposing: process.env.REPURPOSING_ENGINE_URL ?? 'http://localhost:8080',
}

// Private services require an ID token; warm the cache at startup.
primeIdTokens(Object.values(SERVICES))

// ─── Secrets ──────────────────────────────────────────────────────────────
// Fail fast in production instead of silently using a development default.
function requiredSecret(name: string, devFallback: string): string {
  const value = process.env[name]
  if (value) return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${name} must be set in production`)
  }
  return devFallback
}

const JWT_SECRET = requiredSecret('JWT_SECRET', 'postpilot-dev-secret')

// ─── JWT payload shape ─────────────────────────────────────────────────────
interface JwtPayload {
  sub: string        // creator_id
  creator_id: string
  iat?: number
  exp?: number
}

// Extend Express Request to carry the decoded creator
declare global {
  // Module augmentation requires a namespace declaration.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      creator?: JwtPayload
    }
  }
}

// ─── JWT validation middleware ─────────────────────────────────────────────
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization']
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or malformed Authorization header' })
    return
  }

  const token = authHeader.slice(7)
  try {
    const payload = jwt.verify(token, JWT_SECRET) as JwtPayload
    req.creator = payload
    // Forward the authenticated identity to downstream services. Overwrite any
    // client-supplied value so it cannot be spoofed through the gateway.
    req.headers['x-creator-id'] = payload.creator_id
    // The signed-in user, which can differ from the active workspace owner.
    if (payload.sub) req.headers['x-user-id'] = payload.sub
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired JWT' })
  }
}

// Workspace viewers get read-only access to the active workspace.
function requireWriteAccess(req: Request, res: Response, next: NextFunction): void {
  const role = (req.creator as { workspace_role?: string } | undefined)?.workspace_role
  if (role === 'viewer' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.status(403).json({ error: 'Viewers cannot modify workspace content' })
    return
  }
  next()
}

// ─── Rate limiting (per creator account) ──────────────────────────────────
// Falls back to IP if the JWT hasn't been decoded yet (shouldn't happen on
// protected routes, but keeps the limiter safe).
const creatorRateLimit = rateLimit({
  windowMs: 60 * 1000,   // 1 minute window
  max: 200,              // 200 requests per creator per minute
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.creator?.creator_id ?? req.ip ?? 'unknown',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Rate limit exceeded. Please slow down.' })
  },
})

// Stricter limit for unauthenticated auth endpoints (login, signup, reset…).
const authRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' })
  },
})

// The copilot runs an LLM loop, so it gets a much tighter per-creator limit.
const copilotRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () =>
    process.env.NODE_ENV === 'test' || process.env.COPILOT_RATE_LIMIT_DISABLED === 'true',
  keyGenerator: (req: Request) => req.creator?.creator_id ?? req.ip ?? 'unknown',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many copilot requests. Please wait a moment.' })
  },
})

// Caption rewrites call the LLM once per request; bound them per creator.
const composerRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () =>
    process.env.NODE_ENV === 'test' || process.env.COPILOT_RATE_LIMIT_DISABLED === 'true',
  keyGenerator: (req: Request) => req.creator?.creator_id ?? req.ip ?? 'unknown',
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many AI rewrite requests. Please wait a moment.' })
  },
})

// ─── Proxy factory ─────────────────────────────────────────────────────────
// Express strips the mount path before the middleware runs, so it is
// restored here to keep downstream routes like /assets/:id intact.
function proxy(target: string, mountPath?: string): RequestHandler {
  const handler = createProxyMiddleware({
    target,
    changeOrigin: true,
    ...(mountPath ? { pathRewrite: (path: string) => mountPath + path } : {}),
    on: {
      error: (_err, _req, res) => {
        (res as Response).status(502).json({ error: 'Upstream service unavailable' })
      },
    },
  })

  return (req, res, next) => {
    getIdToken(target)
      .then((token) => {
        // Cloud Run strips this header before forwarding to the container, so
        // the application's own Authorization header is preserved.
        if (token) req.headers['x-serverless-authorization'] = `Bearer ${token}`
        handler(req, res, next)
      })
      .catch(next)
  }
}

// ─── WebSocket proxy factory ───────────────────────────────────────────────
function wsProxy(target: string) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    ws: true,
  })
}

// ─── WebSocket JWT validation ──────────────────────────────────────────────
function validateWsToken(req: IncomingMessage): boolean {
  try {
    const url = new URL(req.url ?? '', `http://${req.headers.host}`)
    const token = url.searchParams.get('token')
    if (!token) return false
    jwt.verify(token, JWT_SECRET)
    return true
  } catch {
    return false
  }
}

// ─── Public routes (no JWT required) ──────────────────────────────────────
// The proxy is mounted at /auth so the path suffix is forwarded intact.
// Only auth endpoints that must work before a session exists are allowed
// through here; everything else falls through to requireAuth below.
const authProxy = proxy(SERVICES.auth, '/auth')
// /connect is intentionally authenticated: the gateway supplies x-creator-id
// from the JWT so a caller cannot start an OAuth flow for another creator.
const PUBLIC_AUTH_PATTERN =
  /^\/(signup|login|forgot-password|reset-password|verify-email|resend-verification)$|^\/[^/]+\/callback$/

app.use('/auth', (req: Request, res: Response, next: NextFunction) => {
  if (PUBLIC_AUTH_PATTERN.test(req.path)) {
    authRateLimit(req, res, () => authProxy(req, res, next))
    return
  }
  next()
})

// Public client-approval pages: the token in the URL is the capability.
app.use('/public/approvals', proxy(SERVICES.auth, '/approvals'))
// Public approval media previews (signed URL resolution in asset-service).
app.use('/public/media', proxy(SERVICES.asset, '/public/media'))

// Health check — unauthenticated, used by Cloud Run health checks
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'api-gateway', uptime: process.uptime() })
})

// ─── Protected routes ──────────────────────────────────────────────────────
app.use(requireAuth)
app.use(requireWriteAccess)
app.use(creatorRateLimit)

app.use('/assets', proxy(SERVICES.asset, '/assets'))
app.use('/auth', authProxy)
app.use('/channels', proxy(SERVICES.auth, '/channels'))
app.use('/brand-voices', proxy(SERVICES.auth, '/brand-voices'))
app.use('/workspaces', proxy(SERVICES.auth, '/workspaces'))
app.use('/approvals', proxy(SERVICES.auth, '/approvals'))
app.use('/posts', proxy(SERVICES.publishing, '/posts'))
app.use('/ab-tests', proxy(SERVICES.publishing, '/ab-tests'))
app.use('/batches', proxy(SERVICES.publishing, '/batches'))
app.use('/analytics/copilot', copilotRateLimit)
app.use('/analytics/composer', composerRateLimit)
app.use('/analytics', proxy(SERVICES.analytics, '/analytics'))
app.use('/sources', proxy(SERVICES.repurposing, '/sources'))
app.use('/targeting', proxy(SERVICES.targeting, '/targeting'))
app.use('/notifications', proxy(SERVICES.notification, '/notifications'))

// ─── 404 fallback ──────────────────────────────────────────────────────────
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' })
})

// ─── Start server ──────────────────────────────────────────────────────────
const PORT = process.env.PORT ?? 3000

const server = http.createServer(app)

// ─── WebSocket upgrade handlers ────────────────────────────────────────────
// Browsers can't set Authorization headers on WS connections, so JWT is
// passed as ?token=<jwt> query param instead.

const batchWsProxy = wsProxy(SERVICES.publishing)
const notificationWsProxy = wsProxy(SERVICES.notification)

server.on('upgrade', async (req, socket, head) => {
  if (!validateWsToken(req)) {
    socket.write('HTTP/1.1 401 Unauthorized')
    socket.destroy()
    return
  }

  const pathname = new URL(req.url ?? '', `http://${req.headers.host}`).pathname

  const target = /^\/ws\/batches\/[^/]+$/.test(pathname)
    ? SERVICES.publishing
    : pathname === '/ws/notifications'
      ? SERVICES.notification
      : null

  if (!target) {
    socket.write('HTTP/1.1 404 Not Found')
    socket.destroy()
    return
  }

  try {
    const token = await getIdToken(target)
    if (token) req.headers['x-serverless-authorization'] = `Bearer ${token}`

    if (target === SERVICES.publishing) {
      // @ts-expect-error — http-proxy-middleware upgrade handler
      batchWsProxy.upgrade(req, socket, head)
    } else {
      // @ts-expect-error — http-proxy-middleware upgrade handler
      notificationWsProxy.upgrade(req, socket, head)
    }
  } catch {
    socket.write('HTTP/1.1 502 Bad Gateway')
    socket.destroy()
  }
})

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    logger.info(`[api-gateway] listening on port ${PORT}`)
  })

  // Graceful shutdown for Cloud Run / container orchestration.
  const shutdown = (signal: string) => {
    logger.info(`[${signal}] received, shutting down`)
    const forceExit = setTimeout(() => process.exit(1), 10_000)
    forceExit.unref()
    server.close(() => process.exit(0))
  }
  process.once('SIGTERM', () => shutdown('SIGTERM'))
  process.once('SIGINT', () => shutdown('SIGINT'))
}

export { app, server }
