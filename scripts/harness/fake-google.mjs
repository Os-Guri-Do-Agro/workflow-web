// Google Calendar FALSO para o harness do agendamento (spec central/03) e da
// reunião com o time (spec central/06). Node puro, sem dependência. A API só
// fala com ele quando sobe com HARNESS_GOOGLE_API_URL=http://127.0.0.1:<porta>
// (lido só fora de produção, e só apontando para 127.0.0.1/localhost:
// src/auth/google.service.ts).
//
// Várias pessoas: no harness o token de acesso é
// `harness-access-token:<refresh token da pessoa>`. O refresh token cadastrado
// por POST /__control/users diz QUEM está chamando (e-mail, fuso, agendas);
// token desconhecido (ou o antigo `harness-access-token`) é o anfitrião padrão,
// que é o comportamento de antes (booking-calendly-e2e).
//
// O que imita (o subconjunto que o agendamento usa, nos caminhos do googleapis):
//   POST   /calendar/v3/freeBusy                    (por pessoa: eventos dela e convites)
//   GET    /calendar/v3/users/me/calendarList
//   GET    /calendar/v3/calendars/primary           (id = e-mail, timeZone da pessoa)
//   POST   /calendar/v3/calendars/primary/events    (id do cliente: 409 se repetir)
//   GET    /calendar/v3/calendars/primary/events    (lista para o sync)
//   GET    /calendar/v3/calendars/primary/events/:id
//   PATCH  /calendar/v3/calendars/primary/events/:id  (só o dono)
//   DELETE /calendar/v3/calendars/primary/events/:id  (dono cancela; convidado recusa)
//
// Controle (para o roteiro montar o que o Google real não deixa sob demanda):
//   GET  /__control/state                 eventos e chamadas recebidas (com `user`)
//   POST /__control/reset
//   POST /__control/users  { users: [{ token, email, timeZone?, calendars? }] }
//   POST /__control/fail   { match, mode: 503|"commit-503"|"drop", times }
//                          commit-503 = cria o evento E responde 503 (resposta perdida)
//   POST /__control/busy   { calendarId, start, end }   ocupado extra numa agenda
//                          (calendarId = e-mail da pessoa para a agenda principal dela;
//                          "primary" = a do anfitrião padrão)
//   POST /__control/move   { id, start, end }           o dono arrastou no Google
//   POST /__control/delete { id }                       o dono apagou no Google
//   POST /__control/meet   { pending: true|false }      salas nascem pendentes
//   POST /__control/meet-ready { id }                   sala pendente fica pronta
//
// Uso: node fake-google.mjs [porta]   (padrão 54361)
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'

const PORT = Number(process.argv[2] ?? 54361)
const EMAIL = 'anfitriao@nevo.test'
const TOKEN_PREFIX = 'harness-access-token:'

const CALENDARS = [
  { id: EMAIL, summary: EMAIL, primary: true, accessRole: 'owner' },
  { id: 'familia@group.calendar.google.com', summary: 'Família', accessRole: 'owner' },
  { id: 'feriados@group.v.calendar.google.com', summary: 'Feriados no Brasil', accessRole: 'reader' },
]
const DEFAULT_USER = { email: EMAIL, timeZone: 'America/Sao_Paulo', calendars: CALENDARS }

let state
function reset() {
  state = { events: new Map(), busy: [], calls: [], faults: [], meetPending: false, syncSeq: 0, users: new Map() }
}
reset()

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(body === undefined ? '' : JSON.stringify(body))
}
const gError = (res, status, message) =>
  json(res, status, { error: { code: status, message, errors: [{ reason: message, message }] } })

function readBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        resolve({})
      }
    })
  })
}

/** Quem está chamando, pelo token de acesso do harness. */
function userOf(req) {
  const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  if (auth.startsWith(TOKEN_PREFIX)) {
    const found = state.users.get(auth.slice(TOKEN_PREFIX.length))
    if (found) return found
  }
  return DEFAULT_USER
}

const calendarsOf = (user) =>
  user.calendars ?? [{ id: user.email, summary: user.email, primary: true, accessRole: 'owner' }]

/** O dono vê; o convidado vê enquanto não recusou. */
function visibleTo(e, email) {
  if (e.owner === email) return true
  return (e.attendees ?? []).some((a) => a.email === email && a.responseStatus !== 'declined')
}

