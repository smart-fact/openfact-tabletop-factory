/* The OpenFACT station protocol, version 1: the client in JavaScript.
   Runs in a browser and in Node 20 or later, and works as text inside a single-file page, where it
   becomes the global OpenFactStation. README.md describes the protocol; client.py is the same in Python. */
;(function () {
'use strict'
const PROTOCOL = 'openfact.station/1'
const LABEL = 'OFSTATION-V1'
const ROOT = '/api/stations/v1'
const MOST_WAITING = 10000
const MOST_SENT = 10000
const KEEP_SENT = 30 * 24 * 3600 * 1000
const MOST_BYTES = 65536
const MOST_EVENTS = 50
const PATIENCE = 10000 // milliseconds for one call

/* Every refusal and failure is one of these: `code` for the program, the message for a person.
   Codes from the server are those of the protocol. The client adds no_answer, not_confirmed,
   full, store_held, unsafe_store, other_server, address, closed and unsupported. */
class StationError extends Error {
  constructor(code, words, more) {
    super(words)
    Object.assign(this, { name: 'StationError', code, ...more })
  }
}
const invalid = words => new StationError('invalid', words)
const no_answer = (words, more) => new StationError('no_answer', words, more)

// ---- Signing ----

const encode = text => new TextEncoder().encode(text)
const base64 = bytes => btoa(String.fromCharCode(...bytes))
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const sha256 = async bytes => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))

const key_id = async public_key => (await sha256(public_key)).slice(0, 16)
const fingerprint = id => id.match(/.{4}/g).join(' ')

async function signed_text({ method, path, key_id, timestamp, nonce, body }) {
  return [LABEL, method.toUpperCase(), path, key_id, timestamp, nonce, await sha256(body)].join('\n')
}

