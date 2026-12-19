/**
 * Bills and receipts attached to a cash-book entry. Files live in
 * server/private-uploads/expenses, outside the public /uploads folder, and are
 * only streamed to signed-in staff.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import prisma from '../utils/prisma.js'
import logger from '../utils/logger.js'
import { enterProperty } from '../utils/propertyContext.js'

export const MAX_EXPENSE_DOCS = 5
const DOC_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' }

const dir = path.resolve('private-uploads/expenses')
fs.mkdirSync(dir, { recursive: true })

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${DOC_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: MAX_EXPENSE_DOCS },
  fileFilter: (req, file, cb) => (DOC_EXT[file.mimetype]
    ? cb(null, true)
    : cb(new Error('Only JPG, PNG, WebP or PDF files are allowed.'))),
}).array('files', MAX_EXPENSE_DOCS)

// Multer's stream callbacks can drop the property context, so re-enter it.
export const receiveExpenseDocs = (req, res, next) => upload(req, res, (err) => {
  if (!err) return enterProperty(req.propertyId, next)
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 8 MB or smaller.'
    : err.code === 'LIMIT_FILE_COUNT' ? `Attach at most ${MAX_EXPENSE_DOCS} files.` : err.message
  res.status(400).json({ message, code: 'ERR_UPLOAD' })
})

export const expenseDocOut = (d) => ({ id: d.id, name: d.originalName, mimeType: d.mimeType, size: d.size, createdAt: d.createdAt })

const removeFile = (name) => fs.promises.unlink(path.join(dir, path.basename(name))).catch(() => {})
const discard = (req) => (req.files || []).forEach((f) => removeFile(f.filename))
const findExpense = (id) => prisma.expense.findFirst({ where: { id, deletedAt: null }, select: { id: true } })
const findDoc = (req) => prisma.expenseDocument.findFirst({
  where: { id: req.params.docId, expenseId: req.params.id, expense: { deletedAt: null } },
})
const fail = (res, label, e) => {
  logger.error(`${label} failed`, { event: 'EXPENSE', error: e.message })
  res.status(500).json({ message: 'Something went wrong.' })
}

// POST /expenses/:id/documents (multipart "files")
export const uploadExpenseDocuments = async (req, res) => {
  try {
    const files = req.files || []
    if (!files.length) return res.status(400).json({ message: 'No files uploaded.' })
    if (!(await findExpense(req.params.id))) {
      discard(req)
      return res.status(404).json({ message: 'Expense not found.', code: 'ERR_EXPENSE_NOT_FOUND' })
    }
    const existing = await prisma.expenseDocument.count({ where: { expenseId: req.params.id } })
    if (existing + files.length > MAX_EXPENSE_DOCS) {
      discard(req)
      return res.status(400).json({ message: `Attach at most ${MAX_EXPENSE_DOCS} files.`, code: 'ERR_UPLOAD' })
    }
    const docs = []
    for (const f of files) {
      // Browsers send the name as UTF-8; multer reads it as latin1.
      const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 200)
      docs.push(await prisma.expenseDocument.create({
        data: { expenseId: req.params.id, fileName: f.filename, originalName, mimeType: f.mimetype, size: f.size },
      }))
    }
    res.status(201).json({ documents: docs.map(expenseDocOut) })
  } catch (e) { discard(req); fail(res, 'uploadExpenseDocuments', e) }
}

// GET /expenses/:id/documents/:docId
export const getExpenseDocumentFile = async (req, res) => {
  try {
    const d = await findDoc(req)
    if (!d) return res.status(404).json({ message: 'Document not found.' })
    res.set('Cache-Control', 'private, no-store')
    res.type(d.mimeType)
    res.sendFile(path.join(dir, path.basename(d.fileName)), (err) => {
      if (err && !res.headersSent) res.status(404).json({ message: 'Document file is missing.' })
    })
  } catch (e) { fail(res, 'getExpenseDocumentFile', e) }
}

// DELETE /expenses/:id/documents/:docId
export const deleteExpenseDocument = async (req, res) => {
  try {
    const d = await findDoc(req)
    if (!d) return res.status(404).json({ message: 'Document not found.' })
    await prisma.expenseDocument.delete({ where: { id: d.id } })
    await removeFile(d.fileName)
    res.json({ ok: true })
  } catch (e) { fail(res, 'deleteExpenseDocument', e) }
}
