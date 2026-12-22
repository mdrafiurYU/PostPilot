import { createLogger } from '@postpilot/logger'
const logger = createLogger('repurposing-engine')

// Speech-to-text transcription module for the Repurposing Engine
// Uses the OpenRouter speech-to-text API for audio transcription

import { uploadStringToS3, downloadBufferFromS3 } from './s3.js'

export interface TranscriptionSegment {
  start: number
  end: number
  text: string
}

export interface TranscriptionResult {
  text: string
  segments: TranscriptionSegment[]
  language: string
}

/** Whisper API verbose_json response shape */
interface WhisperVerboseResponse {
  text: string
  language: string
  segments: Array<{
    id: number
    start: number
    end: number
    text: string
  }>
  usage?: {
    seconds?: number
    cost?: number
  }
}

const MAX_MULTIPART_BYTES = 25 * 1024 * 1024
const MAX_INLINE_BYTES = 100 * 1024 * 1024
const STT_TIMEOUT_MS = 60_000

function stubTranscription(): TranscriptionResult {
  return {
    text: 'This is a stub transcription for testing purposes.',
    segments: [
      { start: 0, end: 2.5, text: 'This is a stub' },
      { start: 2.5, end: 5.0, text: 'transcription for testing purposes.' },
    ],
    language: 'en',
  }
}

async function requestTranscription(apiKey: string, audioBuffer: Buffer): Promise<Response> {
  const model = process.env.OPENROUTER_STT_MODEL ?? 'openai/whisper-1'
  const baseUrl = (process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
    /\/$/,
    '',
  )
  const url = `${baseUrl}/audio/transcriptions`
  const signal = AbortSignal.timeout(STT_TIMEOUT_MS)

  if (audioBuffer.length > MAX_INLINE_BYTES) {
    throw new Error(
      `Audio is too large to transcribe (${Math.round(
        audioBuffer.length / 1024 / 1024,
      )} MB). Split the source into shorter clips first.`,
    )
  }

  if (audioBuffer.length <= MAX_MULTIPART_BYTES) {
    const formData = new FormData()
    formData.append(
      'file',
      new Blob([new Uint8Array(audioBuffer)], { type: 'audio/mp4' }),
      'audio.mp4',
    )
    formData.append('model', model)
    formData.append('response_format', 'verbose_json')
    formData.append('language', 'en')

    return fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: formData,
      signal,
    })
  }

  // Past the multipart cap OpenRouter accepts base64 JSON for OpenAI models.
  return fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input_audio: { data: audioBuffer.toString('base64'), format: 'm4a' },
      response_format: 'verbose_json',
      language: 'en',
    }),
    signal,
  })
}

/**
 * Transcribe audio from an S3 asset using the OpenRouter speech-to-text API.
 * Falls back to a stub when OPENROUTER_API_KEY is not set (for testing).
 */
export async function transcribeAudio(
  assetS3Key: string,
  assetId: string
): Promise<TranscriptionResult> {
  const apiKey = process.env.OPENROUTER_API_KEY

  if (!apiKey) {
    logger.info(`[transcription] OPENROUTER_API_KEY not set — returning stub transcription for asset ${assetId}`)
    return stubTranscription()
  }

  logger.info(`[transcription] transcribing asset ${assetId} via OpenRouter speech-to-text API`)

  const audioBuffer = await downloadBufferFromS3(assetS3Key)
  const response = await requestTranscription(apiKey, audioBuffer)

  // A free key without credits should not fail the whole asset pipeline.
  if (response.status === 402 || response.status === 429) {
    logger.warn(
      { status: response.status },
      '[transcription] OpenRouter unavailable (credits or rate limit) — returning stub transcription',
    )
    return stubTranscription()
  }

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`OpenRouter transcription API error ${response.status}: ${errorText}`)
  }

  const data = (await response.json()) as WhisperVerboseResponse

  if (data.usage?.cost != null) {
    logger.info(
      { cost: data.usage.cost, seconds: data.usage.seconds },
      '[transcription] OpenRouter usage',
    )
  }

  return {
    text: data.text,
    language: data.language,
    segments: data.segments.map((seg) => ({
      start: seg.start,
      end: seg.end,
      text: seg.text.trim(),
    })),
  }
}

/**
 * Convert a TranscriptionResult to SRT or VTT subtitle format string.
 */
export function generateSubtitleFile(
  transcription: TranscriptionResult,
  format: 'srt' | 'vtt'
): string {
  if (format === 'vtt') {
    return generateVTT(transcription)
  }
  return generateSRT(transcription)
}

function formatTimeSRT(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.round((seconds % 1) * 1000)
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(ms)}`
}

function formatTimeVTT(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const ms = Math.round((seconds % 1) * 1000)
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad3(n: number): string {
  return String(n).padStart(3, '0')
}

function generateSRT(transcription: TranscriptionResult): string {
  const lines: string[] = []
  transcription.segments.forEach((seg, index) => {
    lines.push(String(index + 1))
    lines.push(`${formatTimeSRT(seg.start)} --> ${formatTimeSRT(seg.end)}`)
    lines.push(seg.text)
    lines.push('')
  })
  return lines.join('\n')
}

function generateVTT(transcription: TranscriptionResult): string {
  const lines: string[] = ['WEBVTT', '']
  transcription.segments.forEach((seg, index) => {
    lines.push(String(index + 1))
    lines.push(`${formatTimeVTT(seg.start)} --> ${formatTimeVTT(seg.end)}`)
    lines.push(seg.text)
    lines.push('')
  })
  return lines.join('\n')
}

/**
 * Upload a subtitle file to S3 and return the S3 key.
 */
export async function uploadSubtitles(
  content: string,
  assetId: string,
  format: 'srt' | 'vtt'
): Promise<string> {
  const s3Key = `subtitles/${assetId}/subtitles.${format}`
  logger.info(`[transcription] uploading ${format.toUpperCase()} subtitles for asset ${assetId}`)
  return uploadStringToS3(content, s3Key)
}
