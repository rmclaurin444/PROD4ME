import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getAppUrl } from './app-url.ts'
import { MAX_IMPORT_SOURCE_BYTES } from './youtube/limits.ts'

// ─── Cloudflare R2 — the only storage backend (S3-compatible) ─────────────────
// SERVER-ONLY module: the S3 client holds the R2 credentials, so this file
// must never be imported by a client component ("use client") — secrets would
// ship to the browser. All uploads go browser → presigned URL → R2 directly;
// the server only signs, verifies and deletes.
//
// R2 always uses HTTPS, path-style URLs and the region string "auto".

// R2_ENDPOINT may be given as a bare host or a full URL — strip the scheme
// and any path. Explicit http:// (local MinIO) is preserved; otherwise https.
const rawEndpoint = (process.env.R2_ENDPOINT ?? '').trim()
const endpointProtocol = rawEndpoint.startsWith('http://') ? 'http' : 'https'
const endPoint = rawEndpoint.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
const region = process.env.R2_REGION || 'auto'
// MEDIA_PROXY=1: images are served through the /api/media redirect route
// instead of direct bucket URLs (for deployments whose public bucket has no
// public host).
const mediaProxy = process.env.MEDIA_PROXY === '1'

let client: S3Client | null = null

function getClient(): S3Client {
  if (!client) {
    if (!endPoint || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      throw new Error(
        'R2 storage is not configured — set R2_ENDPOINT, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY (see .env.example)'
      )
    }
    client = new S3Client({
      region,
      endpoint: `${endpointProtocol}://${endPoint}`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
      forcePathStyle: true,
    })
  }
  return client
}

// Private bucket for beat audio (served only through presigned URLs).
export const BUCKET_AUDIO = process.env.R2_PRIVATE_BUCKET ?? ''
// Public bucket for artwork, avatars, banners and playlist covers.
export const BUCKET_ARTWORK = process.env.R2_PUBLIC_BUCKET ?? ''

/** Cleaned base of R2_PUBLIC_URL (or the account endpoint as a fallback). */
function publicBase(): string {
  const raw = process.env.R2_PUBLIC_URL?.trim()
  if (raw) {
    const trimmed = raw.replace(/\/+$/, '')
    if (trimmed) {
      return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    }
  }
  return `${endpointProtocol}://${endPoint}/${BUCKET_ARTWORK}`
}

export const AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aiff',
  'audio/x-aiff',
  'audio/flac',
  'audio/x-flac',
]

export const ARTWORK_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]

/** Per-kind upload rules enforced by POST /api/uploads/sign. */
interface UploadRule {
  bucket: string
  prefix: string
  mimes: string[]
  maxBytes: number
  producersOnly: boolean
}

export type UploadKind = 'audio' | 'artwork' | 'avatar' | 'banner' | 'import-source'

export const UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  audio: {
    get bucket() { return BUCKET_AUDIO },
    prefix: 'audio',
    mimes: ['audio/mpeg', 'audio/wav', 'audio/x-wav'],
    maxBytes: 100 * 1024 * 1024,
    producersOnly: true,
  },
  artwork: {
    get bucket() { return BUCKET_ARTWORK },
    prefix: 'artwork',
    mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
    maxBytes: 25 * 1024 * 1024,
    producersOnly: false,
  },
  avatar: {
    get bucket() { return BUCKET_ARTWORK },
    prefix: 'avatars',
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 5 * 1024 * 1024,
    producersOnly: false,
  },
  banner: {
    get bucket() { return BUCKET_ARTWORK },
    prefix: 'banners',
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 5 * 1024 * 1024,
    producersOnly: false,
  },
  'import-source': {
    get bucket() { return BUCKET_AUDIO },
    prefix: 'imports',
    mimes: ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'video/mp4'],
    maxBytes: MAX_IMPORT_SOURCE_BYTES,
    producersOnly: true,
  },
}

export const MAX_AUDIO_BYTES = UPLOAD_RULES.audio.maxBytes
export const MAX_ARTWORK_BYTES = UPLOAD_RULES.artwork.maxBytes
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
export const MAX_IMAGE_BYTES = UPLOAD_RULES.avatar.maxBytes

export function buildKey(kind: string, userId: string, ext: string) {
  const safeExt = ext.replace(/^\./, '').toLowerCase() || 'bin'
  const id = crypto.randomUUID()
  if (kind === 'avatars' || kind === 'banners') return `${kind}/${userId}/${id}.${safeExt}`
  return `${kind}/${userId}/${id}.${safeExt}`
}

/** Key prefixes the /api/media route may serve (public bucket only). */
export const MEDIA_KEY_PREFIXES = ['artwork/', 'avatars/', 'banners/'] as const

export function isMediaKey(key: string): boolean {
  return (
    MEDIA_KEY_PREFIXES.some(prefix => key.startsWith(prefix)) &&
    !key.includes('..') &&
    !key.includes('//') &&
    !key.includes('\\')
  )
}

