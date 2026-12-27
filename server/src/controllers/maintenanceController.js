import prisma from '../utils/prisma.js'
import { syncRoomOccupancy } from '../utils/roomStatus.js'
import logger from '../utils/logger.js'
import { runUnscoped, runWithProperty, getPropertyContext } from '../utils/propertyContext.js'

// Ticket number: MT-2026-001 (year of creation + the next running number).
export const generateTicketNo = async () => {
  const last = await prisma.maintenanceRequest.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { ticketNo: true },
  })
  const lastNum = last?.ticketNo?.match(/(\d+)$/)?.[1]
  const next = (lastNum ? parseInt(lastNum, 10) : 0) + 1
  return `MT-${new Date().getFullYear()}-${String(next).padStart(3, '0')}`
}

const include = {
  room: { include: { type: true } },
  notes: { orderBy: { createdAt: 'asc' } },
}

// Fix-by time when staff do not pick one: hours allowed per priority.
const SLA_HOURS = { Urgent: 4, High: 24, Medium: 72, Low: 168 }
export const defaultDueAt = (priority, from = new Date()) =>
  new Date(from.getTime() + (SLA_HOURS[priority] || SLA_HOURS.Medium) * 3600 * 1000)

const bedLetter = (n) => (n >= 1 && n <= 26 ? String.fromCharCode(64 + n) : String(n))
const placeOf = (t) => (t.room ? `Room ${t.room.number}${t.bedNo ? ` · Bed ${bedLetter(t.bedNo)}` : ''}` : t.area || 'Common area')

// Name shown against notes and status changes.
const actorName = async (req) => {
  const id = req.user?.userId
  if (!id) return 'Staff'
  const u = await runUnscoped(() => prisma.user.findUnique({ where: { id }, select: { name: true } }))
  return u?.name || 'Staff'
}

const logEvent = (requestId, author, content) =>
  prisma.maintenanceNote.create({ data: { requestId, author, content, kind: 'event' } })

// Someone is staying in the room right now (a checked-in booking or an in-house guest).
const roomInUse = async (roomId) => {
  const [b, g] = await Promise.all([
    prisma.booking.findFirst({ where: { roomId, status: 'CheckedIn', deletedAt: null }, select: { id: true } }),
    prisma.guest.findFirst({ where: { roomId, status: { in: ['Active', 'Due'] }, deletedAt: null }, select: { id: true } }),
  ])
  return !!(b || g)
}

/**
 * A room is out of service only while an unresolved ticket says so
 * (`blocksRoom`). Ordinary tickets never change the room's status, so a
 * small repair does not take a room off sale.
 */
export const syncRoomBlock = async (roomId) => {
  if (!roomId) return
  const room = await prisma.room.findUnique({ where: { id: roomId }, select: { status: true } })
  if (!room) return
  const blocking = await prisma.maintenanceRequest.findFirst({
    where: { roomId, blocksRoom: true, status: { not: 'Resolved' } }, select: { id: true },
  })
  if (blocking && room.status !== 'maintenance') {
    await prisma.room.update({ where: { id: roomId }, data: { status: 'maintenance' } })
  } else if (!blocking && room.status === 'maintenance') {
    // Back in service: occupied if someone is staying in it, else available.
    await prisma.room.update({ where: { id: roomId }, data: { status: 'available' } })
    await syncRoomOccupancy(prisma, roomId)
  }
}

const OCCUPIED_MSG = (number) =>
  `Room ${number} has a guest staying. Move or check out the guest before taking the room out of service.`

