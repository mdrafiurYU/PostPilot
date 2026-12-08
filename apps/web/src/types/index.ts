// Re-export all shared types from the backend package — single source of truth.
// Frontend-specific types are defined below.
export type {
  Platform,
  UserProfile,
  AssetStatus,
  PostStatus,
  Asset,
  Rendition,
  Adaptation,
  Caption,
  Clip,
  Channel,
  Post,
  Batch,
  PostMetrics,
  InsightFactor,
  Insight,
  HashtagSuggestion,
  PerformancePrediction,
  NotificationType,
  NotificationResourceType,
  NotificationMessage,
  AnalyticsRange,
  DashboardMetrics,
  DashboardSeriesPoint,
  PlatformMetricsSummary,
  TimingSlot,
  TrendItem,
} from '@postpilot/types'

// ─── Frontend-only types ──────────────────────────────────────────────────────

export interface UploadState {
  file: File
  progress: number // 0–100
  assetId?: string
  error?: string
}
