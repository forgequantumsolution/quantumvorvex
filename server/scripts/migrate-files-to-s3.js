/**
 * Copy existing uploaded files from this server's disk into the S3 bucket.
 *
 *   node scripts/migrate-files-to-s3.js            dry run: lists what would be copied, touches nothing
 *   node scripts/migrate-files-to-s3.js --apply    copies each file, then checks it in S3
 *
 * Which files: only files the database points to (logo, stamp, UPI QR, KYC documents,
 * booking documents, visitor and gym ID scans). Orphan files on disk are reported, not copied.
 *
 * Safety:
 *   - Local files are never deleted or changed.
 *   - Database rows are not changed: S3 keys match the old paths, so URLs still work once STORAGE=s3.
 *   - Re-running is safe: files already in S3 with the same size and checksum are skipped.
 *   - Each copy is verified: S3 size must equal the local size, and S3 ETag must equal the local MD5
 *     (valid for single-part uploads with SSE-S3 encryption, which is what this code uses).
 *
 * Needs S3_BUCKET, AWS_REGION and AWS credentials (env vars or IAM role) in server/.env.
 * Writes a JSON report to server/backups/migration-<timestamp>.json.
 */
import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import prisma from '../src/utils/prisma.js'
import { runUnscoped } from '../src/utils/propertyContext.js'
import { s3Driver, keyFromUrl } from '../src/utils/storage.js'

const APPLY = process.argv.includes('--apply')
const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.pdf': 'application/pdf',
}

/** Every file key the database refers to, mapped to where it was found. */
async function collectKeys() {
  const keys = new Map()
  const add = (key, where) => {
    if (key && !keys.has(key)) keys.set(key, where)
  }
  const addUrl = (url, where) => add(keyFromUrl(url), where)

  return runUnscoped(async () => {
    for (const h of await prisma.hotel.findMany({ select: { id: true, logoUrl: true, stampUrl: true, upiQrUrl: true, branding: true } })) {
      addUrl(h.logoUrl, `hotel:${h.id}:logoUrl`)
      addUrl(h.stampUrl, `hotel:${h.id}:stampUrl`)
      addUrl(h.upiQrUrl, `hotel:${h.id}:upiQrUrl`)
      try { addUrl(JSON.parse(h.branding || '{}').logoUrl, `hotel:${h.id}:branding.logoUrl`) } catch { /* not JSON */ }
    }
    for (const d of await prisma.document.findMany({ select: { id: true, url: true } })) addUrl(d.url, `document:${d.id}`)
    for (const d of await prisma.bookingDocument.findMany({ select: { id: true, url: true } })) addUrl(d.url, `bookingDocument:${d.id}`)
    for (const d of await prisma.visitorDocument.findMany({ select: { id: true, fileName: true } })) add(`private-uploads/visitors/${path.basename(d.fileName)}`, `visitorDocument:${d.id}`)
    for (const d of await prisma.gymMemberDocument.findMany({ select: { id: true, fileName: true } })) add(`private-uploads/gym/${path.basename(d.fileName)}`, `gymMemberDocument:${d.id}`)
    return keys
  })
}

const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex')

async function main() {
  const startedAt = new Date()
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — bucket: ${process.env.S3_BUCKET || '(S3_BUCKET not set)'}\n`)

  const keys = await collectKeys()
  console.log(`Database refers to ${keys.size} file(s).\n`)

  const items = []
  for (const [key, where] of keys) {
    const local = path.resolve(key)
    const item = { key, where, status: null }
    items.push(item)

    if (!fs.existsSync(local)) {
      item.status = 'MISSING_LOCAL'
      continue
    }
    const buf = await fs.promises.readFile(local)
    const sum = md5(buf)
    item.bytes = buf.length

    if (!APPLY) {
      item.status = 'would-copy'
      continue
    }

    try {
      let head = await s3Driver.head(key)
      if (head && head.ContentLength === buf.length && head.ETag?.replace(/"/g, '') === sum) {
        item.status = 'already-in-s3'
      } else {
        await s3Driver.put(key, buf, MIME[path.extname(key).toLowerCase()] || 'application/octet-stream')
        head = await s3Driver.head(key)
        const ok = head && head.ContentLength === buf.length && head.ETag?.replace(/"/g, '') === sum
        item.status = ok ? 'copied-verified' : 'VERIFY_FAILED'
      }
    } catch (e) {
      item.status = 'ERROR'
      item.error = e.message
    }
  }

  // Files on disk that nothing in the database points to (reported only).
  const orphans = []
  for (const dir of ['uploads/documents', 'uploads', 'private-uploads/visitors', 'private-uploads/gym']) {
    const abs = path.resolve(dir)
    if (!fs.existsSync(abs)) continue
    for (const name of fs.readdirSync(abs)) {
      const full = path.join(abs, name)
      if (!fs.statSync(full).isFile()) continue
      const key = `${dir}/${name}`
      if (!keys.has(key)) orphans.push(key)
    }
  }

  const counts = items.reduce((acc, i) => ({ ...acc, [i.status]: (acc[i.status] || 0) + 1 }), {})
  const problems = items.filter((i) => ['MISSING_LOCAL', 'VERIFY_FAILED', 'ERROR'].includes(i.status))

  console.log('Result:', counts)
  console.log(`Files on disk not referenced by the database: ${orphans.length}`)
  for (const p of problems) console.log(`  PROBLEM ${p.status}: ${p.key} (${p.where}) ${p.error || ''}`)

  fs.mkdirSync(path.resolve('backups'), { recursive: true })
  const reportPath = path.resolve('backups', `migration-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`)
  fs.writeFileSync(reportPath, JSON.stringify({ mode: APPLY ? 'apply' : 'dry-run', startedAt, counts, items, orphans }, null, 2))
  console.log(`\nReport: ${reportPath}`)

  if (!APPLY) console.log('\nNothing was copied. Run again with --apply to copy.')
  process.exitCode = problems.length ? 1 : 0
}

main()
  .catch((e) => {
    console.error('Migration failed:', e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
