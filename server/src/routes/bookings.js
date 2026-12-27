import express from 'express'
import {
  shareBookingInvoiceLink,
  getBookings,
  getBookingStats,
  getBooking,
  createBooking,
  createBookingGroup,
  getBedAvailability,
  getRoomAvailability,
  getRoomChangeOptions,
  changeBookingRoom,
  getRentAccount,
  collectRent,
  refundBooking,
  updateBooking,
  confirmBooking,
  checkInBooking,
  checkOutBooking,
  cancelBooking,
  payCancelRefund,
  noShowBooking,
  deleteBooking,
  uploadBookingDocuments,
  reuseBookingDocuments,
  addPaymentNote,
  getBookingInvoice,
  getNextInvoiceNo,
  lookupGuestByPhone,
  updateInvoiceNo,
  uploadDocs,
} from '../controllers/bookingsController.js'
import { verifyToken, requirePermission } from '../middleware/auth.js'
import { validate, schemas } from '../middleware/validate.js'

const router = express.Router()

router.use(verifyToken, requirePermission('bookings'))

router.get('/',      getBookings)
router.get('/stats', getBookingStats)
// Next auto invoice serial (preview for the create-booking form). Must precede /:id.
router.get('/next-invoice-no', getNextInvoiceNo)
// Returning-guest lookup by phone (create-booking form). Must precede /:id.
router.get('/guest-lookup', lookupGuestByPhone)
// Per-bed availability of a room let by bed (PG bed picker). Must precede /:id.
router.get('/bed-availability', getBedAvailability)
// Which rooms are free for a date range (room picker). Must precede /:id.
router.get('/room-availability', getRoomAvailability)
router.get('/:id',   getBooking)

// Tax invoice (HTML, print-ready) generated from a completed booking
router.get('/:id/invoice', getBookingInvoice)
// Signed guest link to that invoice (sent on WhatsApp)
router.get('/:id/share-link', shareBookingInvoiceLink)
// Override the tax-invoice serial number for a booking
router.patch('/:id/invoice-no', updateInvoiceNo)
router.post('/',   validate(schemas.createBooking), createBooking)
// Several occupants into one room let by bed — one booking per bed, linked by groupId.
router.post('/group', validate(schemas.createBookingGroup), createBookingGroup)
router.put('/:id', validate(schemas.updateBooking), updateBooking)

// ID-document uploads (multipart) — Aadhaar front/back, PAN, etc.
router.post('/:id/documents', uploadDocs.array('documents', 12), uploadBookingDocuments)
// …or carry over ones already on file from the guest's earlier stays
router.post('/:id/documents/reuse', validate(schemas.reuseDocuments), reuseBookingDocuments)

// Lifecycle actions
router.post('/:id/confirm',   confirmBooking)
router.post('/:id/check-in',  validate(schemas.checkInBooking),  checkInBooking)
router.post('/:id/check-out', validate(schemas.checkOutBooking), checkOutBooking)
router.post('/:id/cancel',    validate(schemas.cancelBooking),   cancelBooking)
// Pay out the refund promised at cancellation
router.post('/:id/cancel-refund', validate(schemas.payCancelRefund), payCancelRefund)
router.post('/:id/no-show',   noShowBooking)

// Move the stay to another room or bed: what is free, then the move itself
router.get('/:id/change-room',  getRoomChangeOptions)
router.post('/:id/change-room', validate(schemas.changeRoom), changeBookingRoom)

// A written record of a payment mistake on this booking (changes no figures)
router.post('/:id/payment-notes', validate(schemas.paymentNote), addPaymentNote)

// Monthly tenancy: rent account + collect a month's rent on the booking
router.get('/:id/rent',           getRentAccount)
router.post('/:id/collect-rent',  collectRent)
// After move-out: dues from the deposit, the rest recorded as refunded
router.post('/:id/refund',        refundBooking)

// Hard delete — requires manage on bookings (RBAC-enforced at the router)
router.delete('/:id', deleteBooking)

export default router
