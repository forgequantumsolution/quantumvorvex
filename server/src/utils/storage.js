/**
 * File storage for uploads (logos, stamps, UPI QR, KYC documents, ID scans).
 *
 * Two drivers, chosen by the STORAGE env var:
 *   - local (default): files live on disk under server/uploads and server/private-uploads.
 *   - s3:              files live in the S3 bucket named by S3_BUCKET.
 *
 * A "key" is the path of a file relative to the server folder, e.g.
 * "uploads/documents/abc.jpg" or "private-uploads/gym/abc.jpg". The same key is used
 * for the local path and for the S3 object name, so migration is a straight copy.
 *
 * Database rows keep the URL form they always had ("/uploads/documents/abc.jpg") or
 * the bare file name for ID scans, so no row has to be rewritten.
 */
import fs from 'node:fs'
import path from 'node:path'
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const ALLOWED_ROOTS = ['uploads/', 'private-uploads/']

/** Validate a key: must sit under an allowed root and must not escape it. */
export function safeKey(key) {
  const k = String(key || '').replace(/^\/+/, '')
  if (!ALLOWED_ROOTS.some((r) => k.startsWith(r)) || k.split('/').includes('..') || path.isAbsolute(k)) {
    throw new Error(`Invalid storage key: ${key}`)
  }
  return k
}

/** '/uploads/documents/a.jpg' -> 'uploads/documents/a.jpg'; anything else -> null. */
export function keyFromUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return null
  try {
    return safeKey(decodeURIComponent(url))
  } catch {
    return null
  }
}

/** Unique, readable file name from an upload: "<sanitised original>-<timestamp><ext>". */
export function uploadName(file) {
  const ext = path.extname(file.originalname || '')
  const safe = path.basename(file.originalname || 'file', ext).replace(/\s+/g, '-')
  return `${safe}-${Date.now()}${ext}`
}

// ── Local disk driver ──────────────────────────────────────────────────────────
const localPath = (key) => path.resolve(safeKey(key))

export const localDriver = {
  name: 'local',
  async put(key, buffer) {
    const p = localPath(key)
    await fs.promises.mkdir(path.dirname(p), { recursive: true })
    await fs.promises.writeFile(p, buffer)
    return key
  },
  async read(key) {
    try {
      return await fs.promises.readFile(localPath(key))
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  },
  async remove(key) {
    await fs.promises.unlink(localPath(key)).catch(() => {})
  },
  // Local files are served by Express static (public) or the controller (private).
  signedUrl: async () => null,
}

// ── S3 driver ──────────────────────────────────────────────────────────────────
// Credentials come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, or from the
// server's IAM role when those are not set. Region and bucket come from env.
let s3Client = null
const s3 = () => {
  if (!s3Client) s3Client = new S3Client({ region: process.env.AWS_REGION })
  return s3Client
}
const bucket = () => {
  if (!process.env.S3_BUCKET) throw new Error('S3_BUCKET is not set.')
  return process.env.S3_BUCKET
}
const notFound = (e) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404

export const s3Driver = {
  name: 's3',
  async put(key, buffer, contentType) {
    await s3().send(new PutObjectCommand({
      Bucket: bucket(),
      Key: safeKey(key),
      Body: buffer,
      ContentType: contentType || 'application/octet-stream',
      ServerSideEncryption: 'AES256',
    }))
    return key
  },
  async read(key) {
    try {
      const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: safeKey(key) }))
      return Buffer.from(await res.Body.transformToByteArray())
    } catch (e) {
      if (notFound(e)) return null
      throw e
    }
  },
  async remove(key) {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: safeKey(key) })).catch(() => {})
  },
  /** Object metadata ({ ContentLength, ETag }) or null when the object is not there. */
  async head(key) {
    try {
      return await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: safeKey(key) }))
    } catch (e) {
      if (notFound(e)) return null
      throw e
    }
  },
  /** Short-lived link to one object. Used for public files (logo, stamp, QR) and KYC documents. */
  signedUrl(key, seconds = Number(process.env.S3_SIGNED_URL_TTL) || 600) {
    return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: safeKey(key) }), { expiresIn: seconds })
  },
}

// ── Active driver ──────────────────────────────────────────────────────────────
export const isS3 = () => (process.env.STORAGE || 'local').toLowerCase() === 's3'
const driver = () => (isS3() ? s3Driver : localDriver)

export const put = (key, buffer, contentType) => driver().put(key, buffer, contentType)
export const read = (key) => driver().read(key)
export const remove = (key) => driver().remove(key)

/**
 * Save one uploaded KYC document (guest or booking) and return its URL, which is what
 * the database stores: "/uploads/documents/<name>".
 */
export async function saveDocument(file) {
  const name = uploadName(file)
  await put(`uploads/documents/${name}`, file.buffer, file.mimetype)
  return `/uploads/documents/${name}`
}