/** True when a key was minted by buildKey for this user and kind prefix
 *  (`audio/{userId}/…`). Save routes use it to reject keys that point at
 *  another user's objects. */
export function keyBelongsTo(key: string, prefix: string, userId: string): boolean {
  return (
    key.startsWith(`${prefix}/${userId}/`) &&
    !key.includes('..') &&
    !key.includes('//') &&
    !key.includes('\\')
  )
}

/**
 * Browser-facing URL for a public image (artwork, avatars, banners, playlist
 * covers). Every caller goes through here.
 *  - MEDIA_PROXY=1: `${APP_URL}/api/media/<key>`, which 302-redirects to a
 *    short-lived presigned GET (for deployments whose public bucket has no
 *    public host).
 *  - otherwise: R2_PUBLIC_URL — the custom domain bound to the public bucket
 *    (keys are served at the root of the domain), or the account endpoint as
 *    a fallback.
 */
export function getPublicUrl(key: string): string {
  if (mediaProxy) {
    const encoded = key.split('/').map(encodeURIComponent).join('/')
    return `${getAppUrl()}/api/media/${encoded}`
  }
  return `${publicBase()}/${key}`
}

/** Legacy alias — callers pass the (public) bucket plus the key. */
export function publicUrl(_bucket: string, key: string): string {
  return getPublicUrl(key)
}

/** Presigned PUT for a direct browser upload. The browser PUTs the file to
 *  this URL within 10 minutes. Size and MIME are validated in the sign route
 *  (a presigned PUT cannot itself bound the body size). */
export async function getUploadUrl(options: {
  bucket: string
  key: string
  contentType?: string
  /** Validated by the caller (POST /api/uploads/sign); documented, not encoded in the URL. */
  maxBytes?: number
}): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: options.bucket,
    Key: options.key,
    ContentType: options.contentType,
  })
  return getSignedUrl(getClient(), command, { expiresIn: 600 })
}

/** Presigned GET for a private object (beat audio). Feed playback uses 3600s;
 *  downloads use shorter expiries. */
export async function getPrivateUrl(
  key: string,
  expiresInSeconds = 3600,
  bucket: string = BUCKET_AUDIO
): Promise<string> {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key })
  return getSignedUrl(getClient(), command, { expiresIn: expiresInSeconds })
}

/** Legacy alias with the old argument order. */
export async function presignDownload(bucket: string, key: string, expirySeconds = 3600) {
  return getPrivateUrl(key, expirySeconds, bucket)
}

/** Presigned GET that forces a browser download with a friendly filename. */
export async function presignAttachmentDownload(
  bucket: string,
  key: string,
  expirySeconds = 300,
  filename: string
) {
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${filename}"`,
  })
  return getSignedUrl(getClient(), command, { expiresIn: expirySeconds })
}

/** Legacy alias (15-minute expiry kept for existing callers). */
export async function presignUpload(bucket: string, key: string, expirySeconds = 900) {
  const command = new PutObjectCommand({ Bucket: bucket, Key: key })
  return getSignedUrl(getClient(), command, { expiresIn: expirySeconds })
}

/** Server-side direct upload (dev seeding tools); browsers use presigned PUTs. */
export async function putObject(bucket: string, key: string, body: Buffer, contentType: string) {
  return getClient().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }))
}

/** Server-side copy within a bucket — no bytes flow through Node. */
export async function copyObject(bucket: string, targetKey: string, sourceKey: string) {
  return getClient().send(
    new CopyObjectCommand({ Bucket: bucket, Key: targetKey, CopySource: `/${bucket}/${sourceKey}` })
  )
}

/** Lists object keys+sizes under a prefix (dev audio pool). */
export async function listObjectEntries(
  bucket: string,
  prefix: string
): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = []
  let token: string | undefined
  do {
    const res = await getClient().send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token })
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key) out.push({ key: obj.Key, size: obj.Size ?? 0 })
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)
  return out
}

export async function deleteObject(options: { bucket: string; key: string }) {
  return getClient().send(new DeleteObjectCommand({ Bucket: options.bucket, Key: options.key }))
}

/** HeadObject metadata — used to check a staged upload's size/type. */
export async function headObject(
  bucket: string,
  key: string,
): Promise<{ size: number; contentType: string } | null> {
  try {
    const res = await getClient().send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return {
      size: res.ContentLength ?? 0,
      contentType: res.ContentType ?? '',
    }
  } catch {
    return null
  }
}

/** Download a private object into memory (worker fallback extraction). */
export async function getObjectBuffer(bucket: string, key: string): Promise<Buffer> {
  const res = await getClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!res.Body) throw new Error('Object body is empty')
  const bytes = await res.Body.transformToByteArray()
  return Buffer.from(bytes)
}

/** HeadObject — used to verify an uploaded object exists before saving its key. */
export async function objectExists(bucket: string, key: string): Promise<boolean> {
  try {
    await getClient().send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}

export function extensionFromMime(mime: string) {
  const map: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/aiff': 'aiff',
    'audio/flac': 'flac',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  }
  return map[mime.toLowerCase()] ?? 'bin'
}
