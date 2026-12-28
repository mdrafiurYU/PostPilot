// Builds an OpenAPI 3.0 document from the shared zod contracts.
//
// Run `pnpm --filter @postpilot/contracts generate:openapi` to regenerate
// docs/openapi.json. CI fails if the checked-in spec is out of date.

import { z } from 'zod'
import * as schemas from './index.js'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * DateLikeSchema is a union of string and Date. JSON Schema cannot represent
 * Date, so zod emits an empty schema for it; replace that member with a
 * date-time string.
 */
function normalizeDates(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeDates)
  if (!isRecord(value)) return value

  const node: Record<string, unknown> = { ...value }
  if (Array.isArray(node.anyOf)) {
    const hasString = node.anyOf.some((entry) => isRecord(entry) && entry.type === 'string')
    node.anyOf = node.anyOf.map((entry) =>
      hasString && isRecord(entry) && Object.keys(entry).length === 0
        ? { type: 'string', format: 'date-time' }
        : normalizeDates(entry),
    )
  }

  for (const [key, child] of Object.entries(node)) {
    if (key === 'anyOf') continue
    node[key] = normalizeDates(child)
  }
  return node
}

function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'output',
    unrepresentable: 'any',
  })
  return normalizeDates(json) as Record<string, unknown>
}

const COMPONENT_SCHEMAS: Record<string, z.ZodType> = {
  Platform: schemas.PlatformSchema,
  PostStatus: schemas.PostStatusSchema,
  AssetStatus: schemas.AssetStatusSchema,
  AssetMediaType: schemas.AssetMediaTypeSchema,
  AssetFormat: schemas.AssetFormatSchema,
  MessageResponse: schemas.MessageResponseSchema,
  SignupRequest: schemas.SignupRequestSchema,
  LoginRequest: schemas.LoginRequestSchema,
  UserProfile: schemas.UserProfileSchema,
  AuthResponse: schemas.AuthResponseSchema,
  PasswordResetRequest: schemas.PasswordResetRequestSchema,
  PasswordResetConfirm: schemas.PasswordResetConfirmSchema,
  ChangePasswordRequest: schemas.ChangePasswordRequestSchema,
  EmailChangeRequest: schemas.EmailChangeRequestSchema,
  VerifyEmailResponse: schemas.VerifyEmailResponseSchema,
  Asset: schemas.AssetSchema,
  CreateAssetRequest: schemas.CreateAssetRequestSchema,
  CreateAssetResponse: schemas.CreateAssetResponseSchema,
  AssetPage: schemas.AssetPageSchema,
  Channel: schemas.ChannelSchema,
  Post: schemas.PostSchema,
  PostList: schemas.PostListSchema,
  CreatePostRequest: schemas.CreatePostRequestSchema,
  NotificationChannel: schemas.NotificationChannelSchema,
  ServiceNotification: schemas.ServiceNotificationSchema,
  ServiceNotificationList: schemas.ServiceNotificationListSchema,
  NotificationPreferences: schemas.NotificationPreferencesSchema,
  UpdateNotificationPreferences: schemas.UpdateNotificationPreferencesSchema,
  MarkAllReadResponse: schemas.MarkAllReadResponseSchema,
  AnalyticsAggregate: schemas.AnalyticsAggregateSchema,
  DashboardSeriesPoint: schemas.DashboardSeriesPointSchema,
  PlatformMetricsSummary: schemas.PlatformMetricsSummarySchema,
  AnalyticsDashboardResponse: schemas.AnalyticsDashboardResponseSchema,
  ComposerRewriteMode: schemas.ComposerRewriteModeSchema,
  ComposerRewriteRequest: schemas.ComposerRewriteRequestSchema,
  ComposerRewriteResponse: schemas.ComposerRewriteResponseSchema,
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })

const jsonContent = (schema: unknown) => ({ 'application/json': { schema } })

const jsonBody = (schema: unknown) => ({ required: true, content: jsonContent(schema) })

const jsonResponse = (description: string, schema?: unknown) => ({
  description,
  ...(schema ? { content: jsonContent(schema) } : {}),
})

const pathParam = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
})

const creatorQuery = {
  name: 'creator_id',
  in: 'query',
  required: false,
  description: 'Creator id. The gateway normally injects this from the JWT.',
  schema: { type: 'string' },
}

const unauthorized = { '401': jsonResponse('Missing or invalid JWT') }

