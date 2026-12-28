// @postpilot/contracts — shared zod schemas for API request/response payloads

import { z } from 'zod'

// ─── Shared primitives ────────────────────────────────────────────────────────

export const PlatformSchema = z.enum(['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook'])

export const PostStatusSchema = z.enum([
  'draft',
  'scheduled',
  'publishing',
  'published',
  'failed',
  'cancelled',
])

export const AssetStatusSchema = z.enum([
  'uploading',
  'uploaded',
  'compressing',
  'compressed',
  'adapting',
  'adapted',
  'repurposing',
  'ready',
  'failed',
])

export const AssetMediaTypeSchema = z.enum(['video', 'image'])
export const AssetFormatSchema = z.enum(['mp4', 'mov', 'webm', 'jpeg', 'png', 'gif'])

/** Dates arrive as ISO strings over JSON, but stay Date objects in-process. */
const DateLikeSchema = z.union([z.string(), z.date()])
const NullableNumberSchema = z.number().nullable()

// ─── Auth ────────────────────────────────────────────────────────────────────

export const SignupRequestSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().nullish(),
})
export type SignupRequest = z.infer<typeof SignupRequestSchema>

export const LoginRequestSchema = z.object({
  email: z.string().min(1, 'Email and password are required'),
  password: z.string().min(1, 'Email and password are required'),
})
export type LoginRequest = z.infer<typeof LoginRequestSchema>

export const UserProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  avatar_url: z.string().nullable().optional(),
  email_verified: z.boolean(),
  email_verified_at: DateLikeSchema.nullable().optional(),
  created_at: DateLikeSchema,
  updated_at: DateLikeSchema,
})
export type UserProfile = z.infer<typeof UserProfileSchema>

export const AuthResponseSchema = z.object({ user: UserProfileSchema })
export type AuthResponse = z.infer<typeof AuthResponseSchema>

export const PasswordResetRequestSchema = z.object({
  email: z.string().email('Invalid email format'),
})
export type PasswordResetRequest = z.infer<typeof PasswordResetRequestSchema>

export const PasswordResetConfirmSchema = z.object({
  token: z.string().min(1),
  new_password: z.string().min(6, 'Password must be at least 6 characters'),
})
export type PasswordResetConfirm = z.infer<typeof PasswordResetConfirmSchema>

export const ChangePasswordRequestSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(6, 'Password must be at least 6 characters'),
})
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>

export const EmailChangeRequestSchema = z.object({
  new_email: z.string().email('Invalid email format'),
  current_password: z.string().min(1),
})
export type EmailChangeRequest = z.infer<typeof EmailChangeRequestSchema>

export const MessageResponseSchema = z.object({ message: z.string() })
export type MessageResponse = z.infer<typeof MessageResponseSchema>

export const VerifyEmailResponseSchema = z.object({ verified: z.boolean() })
export type VerifyEmailResponse = z.infer<typeof VerifyEmailResponseSchema>

// ─── Assets ──────────────────────────────────────────────────────────────────

export const AssetSchema = z.object({
  id: z.string(),
  creator_id: z.string(),
  filename: z.string(),
  media_type: AssetMediaTypeSchema,
  format: AssetFormatSchema,
  file_size_bytes: z.number(),
  duration_seconds: z.number().nullish(),
  s3_key: z.string(),
  status: AssetStatusSchema,
  failure_reason: z.string().nullish(),
  created_at: DateLikeSchema,
  updated_at: DateLikeSchema,
})
export type Asset = z.infer<typeof AssetSchema>

export const CreateAssetRequestSchema = z.object({
  filename: z.string().min(1),
  file_size_bytes: z.number().positive(),
  creator_id: z.string().min(1),
})
export type CreateAssetRequest = z.infer<typeof CreateAssetRequestSchema>

export const CreateAssetResponseSchema = z.object({
  asset: AssetSchema,
  uploadUrl: z.string(),
})
export type CreateAssetResponse = z.infer<typeof CreateAssetResponseSchema>

