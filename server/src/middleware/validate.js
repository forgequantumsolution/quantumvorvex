/**
 * Zod-based request validation middleware
 * Usage: router.post('/route', validate(schema), handler)
 */
import { z } from 'zod'
import logger from '../utils/logger.js'

/**
 * Returns Express middleware that validates req.body against a Zod schema.
 * Responds 400 with structured errors on failure.
 */
export function validate(schema) {
  return (req, res, next) => {
    // Tolerate an empty/absent body for endpoints whose fields are all optional
    const result = schema.safeParse(req.body ?? {})
    if (!result.success) {
      const errors = result.error.issues.map(i => ({
        field:   i.path.join('.'),
        message: i.message,
      }))

      logger.warn('input.validation_failure', {
        endpoint:  req.path,
        method:    req.method,
        errors:    errors.map(e => ({ field: e.field, message: e.message })),
        ip:        req.ip,
        requestId: req.requestId,
        event:     'INPUT',
      })

      return res.status(400).json({
        error:   'Validation failed',
        code:    'ERR_VALIDATION',
        details: errors,
      })
    }
    req.body = result.data   // Use parsed + coerced data
    next()
  }
}

// ─── Shared schemas ────────────────────────────────────────────────────────────

export const EXPENSE_GROUPS = ['utilities', 'staff', 'repairs', 'housekeeping', 'guest_supplies', 'commission', 'taxes_fees', 'transport', 'refunds', 'admin_other']
const EXPENSE_MODES     = ['cash', 'upi', 'bank', 'card', 'cheque']
// How a guest pays on a booking (the values the Payment ledger stores).
const PAYMENT_METHODS   = ['cash', 'upi', 'card', 'bank_transfer', 'cheque']
const EXPENSE_PAID_FROM = ['reception', 'owner', 'bank']

// YYYY-MM-DD (or a full ISO timestamp); the controller turns it into a local day.
const expenseDate = z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date')

// Optional fields shared by create/update expense.
const expenseFields = z.object({
  type:        z.enum(['expense', 'income']).optional(),
  description: z.string().max(500).trim().optional().nullable(),
  status:      z.enum(['paid', 'unpaid']).optional(),
  paymentMode: z.enum(EXPENSE_MODES).optional(),
  paidFrom:    z.enum(EXPENSE_PAID_FROM).optional(),
  paidByName:  z.string().max(80).trim().optional().nullable(),
  reference:   z.string().max(80).trim().optional().nullable(),
  bookingId:   z.string().max(40).optional().nullable(),
})

// ── Visitors ──
export const MAINTENANCE_CATEGORIES = ['Plumbing', 'Electrical', 'HVAC', 'Furniture', 'Appliances', 'WiFi', 'Housekeeping', 'Pest Control', 'Civil', 'Safety', 'Other']
export const MAINTENANCE_FREQUENCIES = ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly']
export const VISITOR_PURPOSES = ['guest_visit', 'meeting', 'delivery', 'vendor', 'maintenance', 'interview', 'other']
export const VISITOR_ID_TYPES = ['aadhaar', 'pan', 'driving_licence', 'passport', 'voter_id', 'other']
const optText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null))
// 7–15 digits, an optional leading +; spaces and dashes are dropped.
const visitorPhone = z.string().trim().transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => /^\+?\d{7,15}$/.test(v), 'Enter a valid mobile number')
const visitorFields = z.object({
  name:       z.string().trim().min(2, 'Enter the visitor\'s name').max(80),
  phone:      visitorPhone,
  email:      z.string().trim().max(120).email('Enter a valid email').optional().nullable().or(z.literal('')).transform((v) => v || null),
  company:    optText(80),
  purpose:    z.enum(VISITOR_PURPOSES).default('other'),
  hostName:   optText(80),
  roomNumber: optText(10),
  idType:     z.enum(VISITOR_ID_TYPES).optional().nullable().or(z.literal('')).transform((v) => v || null),
  idNumber:   optText(30),
  vehicleNo:  optText(20),
  companions: z.number().int().min(0).max(20).optional(),
  notes:      optText(500),
})

// ── Gym ──
export const GYM_GENDERS   = ['male', 'female', 'other']
export const GYM_GOALS     = ['weight_loss', 'muscle_gain', 'fitness', 'strength', 'other']
export const GYM_SOURCES   = ['walk_in', 'guest', 'referral', 'online', 'corporate']
export const GYM_PAY_MODES = ['cash', 'upi', 'card', 'bank']
const optEnum = (values) => z.enum(values).optional().nullable().or(z.literal('')).transform((v) => v || null)
const gymDate = z.string().trim().refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Enter a valid date')
  .optional().nullable().transform((v) => v || null)