/* The four headers. key is {public, private}: 32 bytes and a CryptoKey. */
async function sign(key, { method, path, timestamp, nonce, body }) {
  nonce ||= base64(crypto.getRandomValues(new Uint8Array(24))).replace(/\+/g, '-').replace(/\//g, '_')
  const id = await key_id(key.public)
  const text = await signed_text({ method, path, key_id: id, timestamp, nonce, body })
  const signature = await crypto.subtle.sign('Ed25519', key.private, encode(text))
  return { 'OF-Station-Key': id, 'OF-Station-Timestamp': String(timestamp), 'OF-Station-Nonce': nonce, 'OF-Station-Signature': base64(new Uint8Array(signature)) }
}

/* The server as a person entered it, without a last slash. */
function address(given) {
  const wrong = words => new StationError('address', words)
  let url
  try { url = new URL(given.trim()) } catch { throw wrong('Enter the whole address, starting with https://') }
  const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && here)) throw wrong('The address must start with https://. Plain http is only for this computer.')
  if (url.username || url.password || /[?#]/.test(given)) throw wrong('The address must not hold a password, a question mark or a #.')
  return url.origin + url.pathname.replace(/\/+$/, '')
}

// ---- What the server may answer ----

/* A shape is a list of allowed words, a test, [one shape] for a list, or an object of shapes. A field that
   is not in the shape is ignored; one that is missing makes the whole answer no answer. */
const text = v => typeof v === 'string'
const count = v => Number.isInteger(v) && v >= 0
const when = v => text(v) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !isNaN(Date.parse(v))
const link = v => text(v) && /^https?:\/\//.test(v)
const maybe = shape => v => v === null || fits(v, shape)
const words = new Set(['ready', 'held', 'elsewhere', 'unknown', 'ambiguous', 'not_confirmed'])
const STATION = { id: text, name: text }
const FRESH = { as_of: when, valid_until: when, ask_again_seconds: count }
const SHAPES = {
  enrol: { state: new Set(['waiting']), fingerprint: text, station: STATION },
  me: { state: new Set(['waiting', 'active', 'revoked']), station: STATION, place: maybe({ site: text, bench: text }),
    heartbeat_seconds: count, offers: [text], send_again_after: maybe(count), server_time: when },
  events: { results: [{ id: text, result: new Set(['accepted', 'already_held', 'refused']), code: maybe(text), words: maybe(text) }], server_time: when },
  status: { id: text, answer: words, words: text, job: maybe({ label: text, lines: [text] }), ...FRESH },
  queue: { jobs: [{ label: text, answer: words, words: text }], ...FRESH },
  sign_in: { id: text, url: link, check: v => text(v) && /^\d{2,6}$/.test(v), expires_at: when, ask_again_seconds: count },
  sign_in_state: { state: new Set(['waiting', 'signed_in', 'expired']), person: maybe({ name: text, session: text, ends_at: when }) },
  error: { error: { code: text, words: text, server_time: when } }
}
function fits(v, shape) {
  if (typeof shape === 'function') return shape(v)
  if (shape instanceof Set) return shape.has(v)
  if (Array.isArray(shape)) return Array.isArray(v) && v.every(item => fits(item, shape[0]))
  return v !== null && typeof v === 'object' && Object.keys(shape).every(name => Object.hasOwn(v, name) && fits(v[name], shape[name]))
}

// ---- What an event may hold ----

const length = v => [...v].length
const DATA = {
  'job.presented': {}, 'work.started': {}, 'work.paused': {}, 'work.resumed': {}, 'work.finished': {},
  'work.problem': { words: v => text(v) && length(v) <= 200 },
  'weight.read': { net_g: Number.isInteger, gross_g: Number.isInteger, tare_g: Number.isInteger },
  'station.fault': { words: text }, 'station.cleared': { words: text }
}
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/
/* An ID that sorts by its time. Give it now() of the station, for work that needs one before it is started. */
function ulid(ms) {
  ms = Math.floor(ms)
  let id = ''
  for (let i = 0; i < 10; i++, ms = Math.floor(ms / 32)) id = CROCKFORD[ms % 32] + id
  for (const b of crypto.getRandomValues(new Uint8Array(16))) id += CROCKFORD[b % 32]
  return id
}
function check_code(code) {
  if (!fits(code, { kind: new Set(['tag', 'barcode', 'typed']), value: text }) || !code.value) throw invalid('A code is {kind, value}, its kind tag, barcode or typed.')
  if (code.kind === 'tag' && !/^[0-9A-F]+$/.test(code.value)) throw invalid('A tag is upper-case hexadecimal, its leading zeroes kept.')
  return { kind: code.kind, value: code.value }
}
function check_bay(bay) {
  if (bay !== null && !(Number.isInteger(bay) && bay > 0)) throw invalid('A bay is a whole number from 1, or null.')
  return bay
}

// ---- The station ----

/* wall() can be changed by a person or a time service while the station runs, so time that passes is
   measured on steady(). In some browsers steady() stands still while the computer sleeps: when the wall
   clock has gained more than this on it, the station trusts neither until it hears from the server. */
const CLOCK = { wall: () => Date.now(), steady: () => performance.now() }
const SLEPT = 5000

const NEW = { state: 'new', server: null, key_id: null, number: 0, station: null, place: null, offers: [], heartbeat_seconds: 30, person: null, sign_outs: [],
  send_again_after: null, again: null }

async function open({ server, store, name, kind, software, clock = CLOCK }) {
  const base = address(server)
  const held = await store.open()
  const key = held.key, my_key = await key_id(key.public)
  let kept = { ...NEW, ...held.state } // what outlives a restart
  // An event is {number, text, refused, sent}, and has `steady` while its time is not known. records are those the
  // server has not accepted. sent are those it has, kept in case it is restored from a backup and asks again.
  let records = held.records.filter(r => !r.sent), sent = held.records.filter(r => r.sent)
  for (const r of held.records) kept.number = Math.max(kept.number, r.number)
  if (kept.state === 'new') Object.assign(kept, { server: base, key_id: my_key })
  const other = kept.server !== base ? 'This store belongs to the station at ' + kept.server + '. Use a new one for another server.'
    : kept.key_id !== my_key ? 'The key this store was enrolled with is missing.' : null
  if (other) { await store.close(); throw new StationError('other_server', other) }

  let time = null // what the server last said: {server, spread, wall, steady}
  const shown = new Map() // what each bay shows; a station without bays has one, under null
  let jobs = null, signing = null
  let turns = 0, timer = null, closed = false
  let last = Promise.resolve()
  const listeners = new Set()
  const tell = () => {
    for (const fn of [...listeners]) try { fn() } catch (e) { console.error(e) } // a fault on the screen stops no event
  }

  // One change to the store at a time, each finished before the next begins.
  function alone(fn) {
    const mine = last.then(() => { if (closed) throw new StationError('closed', 'This station was closed.'); return fn() })
    last = mine.catch(() => {})
    return mine
  }
  async function keep(changes) {
    const next = { ...kept, ...changes }
    if (kept.state === 'revoked') next.state = 'revoked'
    if (JSON.stringify(next) === JSON.stringify(kept)) return
    await store.write({ state: next })
    kept = next
  }

  // ---- Time ----

  const mark = () => ({ wall: clock.wall(), steady: clock.steady() })
  const since = m => clock.steady() - m.steady
  const slept = m => clock.wall() - m.wall - since(m) > SLEPT
  const time_known = () => time !== null && !slept(time)
  const now = () => time ? time.server + since(time) : clock.wall()
  const iso = ms => new Date(ms).toISOString()

  async function learn(server_time, sent) {
    time = { server: Date.parse(server_time), spread: clock.steady() - sent.steady, ...mark() }
    // Events of this run that were recorded without the time get it now. None of them has been sent.
    await alone(async () => {
      const changed = records.filter(r => r.steady !== undefined).map(({ steady, ...r }) =>
        ({ ...r, text: JSON.stringify({ ...JSON.parse(r.text), at: iso(now() - (clock.steady() - steady)), time_known: true }) }))
      if (!changed.length) return
      await store.write({ put: changed })
      const by_number = new Map(changed.map(r => [r.number, r]))
      records = records.map(r => by_number.get(r.number) || r)
    })
  }

  // ---- Calls ----

  /* Sends one signed request. Returns the answer, or throws a StationError: one of the protocol's
     refusals, or no_answer for everything that is not the format. */
  /* Without an answer everything waits, and the patient tasks ever longer. When any other call is answered again
     the server is back, and they go at once: a station that is heard must not be behind with its events. A server
     that gives no answer about events alone is left its time. */
  let out = false, returns = 0
  const patiently = path => path === '/events' || path === '/sign-outs'
  function answered(path) {
    if (!out || patiently(path)) return
    out = false
    returns++
    for (const t of Object.values(tasks)) if (t.lost) t.due = 0
  }
  async function call(method, path, body, status, shape, again = true) {
    if (kept.state === 'revoked') throw new StationError('station_revoked', 'This station was revoked.')
    if (path !== '/me' && path !== '/enrol' && !time_known()) await me()
    const url = base + ROOT + path, bytes = encode(body), sent = mark()
    let response, answer
    try {
      const headers = await sign(key, { method, path: new URL(url).pathname, timestamp: Math.floor(now() / 1000), body: bytes })
      if (body) headers['Content-Type'] = 'application/json'
      response = await fetch(url, { method, headers, body: body ? bytes : undefined, redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) })
      const received = await response.arrayBuffer()
      if (received.byteLength > MOST_BYTES) throw Error('too long')
      answer = new TextDecoder('utf-8', { fatal: true }).decode(received)
    } catch (e) {
      out ||= !patiently(path)
      throw no_answer('The server could not be reached.', { cause: e })
    }
    if (response.status === status && !shape) return null
    try { answer = JSON.parse(answer) } catch { answer = null }
    if (response.status === status && fits(answer, shape)) {
      answered(path)
      if (answer.server_time) await learn(answer.server_time, sent)
      return answer
    }
    const retry_after = wait_asked(response.headers.get('Retry-After'))
    if (response.status < 400 || !fits(answer, SHAPES.error)) {
      out ||= !patiently(path)
      throw no_answer('What answered (HTTP ' + response.status + ') is not a station server.', { retry_after })
    }
    answered(path)
    const { code, words, server_time } = answer.error
    await learn(server_time, sent)
    // A browser may repeat a request by itself when its connection is cut. The server refuses the copy.
    if ((code === 'clock_skew' || code === 'nonce_used') && again) return call(method, path, body, status, shape, false)
    if (code === 'station_revoked' || code === 'station_waiting') await alone(() => keep({ state: code.slice(8) }))
    throw new StationError(code, words, { retry_after })
  }
  function wait_asked(header) {
    if (!header) return 0
    const ms = /^\d+$/.test(header.trim()) ? header * 1000 : Date.parse(header) - now()
    return ms > 0 ? ms : 0
  }

  async function me() {
    const { state, station, place, offers, heartbeat_seconds, send_again_after } = await call('GET', '/me', '', 200, SHAPES.me)
    await alone(async () => {
      await keep({ state, station, place, offers, heartbeat_seconds: Math.max(5, heartbeat_seconds), ...sending_again(send_again_after) })
      await forget()
    })
    tasks.me.problem = null
    tell()
    return api.state()
  }

  async function enrol(code) {
    code = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
    if (!/^[0-9A-HJKMNP-TV-Z]{12}$/.test(code)) throw invalid('An enrolment code has 12 letters and digits.')
    const body = JSON.stringify({ protocol: PROTOCOL, code, public_key: base64(key.public), name, kind, software })
    try {
      const answer = await call('POST', '/enrol', body, 202, SHAPES.enrol)
      if (answer.fingerprint !== fingerprint(my_key)) throw no_answer('The server answered with another key\'s fingerprint.')
      await alone(() => keep({ state: 'waiting', station: answer.station }))
      tell()
    } catch (e) {
      // The code may have been taken and its answer lost. Then the server knows this key.
      if (e.code !== 'no_answer' && e.code !== 'code_not_accepted') throw e
      await me().catch(() => { throw e })
    }
    return api.state()
  }

  // ---- Events ----

  const waiting = () => records.filter(r => !r.refused)

  async function record(type, { code = null, bay = null, work = null, data = {}, unconfirmed = false } = {}) {
    if (!Object.hasOwn(DATA, type)) throw invalid('There is no event type ' + type + '.')
    if (code || type === 'job.presented') code = check_code(code)
    check_bay(bay)
    if (!fits(data, DATA[type])) throw invalid('The data of ' + type + ' is ' + (Object.keys(DATA[type]).join(', ') || 'an object') + '.')
    const answer = api.answer(bay)
    const about = answer?.answer && (!code || same(code, answer.code)) ? answer : null
    const told = about && { answer: about.answer, confirmed: about.confirmed }
    const at_work = type.startsWith('work.'), someone = person()
    if (at_work && !someone) throw new StationError('person_needed', 'Sign in to record work.')
    if (type === 'work.started') {
      if (!told?.confirmed && !unconfirmed) throw new StationError('not_confirmed', 'The status of this job is not confirmed. A person must choose to start without it.')
      work ||= ulid(now())
    }
    if (at_work ? !ULID.test(work) : work) throw invalid('Work events, and no others, carry the ID their work.started was given.')
    const moment = clock.steady(), known = time_known(), at = now()
    const event = await alone(async () => {
      if (waiting().length >= MOST_WAITING) throw new StationError('full', 'This station holds 10,000 events it could not send. It records no more until it can.')
      const number = kept.number + 1
      const made = { id: ulid(at), number, at: iso(at), time_known: known, type, code, bay, person: someone ? someone.session : null, work, told, data }
      const r = { number, text: JSON.stringify(made), refused: null, sent: null }
      if (encode('{"events":[' + r.text + ']}').length > MOST_BYTES) throw invalid('This event is larger than 64 KiB.')
      await store.write({ put: [r] })
      kept = { ...kept, number }
      records.push(known ? r : { ...r, steady: moment })
      return JSON.parse(r.text)
    })
    tell()
    tick()
    return event
  }

  /* A person has seen a refused event. Nothing else ever takes one off the list. */
  async function clear_refused(id) {
    await alone(async () => {
      const seen = records.find(r => r.refused && JSON.parse(r.text).id === id)
      if (!seen) return
      await store.write({ drop: [seen.number] })
      records = records.filter(r => r !== seen)
    })
    tell()
  }

  /* A server restored from a backup names the last number it still has. What was sent after it goes again,
     once for each new number; `again` says how far that has come, through a restart too. */
  function sending_again(after) {
    if (after === null || after === kept.send_again_after) return {}
    const from = kept.again ? Math.min(kept.again.after, after) : after
    const upto = sent.length ? sent.at(-1).number : 0
    return { send_again_after: after, again: from < upto ? { after: from, upto } : null }
  }
  async function forget() {
    if (!time_known()) return
    const old = new Set(sent.filter((r, i) => r.sent < now() - KEEP_SENT || i < sent.length - MOST_SENT).map(r => r.number))
    if (!old.size) return
    await store.write({ drop: [...old] })
    sent = sent.filter(r => !old.has(r.number))
  }

  async function send() {
    if (!time_known()) await me()
    const batch = [], again = kept.again
    const before = again ? sent.filter(r => r.number > again.after && r.number <= again.upto) : []
    let size = 12
    for (const r of [...before, ...waiting()]) {
      size += encode(r.text).length + 1
      if (batch.length === MOST_EVENTS || size > MOST_BYTES) break
      if (r.steady !== undefined) break // its content may still change, and what was sent never does
      batch.push(r)
    }
    if (!batch.length) return again ? alone(() => keep({ again: null })) : null
    const { results } = await call('POST', '/events', '{"events":[' + batch.map(r => r.text).join(',') + ']}', 200, SHAPES.events)
    const ids = batch.map(r => JSON.parse(r.text).id)
    if (results.length !== ids.length || results.some((r, i) => r.id !== ids[i])) throw no_answer('The server answered about other events.')
    await alone(async () => {
      const refused = [], accepted = []
      batch.forEach((r, i) => {
        const { result, code, words } = results[i]
        if (result === 'refused') refused.push({ ...r, sent: null, refused: { code, words } })
        else if (!r.sent) accepted.push({ ...r, sent: now() })
      })
      const next = { ...kept }, last = batch.at(-1).number
      if (again && kept.again === again) next.again = last < again.upto ? { ...again, after: last } : null
      await store.write({ state: next, put: [...refused, ...accepted] }) // with the last number, which must outlive the events
      kept = next
      const moved = new Set([...refused, ...accepted].map(r => r.number)), stay = r => !moved.has(r.number)
      records = [...records.filter(stay), ...refused].sort((a, b) => a.number - b.number)
      sent = [...sent.filter(stay), ...accepted]
      await forget()
    })
    tell()
  }

  // ---- Status and queue ----

  const same = (a, b) => a.kind === b.kind && a.value === b.value

  /* What the screen gets. `confirmed` is worked out each time it is read: the newest answer came from the
     server, is not not_confirmed, and is still valid. `lasts` is how long that is, from when the question was sent. */
  function view(fields, sent, lasts, newest) {
    const made = { ...fields }
    Object.defineProperty(made, 'confirmed', { enumerable: true, get: () => kept.state === 'active' && made.answer !== 'not_confirmed' && newest(made) && since(sent) < lasts && !slept(sent) })
    return Object.freeze(made)
  }
  function lasting({ as_of, valid_until }, sent) {
    const until = Date.parse(valid_until)
    return Math.min(60000, until - Date.parse(as_of), until - now() - (time?.spread || 0) + since(sent))
  }
  const pace = seconds => Math.min(30, Math.max(5, seconds))
  const may = offer => kept.state === 'active' && kept.offers.includes(offer)

  function presented(code, bay) {
    const blank = { code, bay, id: null, answer: null, words: null, job: null, as_of: null }
    const about = { code, bay, newest: 0, again: 10, view: view(blank, mark(), 0, () => false) }
    about.task = task(() => may('status'), () => status(about), () => about.again)
    return about
  }
  function show(about, turn, { id, answer, words, job, as_of, valid_until, ask_again_seconds }, sent) {
    about.newest = turn
    about.again = pace(ask_again_seconds)
    about.view = view({ code: about.code, bay: about.bay, id, answer, words, job, as_of }, sent, lasting({ as_of, valid_until }, sent), v => shown.get(about.bay)?.view === v)
  }

  async function ask(code, bay = null) {
    code = check_code(code)
    check_bay(bay)
    let about = shown.get(bay)
    if (!about || !same(about.code, code)) {
      shown.set(bay, about = presented(code, bay))
      tell()
    }
    await run(about.task)
    return api.answer(bay)
  }
  async function status(about) {
    if (!may('status')) return
    const turn = ++turns, sent = mark()
    const answer = await call('POST', '/status', JSON.stringify({ code: about.code, bay: about.bay }), 200, SHAPES.status)
    if (turn < about.newest) return // a newer answer is on the screen; if another code is, `about` is not shown any more
    show(about, turn, answer, sent)
  }

  /* Puts a tag on a job, or takes it off when job is null. replace is true only when a person has been told
     that the tag is in use and chose to go on. It is never kept for later: it works now, or it throws.
     The answer is shown where the tag is; a tag shown nowhere is presented without a bay. */
  async function tag(tag, job, replace = false) {
    const code = check_code({ kind: 'tag', value: tag })
    if (job !== null && (job = check_code(job)).kind === 'tag') throw invalid('A job is named by its barcode or its typed number.')
    const showing = () => [...shown.values()].filter(about => same(about.code, code))
    const someone = person(), before = shown.get(null), somewhere = showing().length, sent = mark()
    if (!someone) throw new StationError('person_needed', 'Sign in to put a tag on a job.')
    const answer = await call('POST', '/tags', JSON.stringify({ tag, job, session: someone.session, replace }), 200, SHAPES.status)
    const places = showing()
    if (!places.length) {
      places.push(presented(code, null))
      if (!somewhere && shown.get(null) === before) shown.set(null, places[0]) // unless the screen changed meanwhile
    }
    for (const about of places) {
      show(about, ++turns, answer, sent) // newer than any status asked before this moment
      about.task.due = sent.steady + about.again * 1000
    }
    tell()
    return places[0].view
  }
  function clear(bay = null) {
    shown.delete(bay)
    tell()
  }

  async function queue() {
    jobs ||= { newest: 0, again: 10, view: null }
    await run(tasks.queue)
    return api.jobs()
  }
  async function ask_queue() {
    if (!may('queue')) return
    const turn = ++turns, sent = mark()
    const answer = await call('GET', '/queue', '', 200, SHAPES.queue)
    if (turn < jobs.newest) return
    jobs = { newest: turn, again: pace(answer.ask_again_seconds),
      view: view({ jobs: answer.jobs, as_of: answer.as_of }, sent, lasting(answer, sent), v => jobs.view === v) }
  }

  // ---- Who is at the station ----

  const person = () => kept.person && Date.parse(kept.person.ends_at) > now() ? kept.person : null

  async function sign_in() {
    const { id, url, check, expires_at, ask_again_seconds } = await call('POST', '/sign-ins', '{}', 201, SHAPES.sign_in)
    signing = { id, url, check, expires_at, again: Math.max(1, ask_again_seconds) }
    tasks.sign_in.due = clock.steady() + signing.again * 1000
    tell()
    return api.state().sign_in
  }
  async function check_sign_in() {
    const mine = signing
    if (!mine) return person()
    const answer = await call('GET', '/sign-ins/' + encodeURIComponent(mine.id), '', 200, SHAPES.sign_in_state)
    if (answer.state === 'signed_in' && !answer.person) throw no_answer('The server signed in nobody.')
    if (signing !== mine || answer.state === 'waiting') return person()
    if (answer.state === 'signed_in') await alone(() => keep({ person: answer.person, sign_outs: leaving(answer.person.session) }))
    signing = null
    tell()
    return person()
  }
  // The sessions the server has still to hear are over.
  const leaving = next => kept.person && kept.person.session !== next ? [...kept.sign_outs, kept.person.session] : kept.sign_outs

  async function sign_out() {
    signing = null
    await alone(() => keep({ person: null, sign_outs: leaving(null) }))
    tell()
    tick()
  }
  async function send_sign_out() {
    const [session] = kept.sign_outs
    await call('POST', '/sign-outs', JSON.stringify({ session }), 204, null).catch(e => { if (e.code !== 'invalid') throw e })
    await alone(() => keep({ sign_outs: kept.sign_outs.filter(s => s !== session) }))
  }

  // ---- Background work ----

  /* Each task runs when it is wanted and due, and one it has under way is finished first. `next` is the
     wait in seconds after it went well. After a failure events and sign-outs wait 5 seconds, doubling to
     5 minutes, or until the server is back; the others go on at their own pace. Retry-After is obeyed by all. */
  const active = () => kept.state === 'active'
  const task = (wanted, work, next, patient) => ({ wanted, work, next, patient, due: 0, failed: 0, busy: 0, lost: false, problem: null })
  const tasks = {
    me: task(() => active() || kept.state === 'waiting', me, () => kept.heartbeat_seconds),
    events: task(() => active() && (kept.again || records.some(r => !r.refused)), send, () => 0, true),
    queue: task(() => jobs && may('queue'), ask_queue, () => jobs.again),
    sign_in: task(() => signing && active(), check_sign_in, () => signing?.again || 0),
    sign_outs: task(() => active() && kept.sign_outs.length, send_sign_out, () => 0, true)
  }
  const all_tasks = () => [...Object.values(tasks), ...[...shown.values()].map(about => about.task)]
  let seen = '', awake = mark()

  function tick() {
    if (!timer) return
    const all = all_tasks()
    if (slept(awake)) for (const t of all) if (!t.failed) t.due = 0
    awake = mark()
    for (const t of all) if (!t.busy && t.wanted() && clock.steady() >= t.due) run(t)
    // An answer that is no longer confirmed, or a session that ended, is a change the screen must hear of.
    const seeing = [...[...shown.values()].map(about => about.view.confirmed), jobs?.view?.confirmed, person()?.session].join()
    if (seeing !== seen) { seen = seeing; tell() }
  }
  async function run(t) {
    const began = clock.steady(), before = returns
    t.busy++
    try {
      await t.work()
      Object.assign(t, { failed: 0, lost: false, problem: null, due: began + t.next() * 1000 })
    } catch (e) {
      const wait = t.patient ? Math.min(300, 5 * 2 ** t.failed) * (1 + Math.random() / 5) : t.next()
      t.failed++
      t.lost = Boolean(t.patient) && e.code === 'no_answer' && !e.retry_after
      t.due = t.lost && returns !== before ? 0 : clock.steady() + Math.max(wait * 1000, e.retry_after || 0) // or it came back meanwhile
      t.problem = { code: e.code || 'failed', words: e.message }
    }
    t.busy--
    if (closed) return
    tell()
    if (!t.failed) tick()
  }

  const api = {
    enrol, me, record, clear_refused, ask, clear, queue, tag, sign_in, check_sign_in, sign_out,
    /* Everything about the station but the answers on its screen. */
    state: () => ({
      state: kept.state, server: base, fingerprint: fingerprint(my_key), station: kept.station, place: kept.place, offers: kept.offers,
      time_known: time_known(), person: person(), sign_in: signing && { url: signing.url, check: signing.check, expires_at: signing.expires_at },
      waiting: waiting().length, refused: records.length - waiting().length, sent: sent.length, full: waiting().length >= MOST_WAITING,
      problem: all_tasks().map(t => t.problem).find(Boolean) || null
    }),
    now, // the server's time in milliseconds, or this computer's while time_known in state() is false
    answer: (bay = null) => shown.get(bay)?.view || null,
    jobs: () => jobs && jobs.view,
    waiting: () => waiting().map(r => JSON.parse(r.text)),
    refused: () => records.filter(r => r.refused).map(r => ({ event: JSON.parse(r.text), ...r.refused })),
    changed(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    start() { timer ||= setInterval(tick, 250); tick() },
    stop() { clearInterval(timer); timer = null },
    async close() {
      if (closed) return
      api.stop()
      await alone(() => { closed = true })
      await store.close()
    }
  }
  return api
}

// ---- Stores ----

/* A store has open(), which takes the lock and returns {key, state, records}; write({state, put, drop}),
   where put replaces records by number and drop lists numbers; and close(). */

const unsupported = e => new StationError('unsupported', 'This station needs Ed25519 keys and cannot make them here. Use an up-to-date browser, on a page from https:// or this computer.', { cause: e })
async function new_key(extractable) {
  try { return await crypto.subtle.generateKey('Ed25519', extractable, ['sign', 'verify']) } catch (e) { throw unsupported(e) }
}
const taken = () => new StationError('store_held', 'This station is already open in another tab or program.')

/* For a browser: IndexedDB. The private key is made so that no script can read it, and one tab at a time
   holds the station. */
function browser_store(name = 'openfact-station') {
  let db, let_go
  const settled = request => new Promise((done, fail) => {
    request.onsuccess = request.oncomplete = () => done(request.result)
    request.onerror = request.onabort = () => fail(request.error)
  })
  return {
    async open() {
      if (!globalThis.crypto?.subtle || !globalThis.navigator?.locks) throw unsupported()
      const got = await new Promise((done, fail) => navigator.locks.request(name, { ifAvailable: true }, lock => {
        done(Boolean(lock))
        return lock && new Promise(end => { let_go = end })
      }).catch(fail))
      if (!got) throw taken()
      try {
        navigator.storage?.persist?.().catch(() => {}) // ask the browser not to clear it when space is short
        const opening = indexedDB.open(name, 1)
        opening.onupgradeneeded = () => { opening.result.createObjectStore('station'); opening.result.createObjectStore('events', { keyPath: 'number' }) }
        db = await settled(opening)
        const get = (from, how, ...what) => settled(db.transaction(from).objectStore(from)[how](...what))
        let key = await get('station', 'get', 'key')
        if (!key) {
          const pair = await new_key(false)
          key = { private: pair.privateKey, public: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) }
          const writing = db.transaction('station', 'readwrite', { durability: 'strict' })
          writing.objectStore('station').put(key, 'key')
          await settled(writing)
        }
        return { key, state: await get('station', 'get', 'state') || null, records: await get('events', 'getAll') }
      } catch (e) { await this.close(); throw e }
    },
    async write({ state, put = [], drop = [] }) {
      const writing = db.transaction(['station', 'events'], 'readwrite', { durability: 'strict' })
      if (state) writing.objectStore('station').put(state, 'state')
      for (const r of put) writing.objectStore('events').put(r)
      for (const number of drop) writing.objectStore('events').delete(number)
      await settled(writing)
    },
    async close() { db?.close(); let_go?.() }
  }
}