export function buildOpenApiDocument(): Record<string, unknown> {
  const components = Object.fromEntries(
    Object.entries(COMPONENT_SCHEMAS).map(([name, schema]) => [name, toJsonSchema(schema)]),
  )

  return {
    openapi: '3.0.3',
    info: {
      title: 'PostPilot API',
      version: '0.0.1',
      description:
        'Public API surface of the PostPilot gateway. Generated from @postpilot/contracts.',
    },
    servers: [{ url: 'http://localhost:3000', description: 'Local API gateway' }],
    tags: [
      { name: 'Auth' },
      { name: 'Assets' },
      { name: 'Posts' },
      { name: 'Channels' },
      { name: 'Notifications' },
      { name: 'Analytics' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: components,
    },
    paths: {
      '/auth/signup': {
        post: {
          tags: ['Auth'],
          summary: 'Create an account',
          requestBody: jsonBody(ref('SignupRequest')),
          responses: {
            '201': jsonResponse('Account created', ref('AuthResponse')),
            '400': jsonResponse('Invalid request'),
            '409': jsonResponse('Email already registered'),
          },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Sign in with email and password',
          requestBody: jsonBody(ref('LoginRequest')),
          responses: {
            '200': jsonResponse('Authenticated', ref('AuthResponse')),
            '401': jsonResponse('Invalid credentials'),
          },
        },
      },
      '/auth/forgot-password': {
        post: {
          tags: ['Auth'],
          summary: 'Request a password reset email',
          requestBody: jsonBody(ref('PasswordResetRequest')),
          responses: { '200': jsonResponse('Reset email sent', ref('MessageResponse')) },
        },
      },
      '/auth/reset-password': {
        post: {
          tags: ['Auth'],
          summary: 'Reset a password with a token',
          requestBody: jsonBody(ref('PasswordResetConfirm')),
          responses: {
            '200': jsonResponse('Password updated', ref('MessageResponse')),
            '400': jsonResponse('Invalid or expired token'),
          },
        },
      },
      '/auth/verify-email': {
        post: {
          tags: ['Auth'],
          summary: 'Verify an email address',
          requestBody: jsonBody({
            type: 'object',
            required: ['token'],
            properties: { token: { type: 'string' } },
          }),
          responses: {
            '200': jsonResponse('Email verified', ref('VerifyEmailResponse')),
            '400': jsonResponse('Invalid or expired token'),
          },
        },
      },

      '/assets': {
        get: {
          tags: ['Assets'],
          summary: 'List assets',
          security: [{ bearerAuth: [] }],
          parameters: [
            creatorQuery,
            { name: 'limit', in: 'query', schema: { type: 'number' } },
            { name: 'offset', in: 'query', schema: { type: 'number' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            '200': jsonResponse('Asset page', ref('AssetPage')),
            ...unauthorized,
          },
        },
        post: {
          tags: ['Assets'],
          summary: 'Create an asset and get an upload URL',
          security: [{ bearerAuth: [] }],
          requestBody: jsonBody(ref('CreateAssetRequest')),
          responses: {
            '201': jsonResponse('Asset created', ref('CreateAssetResponse')),
            ...unauthorized,
          },
        },
      },
      '/assets/{assetId}': {
        get: {
          tags: ['Assets'],
          summary: 'Get an asset',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('assetId', 'Asset id')],
          responses: {
            '200': jsonResponse('Asset', ref('Asset')),
            '404': jsonResponse('Not found'),
            ...unauthorized,
          },
        },
        delete: {
          tags: ['Assets'],
          summary: 'Delete an asset',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('assetId', 'Asset id')],
          responses: { '204': jsonResponse('Deleted'), ...unauthorized },
        },
      },
      '/assets/{assetId}/confirm': {
        post: {
          tags: ['Assets'],
          summary: 'Confirm an upload and start processing',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('assetId', 'Asset id')],
          responses: { '202': jsonResponse('Processing started'), ...unauthorized },
        },
      },

      '/posts': {
        get: {
          tags: ['Posts'],
          summary: 'List posts',
          security: [{ bearerAuth: [] }],
          parameters: [
            creatorQuery,
            { name: 'status', in: 'query', schema: ref('PostStatus') },
          ],
          responses: {
            '200': jsonResponse('Posts', ref('PostList')),
            ...unauthorized,
          },
        },
        post: {
          tags: ['Posts'],
          summary: 'Create or schedule a post',
          security: [{ bearerAuth: [] }],
          requestBody: jsonBody(ref('CreatePostRequest')),
          responses: {
            '201': jsonResponse('Post created', ref('Post')),
            '400': jsonResponse('Invalid request'),
            ...unauthorized,
          },
        },
      },
      '/posts/{postId}': {
        get: {
          tags: ['Posts'],
          summary: 'Get a post',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('postId', 'Post id')],
          responses: {
            '200': jsonResponse('Post', ref('Post')),
            '404': jsonResponse('Not found'),
            ...unauthorized,
          },
        },
        patch: {
          tags: ['Posts'],
          summary: 'Cancel, retry or reschedule a post',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('postId', 'Post id')],
          requestBody: jsonBody({
            type: 'object',
            required: ['action'],
            properties: {
              action: { type: 'string', enum: ['cancel', 'reschedule'] },
              scheduled_at: { type: 'string', format: 'date-time' },
            },
          }),
          responses: {
            '200': jsonResponse('Updated post', ref('Post')),
            '404': jsonResponse('Not found'),
            ...unauthorized,
          },
        },
      },
      '/posts/{postId}/retry': {
        post: {
          tags: ['Posts'],
          summary: 'Retry a failed post',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('postId', 'Post id')],
          responses: {
            '200': jsonResponse('Post queued', ref('Post')),
            '404': jsonResponse('Not found'),
            ...unauthorized,
          },
        },
      },

      '/channels': {
        get: {
          tags: ['Channels'],
          summary: 'List connected channels',
          security: [{ bearerAuth: [] }],
          parameters: [creatorQuery],
          responses: {
            '200': jsonResponse('Channels', { type: 'array', items: ref('Channel') }),
            ...unauthorized,
          },
        },
      },
      '/channels/{channelId}': {
        delete: {
          tags: ['Channels'],
          summary: 'Disconnect a channel',
          security: [{ bearerAuth: [] }],
          parameters: [pathParam('channelId', 'Channel id')],
          responses: { '204': jsonResponse('Disconnected'), ...unauthorized },
        },
      },

      '/notifications': {
        get: {
          tags: ['Notifications'],
          summary: 'List notifications',
          security: [{ bearerAuth: [] }],
          parameters: [creatorQuery],
          responses: {
            '200': jsonResponse('Notifications', ref('ServiceNotificationList')),
            ...unauthorized,
          },
        },
      },
      '/notifications/read-all': {
        post: {
          tags: ['Notifications'],
          summary: 'Mark every notification as read',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': jsonResponse('Updated count', ref('MarkAllReadResponse')),
            ...unauthorized,
          },
        },
      },
      '/notifications/preferences': {
        get: {
          tags: ['Notifications'],
          summary: 'Get notification preferences',
          security: [{ bearerAuth: [] }],
          parameters: [creatorQuery],
          responses: {
            '200': jsonResponse('Preferences', ref('NotificationPreferences')),
            ...unauthorized,
          },
        },
        patch: {
          tags: ['Notifications'],
          summary: 'Update notification preferences',
          security: [{ bearerAuth: [] }],
          requestBody: jsonBody(ref('UpdateNotificationPreferences')),
          responses: {
            '200': jsonResponse('Preferences', ref('NotificationPreferences')),
            ...unauthorized,
          },
        },
      },

      '/analytics/dashboard': {
        get: {
          tags: ['Analytics'],
          summary: 'Aggregated dashboard metrics',
          security: [{ bearerAuth: [] }],
          parameters: [
            creatorQuery,
            {
              name: 'range',
              in: 'query',
              required: true,
              schema: { type: 'string', enum: ['7', '30', '90'] },
            },
          ],
          responses: {
            '200': jsonResponse('Dashboard metrics', ref('AnalyticsDashboardResponse')),
            '422': jsonResponse('Invalid range'),
            ...unauthorized,
          },
        },
      },
      '/analytics/composer/rewrite': {
        post: {
          tags: ['Analytics'],
          summary: 'Rewrite a composer caption with AI',
          security: [{ bearerAuth: [] }],
          requestBody: jsonBody(ref('ComposerRewriteRequest')),
          responses: {
            '200': jsonResponse('Rewritten caption', ref('ComposerRewriteResponse')),
            '422': jsonResponse('Invalid request'),
            '503': jsonResponse('AI rewrite unavailable or not configured'),
            ...unauthorized,
          },
        },
      },
    },
  }
}
