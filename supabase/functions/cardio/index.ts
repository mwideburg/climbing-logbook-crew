// Receives workouts from Health Auto Export on your iPhone and saves the hikes, runs, rides and walks.
// CARDIO.md has the setup.
//
// Turn "Verify JWT" off for it: a phone has no sign-in to send. Instead every request needs the phone
// key made in the app, which the database checks (cardio_save in add-cardio.sql) before anything is
// read or saved. That function is the only thing this one calls.

const MAX_BYTES = 40 * 1024 * 1024
const HEART_POINTS = 1500, ROUTE_POINTS = 2000   // plenty for a phone's screen, and keeps the database small

// deno-lint-ignore no-explicit-any
type Any = any
type Workout = Record<string, unknown>

/**
 * '2025-03-10 09:00:00 -0500' (or with AM/PM, or ISO) -> { ms, date: '2025-03-10' }, or null.
 * The date is the one on the clock where it was recorded.
 */
export function parseTime(text: unknown): { ms: number; date: string } | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d{1,2}):(\d\d):(\d\d)(?:\.\d+)?\s*([AP]M)?\s*(Z|[+-]\d\d:?\d\d)$/i.exec(String(text ?? '').trim())
  if (!m) return null
  let hour = Number(m[4])
  if (m[7]) hour = hour % 12 + (m[7].toUpperCase() === 'PM' ? 12 : 0)
  const zone = m[8].toUpperCase() === 'Z' ? 'Z' : m[8].replace(/^(.\d\d):?(\d\d)$/, '$1:$2')
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${String(hour).padStart(2, '0')}:${m[5]}:${m[6]}${zone}`)
  return Number.isNaN(ms) ? null : { ms, date: `${m[1]}-${m[2]}-${m[3]}` }
}

/** Which of ours it is, or null for anything else (strength, climbing, swimming, ...). */
export function activityOf(name: unknown, indoor: boolean): string | null {
  const text = String(name ?? '').toLowerCase()
  if (/hik/.test(text)) return 'hike'
  if (/wheelchair|hand ?cycl/.test(text)) return null
  if (/\bwalk/.test(text)) return 'walk'
  if (/^other\b/.test(text)) return 'other'   // the watch didn't say what it was, so you can in the app
  if (/\brun/.test(text)) return 'run'
  if (/cycl|\bbik|\bride/.test(text)) return indoor || /indoor/.test(text) ? 'ride' : 'mtb'
  return null
}

const METERS: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144 }
const number = (x: unknown) => (x !== null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null)

function meters(q: Any): number | null {
  const size = METERS[String(q?.units ?? '').toLowerCase()], qty = number(q?.qty)
  return size && qty !== null && qty >= 0 ? qty * size : null
}

const beats = (x: unknown) => {
  const n = number(x)
  return n !== null && n >= 25 && n <= 250 ? n : null
}

/** At most `most` items, evenly spread, always with the first and the last. */
function thin<T>(list: T[], most: number): T[] {
  if (list.length <= most) return list
  return Array.from({ length: most }, (_, i) => list[Math.round(i * (list.length - 1) / (most - 1))])
}

/** Fewer heart readings, by averaging neighbors, so a short peak is softened but never lost to chance. */
function average(heart: number[][], most: number): number[][] {
  if (heart.length <= most) return heart
  const size = heart.length / most
  return Array.from({ length: most }, (_, i) => {
    const part = heart.slice(Math.floor(i * size), Math.max(Math.floor((i + 1) * size), Math.floor(i * size) + 1))
    const mean = (n: number) => Math.round(part.reduce((sum, p) => sum + p[n], 0) / part.length)
    return [mean(0), mean(1)]
  })
}

function distance(a: number[], b: number[]): number {
  const rad = Math.PI / 180, dy = (b[0] - a[0]) * rad, dx = (b[1] - a[1]) * rad
  const q = Math.sin(dy / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dx / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(q)))
}

/** Meters climbed. Ups and downs under 3 m are ignored: that's the GPS, not the hill. */
function climbed(route: (number | null)[][]): number | null {
  const heights = route.map((p) => p[2]).filter((x): x is number => x !== null)
  if (heights.length < 2) return null
  let total = 0, low = heights[0]
  for (const x of heights) {
    if (x < low) low = x
    else if (x - low >= 3) { total += x - low; low = x }
  }
  return total
}

/** One workout as the database keeps it, or null when it isn't ours or can't be used. */
export function convert(w: Any): Workout | null {
  const indoor = w?.isIndoor === true || /indoor/i.test(String(w?.location ?? ''))
  const activity = activityOf(w?.name, indoor), start = parseTime(w?.start), end = parseTime(w?.end)
  const id = String(w?.id ?? '').trim()
  if (!activity || !start || !end || end.ms <= start.ms || !id || id.length > 100) return null

  const length = Math.round((end.ms - start.ms) / 1000)
  const moving = number(w.duration)
  const since = (time: unknown) => {
    const at = parseTime(time)
    const s = at && Math.round((at.ms - start.ms) / 1000)
    return s !== null && s >= 0 && s <= length ? s : null
  }

  const readings = (Array.isArray(w.heartRateData) ? w.heartRateData : [])
    .map((r: Any) => ({ s: since(r?.date), avg: beats(r?.Avg ?? r?.avg ?? r?.qty), max: beats(r?.Max ?? r?.max ?? r?.Avg ?? r?.qty) }))
    .filter((r: Any) => r.s !== null && r.avg !== null)
    .sort((a: Any, b: Any) => a.s - b.s)
  const heart = average(readings.map((r: Any) => [r.s, Math.round(r.avg)]), HEART_POINTS)

  const points: (number | null)[][] = (Array.isArray(w.route) ? w.route : [])
    .filter((p: Any) => !(number(p?.horizontalAccuracy) !== null && (p.horizontalAccuracy < 0 || p.horizontalAccuracy > 50)))
    .map((p: Any) => [number(p?.latitude ?? p?.lat), number(p?.longitude ?? p?.lon), number(p?.altitude), since(p?.timestamp)])
    .filter((p: (number | null)[]) => p[0] !== null && p[1] !== null && p[3] !== null && Math.abs(p[0]!) <= 90 && Math.abs(p[1]!) <= 180)
    .sort((a: number[], b: number[]) => a[3] - b[3])
  const along = points.slice(1).reduce((sum, p, i) => sum + distance(points[i] as number[], p as number[]), 0)

  const far = meters(w.distance), up = meters(w.elevationUp) ?? climbed(points)
  const mean = beats(w.avgHeartRate?.qty ?? w.heartRate?.avg?.qty)
    ?? (readings.length ? readings.reduce((sum: number, r: Any) => sum + r.avg, 0) / readings.length : null)
  const top = beats(w.maxHeartRate?.qty ?? w.heartRate?.max?.qty)
    ?? (readings.length ? readings.reduce((most: number, r: Any) => Math.max(most, r.max ?? r.avg), 0) : null)
  return {
    workout_id: id, activity, indoor, date: start.date,
    started_at: new Date(start.ms).toISOString(), ended_at: new Date(end.ms).toISOString(),
    seconds: moving !== null && moving >= 1 && moving <= length + 1 ? Math.round(moving) : length,
    meters: far !== null ? Math.round(far) : points.length > 1 ? Math.round(along) : null,
    climb_meters: up === null || indoor ? null : Math.round(up),
    avg_hr: mean === null ? null : Math.round(mean), max_hr: top === null ? null : Math.round(top),
    source: w.source ? String(w.source.name ?? w.source).slice(0, 200) : null,
    heart: heart.length ? heart : null,
    route: points.length > 1
      ? thin(points, ROUTE_POINTS).map((p) => [Number(p[0]!.toFixed(5)), Number(p[1]!.toFixed(5)), p[2] === null ? null : Math.round(p[2]), p[3]])
      : null,
  }
}

/** Why a workout wasn't kept, such as 'Yoga: not a kind this keeps'. Says nothing about where or when. */
export function whySkipped(w: Any): string {
  const name = String(w?.name ?? 'No name').slice(0, 60)
  const indoor = w?.isIndoor === true || /indoor/i.test(String(w?.location ?? ''))
  if (!activityOf(w?.name, indoor)) return `${name}: not a kind this keeps`
  if (!String(w?.id ?? '').trim()) return `${name}: no ID. Choose export version 2`
  const shape = (time: unknown) => String(time ?? 'nothing').slice(0, 40).replace(/\d/g, '0')
  if (!parseTime(w?.start) || !parseTime(w?.end)) return `${name}: a time like ${shape(w?.start)} can't be read`
  return `${name}: it ends before it starts`
}

