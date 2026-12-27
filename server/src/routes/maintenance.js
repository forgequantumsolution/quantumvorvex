import express from 'express'
import { verifyToken, requirePermission } from '../middleware/auth.js'
import { validate, schemas } from '../middleware/validate.js'
import {
  getRequests,
  createRequest,
  updateRequest,
  addNote,
  deleteRequest,
  getSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  completeSchedule,
  ticketFromSchedule,
  getMeta,
  getPublicRoom,
  createGuestRequest,
} from '../controllers/maintenanceController.js'

const router = express.Router()

// ── Public guest QR endpoints (NO auth) — must precede verifyToken ────────────
router.get('/public/room', getPublicRoom)
router.post('/public', validate(schemas.createGuestMaintenanceRequest), createGuestRequest)

router.use(verifyToken, requirePermission('maintenance'))

// Preventive-maintenance schedule (static paths before /:id)
router.get('/schedule',  getSchedules)
router.post('/schedule', validate(schemas.createMaintenanceSchedule), createSchedule)
router.put('/schedule/:id',    validate(schemas.updateMaintenanceSchedule), updateSchedule)
router.delete('/schedule/:id', deleteSchedule)
router.post('/schedule/:id/done',   validate(schemas.completeMaintenanceSchedule), completeSchedule)
router.post('/schedule/:id/ticket', ticketFromSchedule)
router.get('/meta', getMeta)

router.get('/',           getRequests)
router.post('/',          validate(schemas.createMaintenanceRequest), createRequest)
router.put('/:id',        validate(schemas.updateMaintenanceRequest), updateRequest)
router.post('/:id/notes', validate(schemas.addMaintenanceNote), addNote)
router.delete('/:id',     deleteRequest)

export default router
