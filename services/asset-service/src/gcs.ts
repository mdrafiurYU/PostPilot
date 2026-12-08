// Google Cloud Storage client and signed URL helpers
// Uses Application Default Credentials (ADC) — automatic on Cloud Run.

import { Storage } from '@google-cloud/storage'

export const GCS_BUCKET = process.env.GCS_BUCKET ?? 'postpilot-assets'

const storage = new Storage()
const bucket = storage.bucket(GCS_BUCKET)

/** Local/test mode: serve uploads through asset-service instead of GCS. */
function isGcsStubMode(): boolean {
  if (process.env.STUB_GCS === 'false') return false
  return process.env.NODE_ENV !== 'production' || process.env.STUB_GCS === 'true'
}

function stubObjectUrl(gcsKey: string): string {
  const base = process.env.ASSET_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 3001}`
  return `${base}/_stub/gcs/${encodeURIComponent(gcsKey)}`
}

export async function generatePresignedUploadUrl(
  gcsKey: string,
  contentType: string,
  ttlSeconds = 3600
): Promise<string> {
  if (isGcsStubMode()) return stubObjectUrl(gcsKey)

  const file = bucket.file(gcsKey)
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + ttlSeconds * 1000,
    contentType,
  })
  return url
}

export async function deleteGcsObject(gcsKey: string): Promise<void> {
  const file = bucket.file(gcsKey)
  await file.delete({ ignoreNotFound: true })
}

export async function generatePresignedDownloadUrl(
  gcsKey: string,
  ttlSeconds = 3600
): Promise<string> {
  if (isGcsStubMode()) return stubObjectUrl(gcsKey)

  const file = bucket.file(gcsKey)
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: Date.now() + ttlSeconds * 1000,
  })
  return url
}