// ---- Requests ----

const env = (name: string) => (globalThis as Any).Deno?.env.get(name) as string | undefined

/** This project's own key, which Supabase gives every function. */
function projectKey(): string {
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}')
    const key = keys.default ?? Object.values(keys)[0]
    if (key) return String(key)
  } catch { /* an older project */ }
  return env('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

async function save(key: string, workouts: Workout[]) {
  const ours = projectKey()
  const reply = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/cardio_save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: ours, ...(ours.startsWith('eyJ') ? { authorization: `Bearer ${ours}` } : {}) },
    body: JSON.stringify({ p_key: key, p_workouts: workouts }),
  })
  const body = await reply.json().catch(() => null)
  return reply.ok ? { body, error: null } : { body: null, error: { code: body?.code as string, message: String(body?.message ?? reply.status) } }
}

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'GET') return answer(200, { cardio: 'ready' })
  if (req.method !== 'POST') return answer(405, { error: 'Send workouts with POST' })

  const key = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!key || key.length > 200) return answer(401, { error: 'The phone key is missing. Add an Authorization header.' })
  const allowed = await save(key, [])   // checks the key before reading anything
  if (allowed.error) {
    if (allowed.error.code === '28000') return answer(401, { error: 'The phone key is wrong. Make a new one in the app.' })
    console.error('Key check failed', allowed.error)
    return answer(500, { error: 'The logbook couldn’t be reached. Has add-cardio.sql been run?' })
  }

  const tooBig = () => answer(413, { error: 'Too much at once. Send fewer days at a time.' })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return tooBig()
  const text = await req.text()
  if (text.length > MAX_BYTES) return tooBig()
  let body: Any
  try { body = JSON.parse(text) } catch { return answer(400, { error: 'That isn’t JSON. Choose JSON as the export format.' }) }
  const sent = body?.data?.workouts ?? body?.workouts
  if (!Array.isArray(sent)) return answer(400, { error: 'No workouts in there. Choose Workouts as the data type.' })

  const workouts: Workout[] = [], skipped: string[] = []
  for (const w of sent) {
    const ours = convert(w)
    if (ours) workouts.push(ours)
    else skipped.push(whySkipped(w))
  }
  if (skipped.length) console.log(`Skipped ${skipped.length}:`, [...new Set(skipped)].join('; '))
  const result = { added: 0, already_here: 0, skipped }
  for (let i = 0; i < workouts.length; i += 10) {
    const { body: saved, error } = await save(key, workouts.slice(i, i + 10))
    if (error) {
      console.error('Not saved', error)
      return answer(500, { error: 'Some workouts weren’t saved. Sending them again is safe.', ...result })
    }
    result.added += saved.added
    result.already_here += saved.already_here
  }
  return answer(200, result)
}

if ((globalThis as Any).Deno?.serve) (globalThis as Any).Deno.serve(handle)
