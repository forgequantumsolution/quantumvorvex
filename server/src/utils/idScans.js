/**
 * Private ID scans (Aadhaar front / back) for a record type.
 *
 * Files are stored under private-uploads/<folder> (local disk or S3, see storage.js),
 * never under the public /uploads URL, and are only streamed to signed-in staff
 * through a controller. The caller owns the Prisma model ({ id, <ownerKey>, side,
 * fileName, mimeType, createdAt }, unique on [ownerKey, side]).
 */
import crypto from 'node:crypto'
import path from 'node:path'
import multer from 'multer'
import { put, read, remove } from './storage.js'

const DOC_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' }
export const SCAN_SIDES = ['front', 'back']

export const scanOut = (d) => ({ id: d.id, side: d.side, mimeType: d.mimeType, createdAt: d.createdAt })

export function idScanStore(folder) {
  const prefix = `private-uploads/${folder}`

  // Files are held in memory until they are written to storage in store().
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 2 },
    fileFilter: (req, file, cb) => (DOC_EXT[file.mimetype]
      ? cb(null, true)
      : cb(new Error('Only JPG, PNG, WebP or PDF files are allowed.'))),
  }).fields(SCAN_SIDES.map((name) => ({ name, maxCount: 1 })))

  const removeFile = (name) => remove(`${prefix}/${path.basename(name)}`)

  return {
    // Middleware: multipart fields "front" / "back"; upload errors become a 400.
    receive: (req, res, next) => upload(req, res, (err) => {
      if (!err) return next()
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 8 MB or smaller.' : err.message
      res.status(400).json({ message, code: 'ERR_UPLOAD' })
    }),
    removeFile,
    // Nothing is written to disk until store(), so there is nothing to clean up here.
    discard: () => {},
    hasFiles: (req) => Object.keys(req.files || {}).length > 0,

    /** Save the uploaded sides on `model`, replacing (and deleting) an earlier scan of that side. */
    async store(model, ownerKey, ownerId, req) {
      const saved = []
      for (const side of SCAN_SIDES) {
        const f = req.files?.[side]?.[0]
        if (!f) continue
        // Random names: nothing about the person in the file name.
        const fileName = `${crypto.randomBytes(16).toString('hex')}${DOC_EXT[f.mimetype]}`
        await put(`${prefix}/${fileName}`, f.buffer, f.mimetype)
        const old = await model.findFirst({ where: { [ownerKey]: ownerId, side } })
        const data = { fileName, mimeType: f.mimetype }
        saved.push(old
          ? await model.update({ where: { id: old.id }, data: { ...data, createdAt: new Date() } })
          : await model.create({ data: { [ownerKey]: ownerId, side, ...data } }))
        if (old) removeFile(old.fileName)
      }
      return saved
    },

    /** Stream one scan; never cached. */
    async send(res, doc) {
      try {
        const buf = await read(`${prefix}/${path.basename(doc.fileName)}`)
        if (!buf) return res.status(404).json({ message: 'Document file is missing.' })
        res.set('Cache-Control', 'private, no-store')
        res.type(doc.mimeType)
        return res.send(buf)
      } catch {
        if (!res.headersSent) res.status(404).json({ message: 'Document file is missing.' })
      }
    },
  }
}