// GET /maintenance?status=&priority=&q=
export const getRequests = async (req, res) => {
  try {
    const { status, priority, q } = req.query
    const where = {}
    if (status && status !== 'all') where.status = status
    if (priority) where.priority = priority
    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { ticketNo: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { room: { number: { contains: q, mode: 'insensitive' } } },
      ]
    }
    const requests = await prisma.maintenanceRequest.findMany({
      where, include, orderBy: { createdAt: 'desc' },
    })
    res.json({ requests, total: requests.length })
  } catch (e) {
    logger.error('getRequests error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// GET /maintenance/meta — pick-lists for the forms
export const getMeta = async (req, res) => {
  try {
    const propertyId = getPropertyContext()?.propertyId
    const [tickets, schedules, users, categories] = await Promise.all([
      prisma.maintenanceRequest.findMany({ where: { assignedTo: { not: null } }, select: { assignedTo: true }, distinct: ['assignedTo'] }),
      prisma.maintenanceSchedule.findMany({ where: { assignedTo: { not: null } }, select: { assignedTo: true }, distinct: ['assignedTo'] }),
      propertyId
        ? runUnscoped(() => prisma.user.findMany({
            where: { status: 'active', isSuperAdmin: false, propertyAccess: { some: { propertyId } } },
            select: { name: true },
          }))
        : [],
      prisma.expenseCategory.findMany({ where: { group: 'repairs', active: true }, select: { id: true, name: true }, orderBy: { sortOrder: 'asc' } }),
    ])
    const names = new Set()
    for (const x of [...tickets, ...schedules]) if (x.assignedTo?.trim()) names.add(x.assignedTo.trim())
    for (const u of users) if (u.name?.trim()) names.add(u.name.trim())
    res.json({ assignees: [...names].sort((a, b) => a.localeCompare(b)), expenseCategories: categories })
  } catch (e) {
    logger.error('getMeta error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// POST /maintenance
export const createRequest = async (req, res) => {
  try {
    const { roomId, area, bedNo, category, title, description, priority, reportedBy, assignedTo, photoUrl, dueAt, blocksRoom } = req.body
    let room = null
    if (roomId) {
      room = await prisma.room.findUnique({ where: { id: roomId } })
      if (!room) return res.status(404).json({ message: 'Room not found.', code: 'ERR_ROOM_NOT_FOUND' })
      if (bedNo && bedNo > (room.bedCount || 1)) return res.status(400).json({ message: `Room ${room.number} has no such bed.`, code: 'ERR_BED' })
    } else if (!area?.trim()) {
      return res.status(400).json({ message: 'Choose a room or a common area.', code: 'ERR_PLACE' })
    }
    const block = !!(room && blocksRoom)
    if (block && room.status !== 'maintenance' && await roomInUse(room.id)) {
      return res.status(409).json({ message: OCCUPIED_MSG(room.number), code: 'ERR_ROOM_OCCUPIED' })
    }

    const ticketNo = await generateTicketNo()
    const prio = priority || 'Medium'
    const created = await prisma.maintenanceRequest.create({
      data: {
        ticketNo,
        roomId: room?.id ?? null,
        area: room ? null : area.trim(),
        bedNo: room && bedNo ? bedNo : null,
        blocksRoom: block,
        category: category || 'Other',
        issueType: category || 'Other',
        title,
        description: description ?? null,
        priority: prio,
        reportedBy: reportedBy || 'Front Desk',
        assignedTo: assignedTo?.trim() || null,
        photoUrl: photoUrl ?? null,
        dueAt: dueAt ? new Date(dueAt) : defaultDueAt(prio),
      },
      include,
    })
    const who = await actorName(req)
    await logEvent(created.id, who, `Ticket created${created.assignedTo ? `, assigned to ${created.assignedTo}` : ''}${block ? '. Room taken out of service' : ''}`)
    if (block) await syncRoomBlock(room.id)

    // Alert the team on high-severity issues
    if (prio === 'High' || prio === 'Urgent') {
      await prisma.notification.create({
        data: { type: 'danger', message: `${prio} maintenance: ${title} in ${placeOf(created)} (${ticketNo})` },
      })
    }

    const request = await prisma.maintenanceRequest.findUnique({ where: { id: created.id }, include })
    logger.info('Maintenance ticket created', { event: 'MAINTENANCE', ticketNo })
    res.status(201).json({ request })
  } catch (e) {
    logger.error('createRequest error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// GET /maintenance/public/room?t=<qrToken>  (public — no auth)
// Lets the guest QR page confirm the room before the guest submits a ticket.
export const getPublicRoom = async (req, res) => {
  try {
    const token = req.query.t
    if (!token) return res.status(400).json({ message: 'Missing QR token.', code: 'ERR_QR_MISSING' })
    // Public route: no property context yet — the QR token (globally unique)
    // identifies the room, and with it the property.
    const room = await runUnscoped(() => prisma.room.findUnique({
      where: { qrToken: String(token) },
      select: { number: true, floor: true },
    }))
    if (!room) return res.status(404).json({ message: 'This QR code is not recognised.', code: 'ERR_QR_INVALID' })
    res.json({ room })
  } catch (e) {
    logger.error('getPublicRoom error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// POST /maintenance/public  (public — no auth)
// A guest scans the in-room QR and reports an issue. Room is resolved from the
// token; reportedBy/priority/status are forced server-side and never trusted.
export const createGuestRequest = async (req, res) => {
  try {
    const { qrToken, category, title, description } = req.body
    const room = await runUnscoped(() => prisma.room.findUnique({ where: { qrToken } }))
    if (!room) return res.status(404).json({ message: 'This QR code is not recognised.', code: 'ERR_QR_INVALID' })

    // Everything below is written into the room's own property.
    const ticketNo = await runWithProperty(room.propertyId, () => createGuestTicket(room, { category, title, description }))
    logger.info('Guest maintenance ticket created', { event: 'MAINTENANCE', ticketNo, source: 'guest-qr', propertyId: room.propertyId })
    res.status(201).json({ ticketNo, room: { number: room.number } })
  } catch (e) {
    logger.error('createGuestRequest error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// Creates the ticket, flags the room and notifies staff — inside the room's property.
const createGuestTicket = async (room, { category, title, description }) => {
  const ticketNo = await generateTicketNo()
  const request = await prisma.maintenanceRequest.create({
    data: {
      ticketNo,
      roomId: room.id,
      category: category || 'Other',
      issueType: category || 'Other',
      title,
      description: description ?? null,
      priority: 'Medium',
      reportedBy: `Guest – Room ${room.number}`,
      status: 'Open',
      dueAt: defaultDueAt('Medium'),
    },
    include,
  })
  // The guest is staying in the room, so it is never taken out of service here.
  await logEvent(request.id, `Guest – Room ${room.number}`, 'Reported by the guest from the room QR code')

  // Surface guest-reported issues to the team.
  await prisma.notification.create({
    data: { type: 'info', message: `Guest reported: ${title} in Room ${room.number} (${ticketNo})` },
  })
  return ticketNo
}

// PUT /maintenance/:id
export const updateRequest = async (req, res) => {
  try {
    const { id } = req.params
    const before = await prisma.maintenanceRequest.findUnique({ where: { id }, include: { room: true } })
    if (!before) return res.status(404).json({ message: 'Ticket not found.' })

    const { expense, ...body } = req.body
    const data = {}
    for (const k of ['category', 'title', 'priority', 'status']) if (body[k] !== undefined) data[k] = body[k]
    for (const k of ['description', 'resolution', 'vendor']) if (body[k] !== undefined) data[k] = body[k]?.trim() || null
    if (body.assignedTo !== undefined) data.assignedTo = body.assignedTo?.trim() || null
    if (body.cost !== undefined) data.cost = Math.round((body.cost || 0) * 100) / 100
    if (body.dueAt !== undefined) data.dueAt = body.dueAt ? new Date(body.dueAt) : null
    if (data.category) data.issueType = data.category
    if (body.blocksRoom !== undefined && before.roomId) data.blocksRoom = !!body.blocksRoom

    const status = data.status ?? before.status
    const statusChanged = status !== before.status
    const blocks = data.blocksRoom ?? before.blocksRoom
    if (blocks && status !== 'Resolved' && before.room && before.room.status !== 'maintenance'
        && (!before.blocksRoom || before.status === 'Resolved') && await roomInUse(before.roomId)) {
      return res.status(409).json({ message: OCCUPIED_MSG(before.room.number), code: 'ERR_ROOM_OCCUPIED' })
    }
    if (statusChanged) {
      if (status === 'Resolved') data.resolvedAt = new Date()
      else data.resolvedAt = null
      if (status === 'In Progress' && !before.startedAt) data.startedAt = new Date()
    }
    // A changed priority moves the fix-by time, unless staff set one themselves.
    if (data.priority && data.priority !== before.priority && body.dueAt === undefined && status !== 'Resolved') {
      data.dueAt = defaultDueAt(data.priority, before.createdAt)
    }

    const who = await actorName(req)
    const cost = data.cost ?? before.cost
    // Put the repair cost into the cash book (once per ticket).
    if (expense && cost > 0 && !before.expenseId) {
      const cat = await prisma.expenseCategory.findUnique({ where: { id: expense.categoryId }, select: { id: true } })
      if (!cat) return res.status(400).json({ message: 'Choose a valid expense category.', code: 'ERR_CATEGORY_NOT_FOUND' })
      const now = new Date()
      const place = placeOf({ ...before, bedNo: before.bedNo })
      const row = await prisma.expense.create({
        data: {
          type: 'expense',
          date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12),
          categoryId: cat.id,
          payee: (data.vendor ?? before.vendor) || (data.assignedTo ?? before.assignedTo) || 'Maintenance',
          description: `${before.ticketNo}: ${data.title ?? before.title} (${place})`,
          amount: cost,
          status: 'paid',
          paymentMode: expense.paymentMode || 'cash',
          paidFrom: expense.paidFrom || 'reception',
          reference: before.ticketNo,
          createdById: req.user?.userId || null,
        },
      })
      data.expenseId = row.id
    }

    await prisma.maintenanceRequest.update({ where: { id }, data })

    const events = []
    if (statusChanged) events.push(`Status: ${before.status} → ${status}`)
    if (data.assignedTo !== undefined && data.assignedTo !== before.assignedTo) {
      events.push(data.assignedTo ? `Assigned to ${data.assignedTo}` : 'Unassigned')
    }
    if (data.priority && data.priority !== before.priority) events.push(`Priority: ${before.priority} → ${data.priority}`)
    if (data.blocksRoom !== undefined && data.blocksRoom !== before.blocksRoom) {
      events.push(data.blocksRoom ? 'Room taken out of service' : 'Room back in service')
    }
    if (statusChanged && status === 'Resolved' && (data.resolution ?? before.resolution)) events.push(`Work done: ${data.resolution ?? before.resolution}`)
    if (data.cost !== undefined && data.cost !== before.cost && data.cost > 0) events.push(`Cost: ₹${data.cost.toLocaleString('en-IN')}${data.expenseId ? ' (added to expenses)' : ''}`)
    else if (data.expenseId) events.push('Cost added to expenses')
    for (const content of events) await logEvent(id, who, content)

    await syncRoomBlock(before.roomId)

    // A ticket raised from planned work completes that task when it is resolved.
    if (statusChanged && status === 'Resolved' && before.scheduleId) {
      const sch = await prisma.maintenanceSchedule.findUnique({ where: { id: before.scheduleId } })
      if (sch) await prisma.maintenanceSchedule.update({ where: { id: sch.id }, data: { lastDone: new Date(), nextDue: nextDueFrom(sch.frequency) } })
    }

    const request = await prisma.maintenanceRequest.findUnique({ where: { id }, include })
    res.json({ request })
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ message: 'Ticket not found.' })
    logger.error('updateRequest error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// POST /maintenance/:id/notes
export const addNote = async (req, res) => {
  try {
    const { id } = req.params
    const exists = await prisma.maintenanceRequest.findUnique({ where: { id }, select: { id: true } })
    if (!exists) return res.status(404).json({ message: 'Ticket not found.' })

    await prisma.maintenanceNote.create({ data: { requestId: id, author: await actorName(req), content: req.body.content } })
    const request = await prisma.maintenanceRequest.findUnique({ where: { id }, include })
    res.status(201).json({ request })
  } catch (e) {
    logger.error('addNote error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// DELETE /maintenance/:id
export const deleteRequest = async (req, res) => {
  try {
    const ticket = await prisma.maintenanceRequest.findUnique({ where: { id: req.params.id }, select: { roomId: true } })
    if (!ticket) return res.status(404).json({ message: 'Ticket not found.' })
    await prisma.maintenanceNote.deleteMany({ where: { requestId: req.params.id } })
    await prisma.maintenanceRequest.delete({ where: { id: req.params.id } })
    await syncRoomBlock(ticket.roomId)
    res.json({ message: 'Ticket deleted.' })
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ message: 'Ticket not found.' })
    logger.error('deleteRequest error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// ── Planned work (repeating tasks: AC service, pest control, tank cleaning…) ──

const FREQ_MONTHS = { Monthly: 1, Quarterly: 3, 'Half-Yearly': 6, Yearly: 12 }
// Next due date, counted from the day the task was done.
export const nextDueFrom = (frequency, from = new Date()) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12)
  if (frequency === 'Weekly') d.setDate(d.getDate() + 7)
  else if (frequency === 'Fortnightly') d.setDate(d.getDate() + 14)
  else d.setMonth(d.getMonth() + (FREQ_MONTHS[frequency] || 1))
  return d
}
const noon = (v) => { const d = new Date(v); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12) }

// GET /maintenance/schedule
export const getSchedules = async (req, res) => {
  try {
    const schedules = await prisma.maintenanceSchedule.findMany({ orderBy: { nextDue: 'asc' } })
    // Tickets still open for each task, so the list can show "ticket raised".
    const open = await prisma.maintenanceRequest.findMany({
      where: { scheduleId: { in: schedules.map((s) => s.id) }, status: { not: 'Resolved' } },
      select: { scheduleId: true, ticketNo: true },
    })
    const byTask = Object.fromEntries(open.map((o) => [o.scheduleId, o.ticketNo]))
    res.json({ schedules: schedules.map((s) => ({ ...s, openTicketNo: byTask[s.id] || null })) })
  } catch (e) {
    logger.error('getSchedules error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

const scheduleData = (b) => {
  const data = {}
  for (const k of ['roomType', 'task', 'frequency']) if (b[k] !== undefined) data[k] = b[k]
  for (const k of ['assignedTo', 'notes']) if (b[k] !== undefined) data[k] = b[k]?.trim() || null
  if (b.nextDue !== undefined) data.nextDue = noon(b.nextDue)
  if (b.lastDone !== undefined) data.lastDone = b.lastDone ? noon(b.lastDone) : null
  if (b.active !== undefined) data.active = !!b.active
  return data
}

// POST /maintenance/schedule
export const createSchedule = async (req, res) => {
  try {
    const schedule = await prisma.maintenanceSchedule.create({ data: scheduleData(req.body) })
    res.status(201).json({ schedule })
  } catch (e) {
    logger.error('createSchedule error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// PUT /maintenance/schedule/:id
export const updateSchedule = async (req, res) => {
  try {
    const schedule = await prisma.maintenanceSchedule.update({ where: { id: req.params.id }, data: scheduleData(req.body) })
    res.json({ schedule })
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ message: 'Task not found.' })
    logger.error('updateSchedule error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// DELETE /maintenance/schedule/:id
export const deleteSchedule = async (req, res) => {
  try {
    await prisma.maintenanceSchedule.delete({ where: { id: req.params.id } })
    res.json({ message: 'Task deleted.' })
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ message: 'Task not found.' })
    logger.error('deleteSchedule error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// POST /maintenance/schedule/:id/done — done today (or on doneOn); next date moves on.
export const completeSchedule = async (req, res) => {
  try {
    const sch = await prisma.maintenanceSchedule.findUnique({ where: { id: req.params.id } })
    if (!sch) return res.status(404).json({ message: 'Task not found.' })
    const done = req.body?.doneOn ? noon(req.body.doneOn) : new Date()
    const schedule = await prisma.maintenanceSchedule.update({
      where: { id: sch.id }, data: { lastDone: done, nextDue: nextDueFrom(sch.frequency, done) },
    })
    res.json({ schedule })
  } catch (e) {
    logger.error('completeSchedule error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}

// POST /maintenance/schedule/:id/ticket — raise a ticket for the task.
export const ticketFromSchedule = async (req, res) => {
  try {
    const sch = await prisma.maintenanceSchedule.findUnique({ where: { id: req.params.id } })
    if (!sch) return res.status(404).json({ message: 'Task not found.' })
    const dup = await prisma.maintenanceRequest.findFirst({ where: { scheduleId: sch.id, status: { not: 'Resolved' } }, select: { ticketNo: true } })
    if (dup) return res.status(409).json({ message: `Ticket ${dup.ticketNo} is already open for this task.`, code: 'ERR_TICKET_OPEN' })

    const ticketNo = await generateTicketNo()
    const now = new Date()
    const created = await prisma.maintenanceRequest.create({
      data: {
        ticketNo,
        area: sch.roomType,
        category: 'Other',
        issueType: 'Other',
        title: sch.task,
        description: sch.notes || null,
        priority: 'Medium',
        reportedBy: 'Planned work',
        assignedTo: sch.assignedTo || null,
        dueAt: sch.nextDue > now ? sch.nextDue : defaultDueAt('Medium'),
        scheduleId: sch.id,
      },
    })
    await logEvent(created.id, await actorName(req), `Raised from planned work (${sch.frequency})`)
    const request = await prisma.maintenanceRequest.findUnique({ where: { id: created.id }, include })
    res.status(201).json({ request })
  } catch (e) {
    logger.error('ticketFromSchedule error', { error: e.message })
    res.status(500).json({ message: 'Internal server error.' })
  }
}