const gymMemberFields = z.object({
  name:           z.string().trim().min(2, 'Enter the member\'s name').max(80),
  phone:          z.string().trim().transform((v) => v.replace(/[\s-]/g, ''))
                    .refine((v) => /^\+?\d{10,15}$/.test(v), 'Enter a valid mobile number'),
  email:          z.string().trim().max(120).email('Enter a valid email').optional().nullable().or(z.literal('')).transform((v) => v || null),
  gender:         optEnum(GYM_GENDERS),
  dob:            gymDate,
  address:        optText(300),
  idType:         optText(30),
  idNumber:       optText(30),
  emergencyName:  optText(80),
  emergencyPhone: optText(20),
  healthNotes:    optText(500),
  goal:           optEnum(GYM_GOALS),
  source:         z.enum(GYM_SOURCES).default('walk_in'),
  guestId:        optText(40),
  notes:          optText(500),
  joinedAt:       gymDate,
})
const gymMembershipFields = z.object({
  planId:     z.string().trim().min(1, 'Choose a plan'),
  startDate:  gymDate,
  discount:   z.coerce.number().min(0).max(1000000).default(0),
  amountPaid: z.coerce.number().min(0).max(1000000).default(0),
  payMode:    z.enum(GYM_PAY_MODES).default('cash'),
  notes:      optText(300),
})

// ── Food ──
export const FOOD_MEALS  = ['breakfast', 'lunch', 'snacks', 'dinner']
export const FOOD_CYCLES = ['daily', 'weekly', 'monthly']
export const FOOD_DIETS  = ['veg', 'non_veg', 'eggetarian', 'jain', 'vegan']
const foodRate = z.coerce.number().min(0).max(1000000)
const foodPlanFields = z.object({
  name:        z.string().trim().min(2, 'Enter a plan name').max(50),
  description: optText(300),
  oneTimeRate: foodRate.default(0),
  weeklyRate:  foodRate.default(0),
  monthlyRate: foodRate.default(0),
  meals:       z.array(z.enum(FOOD_MEALS)).min(1, 'Pick at least one meal').optional(),
  active:      z.boolean().optional(),
})
const foodCustomerFields = z.object({
  name:    z.string().trim().min(2, 'Enter the customer\'s name').max(80),
  phone:   z.string().trim().transform((v) => v.replace(/[\s-]/g, ''))
             .refine((v) => /^\+?\d{10,15}$/.test(v), 'Enter a valid mobile number'),
  email:   z.string().trim().max(120).email('Enter a valid email').optional().nullable().or(z.literal('')).transform((v) => v || null),
  address: optText(300),
  diet:    optEnum(FOOD_DIETS),
  guestId: optText(40),
  notes:   optText(500),
})
const foodSubscriptionFields = z.object({
  planId:     z.string().trim().min(1, 'Choose a meal plan'),
  cycle:      z.enum(FOOD_CYCLES).default('monthly'),
  units:      z.coerce.number().int().min(1, 'At least 1').max(365).default(1),
  startDate:  gymDate,
  discount:   z.coerce.number().min(0).max(1000000).default(0),
  amountPaid: z.coerce.number().min(0).max(1000000).default(0),
  payMode:    z.enum(GYM_PAY_MODES).default('cash'),
  notes:      optText(300),
})
// Optional meal plan picked on the booking form.
const bookingMeal = z.object({
  planId: z.string().trim().min(1),
  diet:   optEnum(FOOD_DIETS),
}).optional().nullable()
const foodDay = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date')

// ── Tickets ──
export const TICKET_CATEGORIES = ['general', 'front_desk', 'housekeeping', 'maintenance', 'guest_request', 'purchase', 'accounts', 'it', 'other']
export const TICKET_PRIORITIES = ['low', 'medium', 'high', 'urgent']
const ticketDue = z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid due date').optional().nullable()
  .or(z.literal('')).transform((v) => (v ? v : null))
const ticketFields = z.object({
  title:       z.string().trim().min(3, 'Give the ticket a short title').max(140),
  description: optText(4000),
  category:    z.enum(TICKET_CATEGORIES).default('general'),
  priority:    z.enum(TICKET_PRIORITIES).default('medium'),
  dueAt:       ticketDue,
  roomNumber:  optText(10),
})