/** Falha programada para esta chamada? Consome uma vez. */
function takeFault(key) {
  const fault = state.faults.find((f) => key.includes(f.match) && f.times > 0)
  if (!fault) return null
  fault.times -= 1
  return fault.mode
}

const meetLink = () => `https://meet.google.com/fak-${randomBytes(2).toString('hex')}-${randomBytes(2).toString('hex')}`

function publicEvent(e) {
  return {
    kind: 'calendar#event',
    id: e.id,
    status: e.status,
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: e.start,
    end: e.end,
    organizer: { email: e.owner, self: undefined },
    attendees: e.attendees,
    hangoutLink: e.hangoutLink ?? undefined,
    conferenceData: e.conference
      ? {
          createRequest: { status: { statusCode: e.hangoutLink ? 'success' : 'pending' } },
          entryPoints: e.hangoutLink ? [{ entryPointType: 'video', uri: e.hangoutLink }] : [],
        }
      : undefined,
    extendedProperties: e.extendedProperties,
    updated: new Date(e.updatedAt).toISOString(),
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const path = url.pathname
  const key = `${req.method} ${path}`
  const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {}

  // ─── Controle ──────────────────────────────────────────────────────────────
  if (path.startsWith('/__control/')) {
    const what = path.slice('/__control/'.length)
    if (what === 'state') {
      return json(res, 200, {
        events: [...state.events.values()].map((e) => ({ ...publicEvent(e), owner: e.owner })),
        calls: state.calls,
        busy: state.busy,
      })
    }
    if (what === 'reset') {
      reset()
      return json(res, 200, { ok: true })
    }
    if (what === 'users') {
      for (const u of body.users ?? []) {
        if (!u?.token || !u?.email) continue
        state.users.set(String(u.token), {
          email: String(u.email),
          timeZone: u.timeZone ?? 'America/Sao_Paulo',
          calendars: Array.isArray(u.calendars) ? u.calendars : undefined,
        })
      }
      return json(res, 200, { ok: true, users: state.users.size })
    }
    if (what === 'fail') {
      state.faults.push({ match: String(body.match ?? ''), mode: body.mode ?? 503, times: Number(body.times ?? 1) })
      return json(res, 200, { ok: true })
    }
    if (what === 'busy') {
      // "primary" sem dono = a agenda principal do anfitrião padrão (contrato de antes).
      const calendarId = !body.calendarId || body.calendarId === 'primary' ? EMAIL : String(body.calendarId)
      state.busy.push({ calendarId, start: body.start, end: body.end })
      return json(res, 200, { ok: true })
    }
    if (what === 'move' || what === 'delete' || what === 'meet-ready') {
      const e = state.events.get(body.id)
      if (!e) return json(res, 404, { error: 'evento não existe' })
      if (what === 'move') {
        e.start = { dateTime: new Date(body.start).toISOString() }
        e.end = { dateTime: new Date(body.end).toISOString() }
      } else if (what === 'delete') {
        e.status = 'cancelled'
      } else {
        e.hangoutLink = meetLink()
      }
      e.updatedAt = Date.now()
      return json(res, 200, publicEvent(e))
    }
    if (what === 'meet') {
      state.meetPending = !!body.pending
      return json(res, 200, { ok: true })
    }
    return json(res, 404, { error: 'controle desconhecido' })
  }

  const user = userOf(req)
  state.calls.push({ method: req.method, path, query: Object.fromEntries(url.searchParams), body, user: user.email, at: Date.now() })
  const fault = takeFault(key)
  if (fault === 'drop') {
    req.socket.destroy()
    return
  }
  if (fault && fault !== 'commit-503') return gError(res, Number(fault) || 503, 'backendError')

  // ─── Calendar API ──────────────────────────────────────────────────────────
  if (req.method === 'POST' && path === '/calendar/v3/freeBusy') {
    const min = Date.parse(body.timeMin)
    const max = Date.parse(body.timeMax)
    const own = calendarsOf(user)
    const calendars = {}
    for (const item of body.items ?? []) {
      const id = item.id
      const isPrimary = id === 'primary' || id === user.email
      const known = isPrimary || own.some((c) => c.id === id)
      if (!known) {
        calendars[id] = { errors: [{ domain: 'global', reason: 'notFound' }], busy: [] }
        continue
      }
      const busy = []
      if (isPrimary) {
        for (const e of state.events.values()) {
          if (e.status === 'cancelled' || !visibleTo(e, user.email)) continue
          const s = Date.parse(e.start.dateTime)
          const t = Date.parse(e.end.dateTime)
          if (s < max && t > min) busy.push({ start: new Date(s).toISOString(), end: new Date(t).toISOString() })
        }
      }
      const target = isPrimary ? user.email : id
      for (const b of state.busy) {
        if (b.calendarId === target && Date.parse(b.start) < max && Date.parse(b.end) > min) {
          busy.push({ start: new Date(b.start).toISOString(), end: new Date(b.end).toISOString() })
        }
      }
      calendars[id] = { busy }
    }
    return json(res, 200, { kind: 'calendar#freeBusy', timeMin: body.timeMin, timeMax: body.timeMax, calendars })
  }

  if (req.method === 'GET' && path === '/calendar/v3/users/me/calendarList') {
    return json(res, 200, { kind: 'calendar#calendarList', items: calendarsOf(user) })
  }

  if (req.method === 'GET' && path === '/calendar/v3/calendars/primary') {
    return json(res, 200, { kind: 'calendar#calendar', id: user.email, summary: user.email, timeZone: user.timeZone })
  }

  const events = '/calendar/v3/calendars/primary/events'
  if (req.method === 'POST' && path === events) {
    const id = body.id ?? randomBytes(10).toString('hex')
    if (state.events.has(id)) return gError(res, 409, 'duplicate')
    const conference = !!body.conferenceData?.createRequest
    const e = {
      id,
      owner: user.email,
      status: 'confirmed',
      summary: body.summary,
      description: body.description,
      location: body.location,
      start: body.start,
      end: body.end,
      attendees: (body.attendees ?? []).map((a) => ({ ...a, responseStatus: 'needsAction' })),
      conference,
      hangoutLink: conference && !state.meetPending ? meetLink() : null,
      extendedProperties: body.extendedProperties,
      updatedAt: Date.now(),
    }
    state.events.set(id, e)
    if (fault === 'commit-503') return gError(res, 503, 'backendError')
    return json(res, 200, publicEvent(e))
  }

  if (req.method === 'GET' && path === events) {
    state.syncSeq += 1
    return json(res, 200, {
      kind: 'calendar#events',
      items: [...state.events.values()].filter((e) => visibleTo(e, user.email)).map(publicEvent),
      nextSyncToken: `sync-${state.syncSeq}`,
    })
  }

  if (path.startsWith(`${events}/`)) {
    const id = decodeURIComponent(path.slice(events.length + 1))
    const e = state.events.get(id)
    const mine = !!e && e.owner === user.email
    if (req.method === 'GET') {
      if (!e || (!mine && !visibleTo(e, user.email))) return gError(res, 404, 'notFound')
      return json(res, 200, publicEvent(e))
    }
    if (req.method === 'PATCH') {
      if (!e || e.status === 'cancelled' || !visibleTo(e, user.email)) return gError(res, 404, 'notFound')
      if (!mine) return gError(res, 403, 'forbiddenForNonOrganizer')
      if (body.start) e.start = body.start
      if (body.end) e.end = body.end
      if (body.description !== undefined) e.description = body.description
      e.updatedAt = Date.now()
      return json(res, 200, publicEvent(e))
    }
    if (req.method === 'DELETE') {
      if (!e || (!mine && !visibleTo(e, user.email))) return gError(res, 404, 'notFound')
      if (!mine) {
        // Convidado apagando da própria agenda: recusa o convite.
        for (const a of e.attendees ?? []) if (a.email === user.email) a.responseStatus = 'declined'
        e.updatedAt = Date.now()
        res.writeHead(204)
        return res.end()
      }
      if (e.status === 'cancelled') return gError(res, 410, 'deleted')
      e.status = 'cancelled'
      e.updatedAt = Date.now()
      res.writeHead(204)
      return res.end()
    }
  }

  return gError(res, 404, `rota não simulada: ${key}`)
})

server.listen(PORT, '127.0.0.1', () => console.log(`[fake-google] http://127.0.0.1:${PORT}`))
