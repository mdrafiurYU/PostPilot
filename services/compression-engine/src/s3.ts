import { createLogger } from '@postpilot/logger'
import { Storage } from '@google-cloud/storage'
import { mkdir } from 'fs/promises'
import { dirname } from 'path'

const logger = createLogger('compression-engine')

// GCS storage helpers for the Compression Engine (ADC in Cloud Run; stub in dev/test)

function isGcsStubMode(): boolean {
  if (process.env.STUB_GCS === 'false') return false
  return process.env.NODE_ENV !== 'production' || process.env.STUB_GCS === 'true'
}

function getBucketName(): string {
  return process.env.GCS_BUCKET ?? 'postpilot-assets'
}

let storageClient: Storage | null = null
function getStorage(): Storage {
  if (!storageClient) {
    storageClient = new Storage()
  }
  return storageClient
}

/**
 * Upload a local file to GCS and return the GCS key.
 */
export async function uploadToS3(localPath: string, s3Key: string): Promise<string> {
  const bucket = getBucketName()
  logger.info(`[gcs] uploading ${localPath} → gs://${bucket}/${s3Key}`)

  if (isGcsStubMode()) {
    return s3Key
  }

  await getStorage().bucket(bucket).upload(localPath, { destination: s3Key })
  return s3Key
}

/**
 * Upload a string (manifest content) to GCS and return the GCS key.
 */
export async function uploadStringToS3(content: string, s3Key: string): Promise<string> {
  const bucket = getBucketName()
  logger.info(`[gcs] uploading manifest → gs://${bucket}/${s3Key} (${content.length} bytes)`)

  if (isGcsStubMode()) {
    return s3Key
  }

  await getStorage().bucket(bucket).file(s3Key).save(content, {
    contentType: 'application/vnd.apple.mpegurl',
  })
  return s3Key
}

/**
 * Download an object from GCS to a local file path.
 */
export async function downloadFromS3(s3Key: string, localPath: string): Promise<string> {
  const bucket = getBucketName()
  logger.info(`[gcs] downloading gs://${bucket}/${s3Key} → ${localPath}`)

  if (isGcsStubMode()) {
    return localPath
  }

  await mkdir(dirname(localPath), { recursive: true })
  await getStorage().bucket(bucket).file(s3Key).download({ destination: localPath })
  return localPath
}