export const schemas = {
  // Auth
  login: z.object({
    email:    z.string().email('Invalid email address').toLowerCase(),
    password: z.string().min(1, 'Password is required').max(128),
  }),

  // Forgot password — request a reset link
  forgotPassword: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
  }),

  // Reset password — submit new password with the emailed token
  resetPassword: z.object({
    token:    z.string().min(20, 'Invalid reset token').max(200),
    password: z.string()
                .min(8, 'Password must be at least 8 characters')
                .max(128)
                .regex(/[A-Z]/, 'Must contain an uppercase letter')
                .regex(/[0-9]/, 'Must contain a number'),
  }),

  // Change password (authenticated) — free-form (no strength rules)
  changePassword: z.object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: z.string().min(1, 'New password is required').max(128),
  }),

  // Passwordless OTP — request a code
  requestOtp: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
  }),

  // Passwordless OTP — verify the code
  verifyOtp: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
    code:  z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  }),

  // Password is optional — when omitted the server assigns the shared default
  // (Welcome@123). A user is assigned a Role via roleId. The legacy `role` string
  // is still accepted for back-compat but roleId takes precedence.
  createUser: z.object({
    name:     z.string().min(2).max(100).trim(),
    email:    z.string().email().toLowerCase().trim(),
    password: z.string()
                .min(8, 'Password must be at least 8 characters')
                .max(128)
                .regex(/[A-Z]/, 'Must contain uppercase letter')
                .regex(/[0-9]/, 'Must contain a number')
                .optional(),
    roleId:   z.string().cuid('Invalid role').optional().nullable(),
    phone:    z.string().max(20).optional().nullable(),
    status:   z.enum(['active', 'inactive']).default('active'),
  }),

  updateUser: z.object({
    name:     z.string().min(2).max(100).trim().optional(),
    email:    z.string().email().toLowerCase().trim().optional(),
    // Admin password reset: free-form, no strength rules (users harden their own
    // password via the authenticated change-password flow, which still enforces them).
    password: z.string().min(1).max(128).optional(),
    roleId:   z.string().cuid('Invalid role').optional().nullable(),
    phone:    z.string().max(20).optional().nullable(),
    status:   z.enum(['active', 'inactive']).optional(),
  }),
  // Owner-only: the full set of properties a non-owner user can open, with the
  // role they hold at each. Replaces the user's existing assignments.
  setUserAccess: z.object({
    access: z.array(z.object({
      propertyId: z.string().min(1),
      roleId:     z.string().cuid('Invalid role'),
    })).max(200),
  }),

  // Properties (owner-only)
  setPropertyMember: z.object({
    roleId: z.string().cuid('Invalid role'),
  }),
  createProperty: z.object({
    name:    z.string().min(2).max(100).trim(),
    code:    z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,10}$/, 'Code must be 2–10 letters, digits or dashes').optional(),
    address: z.string().max(300).optional().nullable(),
    phone:   z.string().max(20).optional().nullable(),
    email:   z.string().email().optional().nullable(),
    gstin:   z.string().max(20).optional().nullable(),
    // Copy room types, food plans, amenities and tax/invoice settings from an
    // existing property so a new branch starts configured.
    copyFromPropertyId: z.string().min(1).optional().nullable(),
  }),
  updateProperty: z.object({
    name:   z.string().min(2).max(100).trim().optional(),
    code:   z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,10}$/, 'Code must be 2–10 letters, digits or dashes').optional(),
    status: z.enum(['active', 'archived']).optional(),
  }),

  // Roles (RBAC). Module/level pairs are additionally validated against the central
  // MODULES list in the controller. permissions may be an array or a {module:level} map.
  createRole: z.object({
    name:        z.string().min(2, 'Role name is required').max(50).trim(),
    description: z.string().max(200).optional().nullable(),
    permissions: z.array(z.object({
      module: z.string().min(1).max(40),
      level:  z.enum(['NONE', 'VIEW', 'MANAGE']),
    })).optional(),
  }),

  updateRole: z.object({
    name:        z.string().min(2).max(50).trim().optional(),
    description: z.string().max(200).optional().nullable(),
    permissions: z.array(z.object({
      module: z.string().min(1).max(40),
      level:  z.enum(['NONE', 'VIEW', 'MANAGE']),
    })).optional(),
  }),

  // Rooms
  createRoom: z.object({
    number:      z.string().min(1).max(10).trim(),
    typeId:      z.string().cuid('Invalid room type ID'),
    floor:       z.number().int().min(1).max(100),
    status:      z.enum(['available', 'occupied', 'maintenance', 'reserved']).default('available'),
    dailyRate:   z.number().positive().max(100000),
    monthlyRate: z.number().positive().max(3000000),
  }),

  // Guests
  checkIn: z.object({
    name:           z.string().min(2).max(100).trim(),
    phone:          z.string().min(7).max(20).trim(),
    email:          z.string().email().optional().nullable(),
    gender:         z.enum(['Male', 'Female', 'Other']).optional().nullable(),
    dob:            z.string().datetime().optional().nullable(),
    nationality:    z.string().max(50).optional().nullable(),
    idType:         z.string().min(1).max(50),
    idNumber:       z.string().min(1).max(50).trim(),
    stayType:       z.enum(['daily', 'monthly']),
    roomId:         z.string().cuid('Invalid room ID'),
    checkInDate:    z.string().datetime(),
    checkOutDate:   z.string().datetime().optional().nullable(),
    months:         z.number().int().min(1).max(36).optional().nullable(),
    roomRate:       z.number().positive().max(1000000),
    deposit:        z.number().min(0).max(1000000).optional().nullable(),
    occupants:      z.number().int().min(1).max(20).default(1),
    specialRequests:z.string().max(500).optional().nullable(),
    foodPlan:       z.string().max(50).optional().nullable(),
    amenities:      z.string().default('[]'),
    facilities:     z.string().default('[]'),
    source:         z.enum(['walk_in', 'booking', 'online', 'referral', 'corporate']).default('walk_in'),
    whatsappOptIn:  z.boolean().default(true),
    notes:          z.string().max(500).optional().nullable(),
    address:        z.string().max(300).optional().nullable(),
    emergencyName:  z.string().max(100).optional().nullable(),
    emergencyPhone: z.string().max(20).optional().nullable(),
    docId:          z.string().min(1).max(50).trim(),
    tags:           z.string().default('[]'),
  }),

  // Booking — create. The server computes subtotal/tax/total/balance from these inputs.
  createBooking: z.object({
    // Guest
    guestName:    z.string().min(2, 'Guest name is required').max(200).trim(),  // may list several occupants, e.g. "Ravi Kumar, Sita Kumar"
    // At least one number is required; may list several, e.g. "9876543210, 9123456780".
    guestPhone:   z.string({ error: 'A phone number is required' }).min(10, 'A phone number is required').max(200).trim(),
    guestEmail:   z.preprocess(v => (v === '' ? undefined : v),
                    z.string().email('Invalid email').max(120).optional().nullable()),
    guestAddress: z.string().max(300).optional().nullable(),
    guardianName:    z.string().max(200).trim().optional().nullable(),
    guardianPhone:   z.string().max(20).trim().optional().nullable(),
    guardianAadhaar: z.string().max(20).trim().optional().nullable(),
    nativeAddress:   z.string().max(300).optional().nullable(),
    nationality:  z.string().max(50).optional().nullable(),
    idType:       z.string().max(200).optional().nullable(),  // may list multiple, e.g. "Aadhaar, PAN"
    idNumber:     z.string().max(50).optional().nullable(),
    adults:       z.coerce.number().int().min(1).max(20).default(1),
    children:     z.coerce.number().int().min(0).max(20).default(0),
    // Room + stay
    roomId:       z.string().cuid('Select a valid room'),
    stayType:     z.enum(['daily', 'monthly']),
    fromDate:     z.string().datetime(),
    toDate:       z.string().datetime().optional().nullable(),
    months:       z.coerce.number().int().min(1).max(36).optional().nullable(),
    // Pricing inputs (server recomputes totals)
    roomRate:     z.coerce.number().min(0).max(1000000).optional(),
    discount:     z.coerce.number().min(0).max(1000000).default(0),
    taxRate:      z.coerce.number().min(0).max(30).optional(),
    extraCharges: z.coerce.number().min(0).max(1000000).default(0),
    advance:      z.coerce.number().min(0).max(1000000).default(0),
    // How the advance was paid, and its UPI / card / cheque reference.
    advanceMethod:    z.enum(PAYMENT_METHODS).optional().nullable(),
    advanceReference: z.string().max(100).trim().optional().nullable(),
    // Meta
    notes:           z.string().max(1000).optional().nullable(),
    specialRequests: z.string().max(1000).optional().nullable(),
    source:          z.enum(['walk_in', 'phone', 'website', 'ota', 'referral', 'corporate']).default('walk_in'),
    // Tax-invoice serial — optional; auto-assigned when blank, editable here.
    invoiceNo:       z.string().max(60).trim().optional().nullable(),
    // PG: one bed of a room let by bed (1-based), and its refundable deposit.
    bedNo:           z.coerce.number().int().min(1).max(50).optional().nullable(),
    securityDeposit: z.coerce.number().min(0).max(1000000).default(0),
    // Meal plan for the stay (Food module).
    meal:            bookingMeal,
  }),

  // Booking — several occupants into one room let by bed (PG). Stay fields are
  // shared; each occupant becomes their own booking on their own bed.
  createBookingGroup: z.object({
    roomId:       z.string().cuid('Select a valid room'),
    stayType:     z.enum(['daily', 'monthly']),
    fromDate:     z.string().datetime(),
    toDate:       z.string().datetime().optional().nullable(),
    months:       z.coerce.number().int().min(1).max(36).optional().nullable(),
    taxRate:      z.coerce.number().min(0).max(30).optional(),
    nationality:  z.string().max(50).optional().nullable(),
    notes:           z.string().max(1000).optional().nullable(),
    specialRequests: z.string().max(1000).optional().nullable(),
    source:       z.enum(['walk_in', 'phone', 'website', 'ota', 'referral', 'corporate']).default('walk_in'),
    // How every occupant's advance was paid, and its UPI / card / cheque reference.
    advanceMethod:    z.enum(PAYMENT_METHODS).optional().nullable(),
    advanceReference: z.string().max(100).trim().optional().nullable(),
    // Meal plan for every occupant (Food module).
    meal:         bookingMeal,
    occupants: z.array(z.object({
      bedNo:        z.coerce.number().int().min(1).max(50),
      guestName:    z.string().min(2, 'Occupant name is required').max(200).trim(),
      guestPhone:   z.string({ error: 'A phone number is required' }).min(10, 'A phone number is required').max(200).trim(),
      guestEmail:   z.preprocess(v => (v === '' ? undefined : v),
                      z.string().email('Invalid email').max(120).optional().nullable()),
      guestAddress: z.string().max(300).optional().nullable(),
      guardianName:    z.string().max(200).trim().optional().nullable(),
      guardianPhone:   z.string().max(20).trim().optional().nullable(),
      guardianAadhaar: z.string().max(20).trim().optional().nullable(),
      nativeAddress:   z.string().max(300).optional().nullable(),
      idType:       z.string().max(200).optional().nullable(),
      idNumber:     z.string().max(50).optional().nullable(),
      roomRate:     z.coerce.number().min(0).max(1000000).optional(),
      discount:     z.coerce.number().min(0).max(1000000).default(0),
      extraCharges: z.coerce.number().min(0).max(1000000).default(0),
      advance:      z.coerce.number().min(0).max(1000000).default(0),
      securityDeposit: z.coerce.number().min(0).max(1000000).default(0),
    })).min(1, 'Add at least one occupant').max(50),
  }),

  // Booking — general edit (all optional)
  updateBooking: z.object({
    guestName:       z.string().min(2).max(200).trim().optional(),  // may list several occupants
    guestPhone:      z.string().max(200).optional().nullable(),  // may list multiple, e.g. "9876543210, 9123456780"
    guestEmail:      z.preprocess(v => (v === '' ? undefined : v),
                       z.string().email('Invalid email').max(120).optional().nullable()),
    guestAddress:    z.string().max(300).optional().nullable(),
    guardianName:    z.string().max(200).trim().optional().nullable(),
    guardianPhone:   z.string().max(20).trim().optional().nullable(),
    guardianAadhaar: z.string().max(20).trim().optional().nullable(),
    nativeAddress:   z.string().max(300).optional().nullable(),
    nationality:     z.string().max(50).optional().nullable(),
    idType:          z.string().max(200).optional().nullable(),
    idNumber:        z.string().max(50).optional().nullable(),
    adults:          z.coerce.number().int().min(1).max(20).optional(),
    children:        z.coerce.number().int().min(0).max(20).optional(),
    fromDate:        z.string().datetime().optional(),
    toDate:          z.string().datetime().optional().nullable(),
    months:          z.coerce.number().int().min(1).max(36).optional().nullable(),
    roomRate:        z.coerce.number().min(0).max(1000000).optional(),
    discount:        z.coerce.number().min(0).max(1000000).optional(),
    taxRate:         z.coerce.number().min(0).max(30).optional(),
    extraCharges:    z.coerce.number().min(0).max(1000000).optional(),
    advance:         z.coerce.number().min(0).max(1000000).optional(),
    // How the advance was paid, and its UPI / card / cheque reference.
    advanceMethod:    z.enum(PAYMENT_METHODS).optional().nullable(),
    advanceReference: z.string().max(100).trim().optional().nullable(),
    notes:           z.string().max(1000).optional().nullable(),
    specialRequests: z.string().max(1000).optional().nullable(),
    source:          z.enum(['walk_in', 'phone', 'website', 'ota', 'referral', 'corporate']).optional(),
    bedNo:           z.coerce.number().int().min(1).max(50).optional().nullable(),
    securityDeposit: z.coerce.number().min(0).max(1000000).optional(),
  }),

  // Booking — cancel
  cancelBooking: z.object({
    reason: z.string().max(500).optional().nullable(),
    note:   z.string().max(1000).trim().optional().nullable(),
    // Of the money already paid: how much goes back to the guest (0 = no refund),
    // and whether it has been handed over now or is still to be paid.
    refund:          z.coerce.number().min(0).max(10000000).default(0),
    refundPaid:      z.boolean().default(true),
    refundMethod:    z.enum(PAYMENT_METHODS).optional().nullable(),
    refundReference: z.string().max(100).trim().optional().nullable(),
  }),
  // Pay out a refund that was promised when the booking was cancelled
  payCancelRefund: z.object({
    method:    z.enum(PAYMENT_METHODS).default('cash'),
    reference: z.string().max(100).trim().optional().nullable(),
  }),

  // Booking — check-in (optionally completes guest ID details + advance)
  // Booking — attach documents already on file from the guest's earlier stays
  reuseDocuments: z.object({
    documents: z.array(z.object({
      kind: z.enum(['booking', 'guest']),
      id:   z.string().min(1).max(40),
    })).min(1).max(20),
  }),

  // Booking — write down a payment mistake (a record only; nothing is recalculated)
  paymentNote: z.object({
    kind:   z.enum(['wrong_amount', 'wrong_method', 'missed', 'duplicate', 'other']).default('other'),
    amount: z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number().min(0).max(10000000).nullable()).optional(),
    note:   z.string({ error: 'Describe what went wrong' }).trim().min(5, 'Describe what went wrong').max(1000),
  }),

  // Booking — move to another room or bed
  changeRoom: z.object({
    roomId:     z.string().cuid('Select a valid room'),
    bedNo:      z.coerce.number().int().min(1).max(50).optional().nullable(),
    roomRate:   z.coerce.number().min(0).max(1000000).optional(),
    // PG tenancy only: a one-time charge for the rest of the month already billed.
    adjustment: z.coerce.number().min(0).max(1000000).optional(),
    reason:     z.string().max(200).trim().optional().nullable(),
  }),

  checkInBooking: z.object({
    idType:   z.string().max(200).optional().nullable(),
    idNumber: z.string().max(50).optional().nullable(),
    advance:  z.coerce.number().min(0).max(1000000).optional(),
  }),

  // Booking — check-out (settle balance + final extra charges)
  checkOutBooking: z.object({
    extraCharges:     z.coerce.number().min(0).max(1000000).optional(),
    finalPayment:     z.coerce.number().min(0).max(1000000).optional(),
    paymentMethod:    z.enum(['cash', 'card', 'upi', 'bank_transfer', 'cheque', 'other']).optional(),
    paymentReference: z.string().max(120).optional(),
  }),

  // Invoice / Payment
  createInvoice: z.object({
    guestId:    z.string().cuid(),
    period:     z.string().min(1).max(50),
    rent:       z.number().min(0).max(1000000),
    food:       z.number().min(0).max(100000).default(0),
    amenities:  z.number().min(0).max(100000).default(0),
    gstRate:    z.number().min(0).max(30),
    hsnCode:    z.string().max(20).optional().nullable(),
  }),

  collectPayment: z.object({
    guestId:   z.string().cuid(),
    invoiceId: z.string().cuid().optional().nullable(),
    amount:    z.number().positive().max(1000000),
    method:    z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque']).default('cash'),
    reference: z.string().max(100).optional().nullable(),
    type:      z.enum(['collection', 'deposit', 'refund', 'advance']).default('collection'),
  }),

  // Settings / Hotel
  updateHotel: z.object({
    name:              z.string().min(2).max(100).trim().optional(),
    ownerName:         z.string().max(100).trim().optional(),
    phone:             z.string().max(20).optional().nullable(),
    email:             z.string().email().optional().nullable(),
    gstin:             z.string().max(20).optional().nullable(),
    licenseNo:         z.string().max(50).optional().nullable(),
    address:           z.string().max(300).optional().nullable(),
    gstRate:           z.number().min(0).max(30).optional(),
    gstType:           z.enum(['CGST+SGST', 'IGST']).optional(),
    gstApplyOn:        z.string().max(20).optional(),
    lateFeeRate:       z.number().min(0).max(100).optional(),
    gracePeriod:       z.number().int().min(0).max(30).optional(),
    termsAndConditions:z.string().max(5000).optional().nullable(),
    wifiPassword:      z.string().max(50).optional().nullable(),
  }),

  // Room type
  createRoomType: z.object({
    name:           z.string().min(1).max(50).trim(),
    dailyRate:      z.number().positive().max(100000),
    monthlyRate:    z.number().positive().max(3000000),
    peakDailyRate:  z.number().positive().max(100000),
    peakMonthlyRate:z.number().positive().max(3000000),
    maxOccupancy:   z.number().int().min(1).max(20),
  }),

  // Maintenance
  createMaintenanceRequest: z.object({
    roomId:      z.string().cuid('Select a valid room').optional().nullable(),
    area:        z.string().max(80).trim().optional().nullable(),
    bedNo:       z.number().int().min(1).max(26).optional().nullable(),
    blocksRoom:  z.boolean().optional(),
    category:    z.enum(MAINTENANCE_CATEGORIES).default('Other'),
    title:       z.string().min(2, 'A short title is required').max(120).trim(),
    description: z.string().max(1000).optional().nullable(),
    priority:    z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
    reportedBy:  z.string().max(100).optional().nullable(),
    assignedTo:  z.string().max(100).optional().nullable(),
    photoUrl:    z.string().max(500).optional().nullable(),
    dueAt:       z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional().nullable(),
  }),

  // Guest-submitted ticket via room QR code (public, unauthenticated).
  // The room is resolved server-side from qrToken; priority/reportedBy/status
  // are never trusted from the client.
  createGuestMaintenanceRequest: z.object({
    qrToken:     z.string().min(8, 'Invalid QR code').max(128),
    category:    z.enum(MAINTENANCE_CATEGORIES).default('Other'),
    title:       z.string().min(2, 'Please describe the issue').max(120).trim(),
    description: z.string().max(1000).optional().nullable(),
  }),

  updateMaintenanceRequest: z.object({
    category:    z.enum(MAINTENANCE_CATEGORIES).optional(),
    title:       z.string().min(2).max(120).trim().optional(),
    description: z.string().max(1000).optional().nullable(),
    priority:    z.enum(['Low', 'Medium', 'High', 'Urgent']).optional(),
    status:      z.enum(['Open', 'In Progress', 'On Hold', 'Resolved']).optional(),
    assignedTo:  z.string().max(100).optional().nullable(),
    dueAt:       z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional().nullable(),
    blocksRoom:  z.boolean().optional(),
    resolution:  z.string().max(1000).optional().nullable(),
    cost:        z.number().min(0, 'Cost cannot be negative').max(10000000).optional(),
    vendor:      z.string().max(100).optional().nullable(),
    // Also write the cost into the cash book.
    expense: z.object({
      categoryId:  z.string().min(1, 'Choose an expense category'),
      paymentMode: z.enum(['cash', 'upi', 'bank', 'card', 'cheque']).default('cash'),
      paidFrom:    z.enum(['reception', 'owner', 'bank']).default('reception'),
    }).optional().nullable(),
  }),

  addMaintenanceNote: z.object({
    author:  z.string().max(100).optional().nullable(),
    content: z.string().min(1, 'Note cannot be empty').max(1000).trim(),
  }),

  createMaintenanceSchedule: z.object({
    task:       z.string().min(2, 'Enter the task').max(120).trim(),
    roomType:   z.string().min(1, 'Enter where the task applies').max(80).trim(),
    frequency:  z.enum(MAINTENANCE_FREQUENCIES),
    assignedTo: z.string().max(100).optional().nullable(),
    nextDue:    z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter the next due date'),
    lastDone:   z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional().nullable(),
    notes:      z.string().max(500).optional().nullable(),
  }),

  updateMaintenanceSchedule: z.object({
    task:       z.string().min(2).max(120).trim().optional(),
    roomType:   z.string().min(1).max(80).trim().optional(),
    frequency:  z.enum(MAINTENANCE_FREQUENCIES).optional(),
    assignedTo: z.string().max(100).optional().nullable(),
    nextDue:    z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional(),
    lastDone:   z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional().nullable(),
    notes:      z.string().max(500).optional().nullable(),
    active:     z.boolean().optional(),
  }),

  completeMaintenanceSchedule: z.object({
    doneOn: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date').optional().nullable(),
  }),

  // Expenses (cash book)
  createExpenseCategory: z.object({
    name:          z.string().min(1, 'Name is required').max(80).trim(),
    group:         z.enum(EXPENSE_GROUPS),
    monthlyBudget: z.number().min(0).max(100000000).optional().nullable(),
  }),

  updateExpenseCategory: z.object({
    name:          z.string().min(1).max(80).trim().optional(),
    group:         z.enum(EXPENSE_GROUPS).optional(),
    monthlyBudget: z.number().min(0).max(100000000).optional().nullable(),
    active:        z.boolean().optional(),
  }),

  createExpense: expenseFields.extend({
    date:       expenseDate,
    categoryId: z.string().min(1, 'Choose a category'),
    payee:      z.string().min(1, 'Payee is required').max(120).trim(),
    amount:     z.number({ message: 'Enter an amount' }).positive('Amount must be more than 0').max(100000000),
  }),

  updateExpense: expenseFields.extend({
    date:       expenseDate.optional(),
    categoryId: z.string().min(1).optional(),
    payee:      z.string().min(1).max(120).trim().optional(),
    amount:     z.number().positive('Amount must be more than 0').max(100000000).optional(),
  }),

  payExpense: z.object({
    date:        expenseDate.optional(),
    paymentMode: z.enum(EXPENSE_MODES).optional(),
    paidFrom:    z.enum(EXPENSE_PAID_FROM).optional(),
  }),

  // Food plan
  createFoodPlan: z.object({
    name:        z.string().min(2).max(100).trim(),
    description: z.string().max(300).optional().nullable(),
    oneTimeRate: z.number().min(0).max(10000),
    weeklyRate:  z.number().min(0).max(50000),
    monthlyRate: z.number().min(0).max(100000),
  }),

  // Visitors (desk entry). checkIn: true checks them in now; expectedAt pre-registers.
  // The desk must record where the visitor is from, whom they are meeting, the
  // room and an ID proof with its number (the ID scans are uploaded right after).
  createVisitor: visitorFields.extend({
    company:    z.string({ error: 'Enter where the visitor is from' }).trim().min(1, 'Enter where the visitor is from').max(80),
    hostName:   z.string({ error: 'Enter whom they are meeting' }).trim().min(1, 'Enter whom they are meeting').max(80),
    roomNumber: z.string({ error: 'Enter the room number' }).trim().min(1, 'Enter the room number').max(10),
    companions: z.number({ error: 'Enter how many people are with them' }).int().min(0).max(20),
    idType:     z.enum(VISITOR_ID_TYPES, { error: 'Select an ID proof' }),
    idNumber:   z.string({ error: 'Enter the ID number' }).trim().min(1, 'Enter the ID number').max(30),
    checkIn:    z.boolean().optional(),
    expectedAt: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date and time').optional().nullable(),
  }),
  // Partial edit: only the keys the client sent come through (the field
  // transforms would otherwise turn every missing field into null).
  updateVisitor: z.record(z.string(), z.unknown()).transform((raw, ctx) => {
    const r = visitorFields.partial().extend({
      expectedAt: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date and time').optional().nullable(),
    }).safeParse(raw)
    if (!r.success) {
      for (const i of r.error.issues) ctx.addIssue({ code: 'custom', message: i.message, path: i.path })
      return z.NEVER
    }
    const sent = Object.fromEntries(Object.entries(r.data).filter(([k]) => k in raw))
    // An edit may leave these out, but not blank them.
    for (const k of ['company', 'hostName', 'roomNumber', 'idType']) {
      if (k in sent && !sent[k]) ctx.addIssue({ code: 'custom', message: 'This field is required', path: [k] })
    }
    return sent
  }),
  // A visitor scanning the property QR. Consent to the privacy notice is required.
  publicVisitor: visitorFields.omit({ notes: true }).extend({
    consent: z.literal(true, { message: 'Please accept the privacy notice to continue' }),
  }),
  rejectVisitor: z.object({ reason: optText(200) }),
  blockVisitor:  z.object({ reason: optText(200) }),
  visitorSettings: z.object({ autoApprove: z.boolean() }),

  // Gym
  createGymMember:     gymMemberFields.extend({ membership: gymMembershipFields.optional().nullable() }),
  updateGymMember:     gymMemberFields,   // the form always sends every field
  createGymMembership: gymMembershipFields,
  gymPayment: z.object({
    amount: z.coerce.number().positive('Enter an amount').max(1000000),
    mode:   z.enum(GYM_PAY_MODES).default('cash'),
  }),
  gymPlan: z.object({
    name:         z.string().trim().min(2, 'Enter a plan name').max(60),
    durationDays: z.coerce.number().int().min(1, 'At least 1 day').max(1095),
    price:        z.coerce.number().min(0).max(1000000),
    description:  optText(300),
    active:       z.boolean().optional(),
  }),

  // Food
  foodPlan:           foodPlanFields.extend({ meals: z.array(z.enum(FOOD_MEALS)).min(1, 'Pick at least one meal').default(['breakfast', 'lunch', 'dinner']) }),
  foodPlanUpdate:     foodPlanFields.partial(),
  foodCustomer:       foodCustomerFields,
  createFoodCustomer: foodCustomerFields.extend({ subscription: foodSubscriptionFields.optional().nullable() }),
  foodSubscription:   foodSubscriptionFields,
  foodPayment: z.object({
    amount: z.coerce.number().positive('Enter an amount').max(1000000),
    mode:   z.enum(GYM_PAY_MODES).default('cash'),
  }),
  foodMeal: z.object({
    customerId: z.string().trim().min(1),
    date:       foodDay,
    meal:       z.enum(FOOD_MEALS),
    served:     z.boolean(),
  }),
  foodMealBulk: z.object({ date: foodDay, meal: z.enum(FOOD_MEALS), served: z.boolean() }),
  foodMenu: z.object({
    items: z.array(z.object({
      weekday: z.coerce.number().int().min(0).max(6),
      meal:    z.enum(FOOD_MEALS),
      items:   z.string().max(300).default(''),
    })).max(28),
  }),

  // Tickets
  createTicket: ticketFields.extend({
    assigneeId: z.string().trim().max(40).optional().nullable().or(z.literal('')).transform((v) => v || null),
    checklist:  z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  }),
  // Partial edit: only the keys sent come through (see updateVisitor).
  updateTicket: z.record(z.string(), z.unknown()).transform((raw, ctx) => {
    const r = ticketFields.partial().safeParse(raw)
    if (!r.success) {
      for (const i of r.error.issues) ctx.addIssue({ code: 'custom', message: i.message, path: i.path })
      return z.NEVER
    }
    return Object.fromEntries(Object.entries(r.data).filter(([k]) => k in raw))
  }),
  assignTicket:  z.object({ assigneeId: z.string().trim().max(40).nullable() }),
  ticketStatus:  z.object({
    action: z.enum(['start', 'hold', 'resume', 'resolve', 'verify', 'reopen', 'cancel']),
    note:   optText(1000),
  }),
  ticketComment: z.object({ message: z.string().trim().min(1, 'Write a comment').max(2000) }),
  ticketChecklistAdd:    z.object({ text: z.string().trim().min(1, 'Write the step').max(200) }),
  ticketChecklistUpdate: z.object({ done: z.boolean().optional(), text: z.string().trim().min(1).max(200).optional() }),
}