export const AssetPageSchema = z.object({
  assets: z.array(AssetSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
})
export type AssetPage = z.infer<typeof AssetPageSchema>

// ─── Posts ───────────────────────────────────────────────────────────────────

export const ChannelSchema = z.object({
  id: z.string(),
  creator_id: z.string(),
  platform: PlatformSchema,
  platform_user_id: z.string(),
  platform_username: z.string(),
  token_vault_key: z.string(),
  token_expires_at: DateLikeSchema,
  status: z.enum(['active', 'token_expired', 'disconnected']),
  post_count: z.number(),
  created_at: DateLikeSchema,
  updated_at: DateLikeSchema,
})
export type Channel = z.infer<typeof ChannelSchema>

export const PostSchema = z.object({
  id: z.string(),
  creator_id: z.string(),
  channel_id: z.string(),
  channel: ChannelSchema.optional(),
  asset_id: z.string().nullish(),
  clip_id: z.string().nullish(),
  caption_id: z.string().nullish(),
  caption: z.string().nullish(),
  batch_id: z.string().nullish(),
  scheduled_at: DateLikeSchema,
  published_at: DateLikeSchema.nullish(),
  platform_post_id: z.string().nullish(),
  status: PostStatusSchema,
  retry_count: z.number(),
  next_retry_at: DateLikeSchema.nullish(),
  last_error: z.string().nullish(),
  created_at: DateLikeSchema,
  updated_at: DateLikeSchema,
})
export type Post = z.infer<typeof PostSchema>

export const PostListSchema = z.array(PostSchema)

export const CreatePostRequestSchema = z.object({
  creator_id: z.string().min(1).optional(),
  channel_id: z.string().min(1),
  scheduled_at: DateLikeSchema,
  asset_id: z.string().optional(),
  clip_id: z.string().optional(),
  caption_id: z.string().optional(),
  caption: z.string().optional(),
  batch_id: z.string().optional(),
})
export type CreatePostRequest = z.infer<typeof CreatePostRequestSchema>

// ─── Notifications ──────────────────────────────────────────────────────────

export const NotificationChannelSchema = z.enum(['in_app', 'push', 'email'])

/** Notification row as returned by notification-service. */
export const ServiceNotificationSchema = z.object({
  id: z.string(),
  creator_id: z.string(),
  type: z.string(),
  channel: NotificationChannelSchema,
  title: z.string(),
  body: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  read: z.boolean(),
  created_at: DateLikeSchema,
})
export type ServiceNotification = z.infer<typeof ServiceNotificationSchema>

export const ServiceNotificationListSchema = z.array(ServiceNotificationSchema)

export const NotificationPreferencesSchema = z.object({
  creator_id: z.string(),
  in_app: z.boolean(),
  push: z.boolean(),
  email: z.boolean(),
  muted_types: z.array(z.string()),
})
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>

export const UpdateNotificationPreferencesSchema = z.object({
  creator_id: z.string().optional(),
  in_app: z.boolean().optional(),
  push: z.boolean().optional(),
  email: z.boolean().optional(),
  muted_types: z.array(z.string()).optional(),
})
export type UpdateNotificationPreferences = z.infer<typeof UpdateNotificationPreferencesSchema>

export const MarkAllReadResponseSchema = z.object({ updated: z.number() })
export type MarkAllReadResponse = z.infer<typeof MarkAllReadResponseSchema>

// ─── Analytics ──────────────────────────────────────────────────────────────

export const AnalyticsAggregateSchema = z.object({
  total_views: NullableNumberSchema,
  total_likes: NullableNumberSchema,
  total_comments: NullableNumberSchema,
  total_shares: NullableNumberSchema,
  avg_watch_time_seconds: NullableNumberSchema,
  avg_engagement_rate: NullableNumberSchema,
})
export type AnalyticsAggregate = z.infer<typeof AnalyticsAggregateSchema>

export const DashboardSeriesPointSchema = z.object({
  date: z.string(),
  views: NullableNumberSchema,
  likes: NullableNumberSchema,
  comments: NullableNumberSchema,
  shares: NullableNumberSchema,
  engagement_rate: NullableNumberSchema,
})
export type DashboardSeriesPoint = z.infer<typeof DashboardSeriesPointSchema>

export const PlatformMetricsSummarySchema = z.object({
  platform: PlatformSchema,
  views: NullableNumberSchema,
  likes: NullableNumberSchema,
  comments: NullableNumberSchema,
  shares: NullableNumberSchema,
  watch_time_seconds: NullableNumberSchema,
  engagement_rate: NullableNumberSchema,
})
export type PlatformMetricsSummary = z.infer<typeof PlatformMetricsSummarySchema>

/** GET /analytics/dashboard response from analytics-engine. */
export const AnalyticsDashboardResponseSchema = z.object({
  creator_id: z.string(),
  range_days: z.number(),
  since: z.string(),
  post_count: z.number(),
  metrics_count: z.number(),
  aggregate: AnalyticsAggregateSchema,
  series: z.array(DashboardSeriesPointSchema).optional(),
  by_platform: z.array(PlatformMetricsSummarySchema).optional(),
})
export type AnalyticsDashboardResponse = z.infer<typeof AnalyticsDashboardResponseSchema>

// ─── Composer AI rewrite ─────────────────────────────────────────────────────

export const ComposerRewriteModeSchema = z.enum([
  'improve',
  'shorten',
  'punchier',
  'professional',
  'hashtags',
])
export type ComposerRewriteMode = z.infer<typeof ComposerRewriteModeSchema>

export const ComposerRewriteRequestSchema = z.object({
  caption: z.string().min(1).max(8000),
  platform: PlatformSchema,
  mode: ComposerRewriteModeSchema.optional(),
  instruction: z.string().max(200).optional(),
})
export type ComposerRewriteRequest = z.infer<typeof ComposerRewriteRequestSchema>

export const ComposerRewriteResponseSchema = z.object({
  caption: z.string(),
  model: z.string().optional(),
})
export type ComposerRewriteResponse = z.infer<typeof ComposerRewriteResponseSchema>