/* For Node on Linux or macOS: a folder with key.json, state.json and one file for each event. A file is
   written beside its place, flushed and moved there, so it is complete or not there at all. */
function folder_store(folder) {
  const load = name => require(name) // a bundler for the browser leaves this alone
  const fs = load('node:fs'), path = load('node:path'), net = load('node:net')
  const events = path.join(folder, 'events')
  const file = number => path.join(events, String(number).padStart(12, '0') + '.json')
  let lock

  function flush(where) {
    const opened = fs.openSync(where, 'r')
    try { fs.fsyncSync(opened) } finally { fs.closeSync(opened) }
  }
  function save(where, value) {
    fs.rmSync(where + '.tmp', { force: true })
    fs.writeFileSync(where + '.tmp', JSON.stringify(value), { mode: 0o600, flag: 'wx' })
    flush(where + '.tmp')
    fs.renameSync(where + '.tmp', where)
    flush(path.dirname(where))
  }
  const read = where => fs.existsSync(where) ? JSON.parse(fs.readFileSync(where, 'utf8')) : null

  /* The lock is a local socket in the folder: the system closes it however the program ends. A program
     listens on its own first and then tries the others, so of two that start together at least one sees
     the other. */
  async function hold() {
    const mine = 'hold.' + hex(crypto.getRandomValues(new Uint8Array(3)))
    if (path.join(folder, mine).length > 100) throw new StationError('unsupported', 'The folder\'s path is too long. Use one under 90 characters.')
    lock = net.createServer(s => s.destroy())
    await new Promise((done, fail) => lock.once('error', fail).listen(path.join(folder, mine), done))
    lock.unref()
    for (const name of fs.readdirSync(folder).filter(n => n.startsWith('hold.') && n !== mine)) {
      const alive = await new Promise(done => {
        const s = net.connect(path.join(folder, name), () => { s.destroy(); done(true) })
        s.once('error', () => done(false))
      })
      if (alive) return false
      fs.rmSync(path.join(folder, name), { force: true })
    }
    return fs.existsSync(path.join(folder, mine))
  }

  return {
    async open() {
      const check = (where, directory) => {
        const st = fs.lstatSync(where)
        if ((directory ? !st.isDirectory() : !st.isFile() || st.nlink !== 1) ||
            st.uid !== process.geteuid() || (st.mode & 0o077))
          throw new StationError('unsafe_store', 'Use a private station folder (0700) and files (0600) owned by this user, without links.')
      }
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
      check(folder, true)
      fs.mkdirSync(events, { recursive: true, mode: 0o700 })
      check(events, true)
      if (!await hold()) { await this.close(); throw taken() }
      try {
        for (const name of fs.readdirSync(folder)) {
          if (name === 'key.json' || name === 'state.json') check(path.join(folder, name), false)
        }
        const where = path.join(folder, 'key.json')
        if (!fs.existsSync(where)) {
          const pair = await new_key(true)
          const { kty, crv, d, x } = await crypto.subtle.exportKey('jwk', pair.privateKey)
          save(where, { kty, crv, d, x })
        }
        const jwk = read(where)
        const key = { private: await crypto.subtle.importKey('jwk', jwk, 'Ed25519', false, ['sign']), public: new Uint8Array(Buffer.from(jwk.x, 'base64url')) }
        const names = fs.readdirSync(events).sort()
        for (const name of names) if (name.endsWith('.json')) check(path.join(events, name), false)
        for (const name of names) if (name.endsWith('.tmp')) fs.rmSync(path.join(events, name))
        return { key, state: read(path.join(folder, 'state.json')), records: names.filter(n => n.endsWith('.json')).map(n => read(path.join(events, n))) }
      } catch (e) { await this.close(); throw e }
    },
    async write({ state, put = [], drop = [] }) {
      for (const r of put) save(file(r.number), r)
      if (state) save(path.join(folder, 'state.json'), state)
      for (const number of drop) fs.rmSync(file(number), { force: true })
    },
    async close() { await new Promise(done => lock ? lock.close(done) : done()) }
  }
}

const api = { open, browser_store, folder_store, address, sign, signed_text, key_id, fingerprint, ulid, StationError }
if (typeof module === 'object' && module.exports) module.exports = api
else globalThis.OpenFactStation = api
})()
