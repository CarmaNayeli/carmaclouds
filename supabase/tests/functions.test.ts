// Access tests for the edge functions, against an in-memory fake Supabase.
// Run from the repo root:
//   npx deno test --no-lock --node-modules-dir=none --allow-net --allow-env --allow-read supabase/tests/functions.test.ts
//
// The fake deliberately does NOT enforce row-level security, so these prove the
// functions' own owner checks hold even without it.

const assert = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg) }

type Row = Record<string, any>
const seed = (): Row[] => [
  { dicecloud_character_id: 'a1', character_name: 'Aria', supabase_user_id: 'alice', is_active: true, owlbear_player_id: 'p-alice', updated_at: '2026-01-01', raw_dicecloud_data: { secret: 'alice' } },
  { dicecloud_character_id: 'a2', character_name: 'Ash', supabase_user_id: 'alice', is_active: false, updated_at: '2026-01-02', raw_dicecloud_data: {} },
  { dicecloud_character_id: 'b1', character_name: 'Bram', supabase_user_id: 'bob', is_active: true, owlbear_player_id: 'p-bob', updated_at: '2026-01-03', raw_dicecloud_data: { secret: 'bob' } },
]
let rows = seed()
let uploads: string[] = []
// Files by bucket; portraits also have an owner.
let files: Record<string, { name: string; owner?: string }[]> = {}
let ir: Row[] = []
let erased: string[] = []
let storageDown = false
const USERS: Record<string, string> = { 'alice-token': 'alice', 'bob-token': 'bob' }

const fake = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const url = new URL(req.url)
  const token = (req.headers.get('authorization') ?? '').replace('Bearer ', '')
  if (url.pathname === '/auth/v1/user') {
    return USERS[token]
      ? Response.json({ id: USERS[token], aud: 'authenticated' })
      : Response.json({ msg: 'invalid claim: missing sub claim' }, { status: 403 })
  }
  if (url.pathname === '/rest/v1/rpc/my_portrait_paths') {
    return Response.json(files['character-portrait'].filter((f) => f.owner === USERS[token]).map((f) => f.name))
  }
  if (url.pathname === '/rest/v1/rpc/delete_my_account_data') { erased.push(USERS[token]); return new Response(null, { status: 204 }) }
  const listing = url.pathname.match(/^\/storage\/v1\/object\/list\/(.+)$/)
  if (listing) {
    const { prefix, offset } = await req.json()
    const children = new Set(files[listing[1]].filter((f) => f.name.startsWith(`${prefix}/`)).map((f) => f.name.slice(prefix.length + 1).split('/')[0]))
    return Response.json([...children].slice(offset).map((name) => ({ name })))
  }
  if (url.pathname.startsWith('/storage/') && req.method === 'DELETE') {
    if (storageDown) return Response.json({ message: 'down' }, { status: 500 })
    const bucket = url.pathname.split('/').pop()!
    const { prefixes } = await req.json()
    files[bucket] = files[bucket].filter((f) => !prefixes.includes(f.name))
    return Response.json(prefixes.map((name: string) => ({ name })))
  }
  if (url.pathname.startsWith('/storage/')) {
    uploads.push(url.pathname)
    return Response.json({ Key: url.pathname, Id: '1' })
  }
  const table = url.pathname.endsWith('/clouds_character_ir') ? ir : rows
  let hit = table
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'columns'].includes(k)) continue
    const [, op, val] = v.match(/^(eq|neq)\.(.*)$/) ?? []
    if (!op) throw new Error(`fake: unsupported filter ${k}=${v}`)
    hit = hit.filter((r) => (String(r[k]) === val) === (op === 'eq'))
  }
  if (req.method === 'PATCH') { const patch = await req.json(); hit.forEach((r) => Object.assign(r, patch)) }
  if (req.method === 'DELETE') {
    if (table === ir) ir = ir.filter((r) => !hit.includes(r))
    else rows = rows.filter((r) => !hit.includes(r))
  }
  return Response.json(hit.slice(0, Number(url.searchParams.get('limit') ?? 99)))
})

Deno.env.set('SUPABASE_URL', `http://localhost:${fake.addr.port}`)
Deno.env.set('SUPABASE_ANON_KEY', 'anon-key')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key')

// Each module also calls Deno.serve() on import; give that a no-op.
const realServe = Deno.serve
;(Deno as any).serve = () => {}
const load = async (name: string) => (await import(`../functions/${name}/index.ts`)).handler as (r: Request) => Promise<Response>
const characters = await load('characters')
const unsync = await load('unsync-character')
const upload = await load('upload-token-image')
const link = await load('link-owlbear-player')
const erase = await load('delete-my-data')
const { imageFolder } = await import('../functions/_shared/auth.ts')
;(Deno as any).serve = realServe

const call = async (fn: typeof characters, { method = 'GET', query = '', token, body }: { method?: string; query?: string; token?: string; body?: unknown } = {}) => {
  const res = await fn(new Request(`http://fn/x${query}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  }))
  return { status: res.status, body: await res.json().catch(() => null) }
}
const test = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn: async () => { rows = seed(); uploads = []; erased = []; storageDown = false; await fn() } })

test('no token, the anon key, and junk tokens are all refused', async () => {
  for (const token of [undefined, 'anon-key', 'junk']) {
    for (const query of ['?character_id=a1', '?supabase_user_id=alice', '?owlbear_player_id=p-alice', '?dicecloud_user_id=x']) {
      assert((await call(characters, { token, query })).status === 401, `GET ${query} as ${token}`)
    }
    assert((await call(characters, { method: 'POST', token, body: { supabaseUserId: 'alice', characterName: 'Ash' } })).status === 401, 'POST')
    assert((await call(unsync, { method: 'POST', token, body: { supabaseUserId: 'alice' } })).status === 401, 'unsync')
    assert((await call(upload, { method: 'POST', token, body: new FormData() })).status === 401, 'upload')
  }
  assert(JSON.stringify(rows) === JSON.stringify(seed()), 'nothing changed')
})

test('a signed-in user only sees their own characters, whatever ids they send', async () => {
  const list = await call(characters, { token: 'bob-token', query: '?supabase_user_id=alice&fields=list' })
  assert(list.status === 200 && list.body.characters.length === 1 && list.body.characters[0].character_name === 'Bram', JSON.stringify(list))
  const other = await call(characters, { token: 'bob-token', query: '?character_id=a1' })
  assert(other.body.character === null, 'reading a1 as bob')
  const own = await call(characters, { token: 'alice-token', query: '?character_id=a1&fields=full' })
  assert(own.body.character.raw_dicecloud_data.secret === 'alice', 'reading own')
  const active = await call(characters, { token: 'alice-token', query: '?active_only=true' })
  assert(active.body.character.dicecloud_character_id === 'a1', 'active')
})

test('switching works by id and by name, and never touches other users', async () => {
  for (const body of [{ characterId: 'a2' }, { characterName: 'Ash', supabaseUserId: 'alice' }]) {
    rows = seed()
    const res = await call(characters, { method: 'POST', token: 'alice-token', body })
    assert(res.status === 200 && res.body.character.is_active === true, JSON.stringify(res))
    assert(rows.map((r) => r.is_active).join() === 'false,true,true', rows.map((r) => r.is_active).join())
  }
})

test("switching to someone else's character is a 404 and changes nothing", async () => {
  const res = await call(characters, { method: 'POST', token: 'bob-token', body: { characterId: 'a2', supabaseUserId: 'alice' } })
  assert(res.status === 404, String(res.status))
  assert(JSON.stringify(rows) === JSON.stringify(seed()), 'unchanged')
})

test('unsync only affects the caller', async () => {
  const res = await call(unsync, { method: 'POST', token: 'bob-token', body: { supabaseUserId: 'alice', owlbearPlayerId: 'p-alice' } })
  assert(res.status === 200, String(res.status))
  assert(rows[0].is_active && rows[0].owlbear_player_id === 'p-alice', 'alice untouched')
  assert(!rows[2].is_active && rows[2].owlbear_player_id === null, 'bob unsynced')
})

test('uploads must be PNGs and cannot choose their path', async () => {
  const form = (bytes: number[], id: string) => { const f = new FormData(); f.append('file', new File([new Uint8Array(bytes)], 'x.png')); f.append('characterId', id); return f }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]
  assert((await call(upload, { method: 'POST', token: 'bob-token', body: form([60, 104], 'a') })).status === 400, 'html refused')
  const ok = await call(upload, { method: 'POST', token: 'bob-token', body: form(png, '../../evil') })
  assert(ok.status === 200 && /\/tokens\/[0-9a-f]{32}\/token\/[0-9a-f-]{36}\.png$/.test(ok.body.url), JSON.stringify(ok))
  assert(uploads.length === 1, 'one upload')
})

test('linking by DiceCloud user id is retired', async () => {
  assert((await call(link, { method: 'POST', body: { owlbearPlayerId: 'x', dicecloudUserId: 'y' } })).status === 410, 'gone')
})

const seedImages = async () => {
  ir = [{ dicecloud_character_id: 'a1', owner_id: 'alice' }, { dicecloud_character_id: 'a2', owner_id: 'alice' }, { dicecloud_character_id: 'b1', owner_id: 'bob' }]
  const [a, b] = [await imageFolder('alice'), await imageFolder('bob')]
  files = {
    'character-portrait': [{ name: 'portraits/aria-a1-1.png', owner: 'alice' }, { name: 'portraits/ash-a2-1.png', owner: 'alice' }, { name: 'portraits/x-a1-2.png', owner: 'bob' }],
    'clouds-assets': [{ name: `${a}/a1/1.png` }, { name: `${a}/a2/2.png` }, { name: `${b}/b1/3.png` }, { name: 'tokens/a1-0.png' }],
  }
}
const left = () => [...files['character-portrait'], ...files['clouds-assets']].map((f) => f.name.split('/').slice(-2).join('/')).join()
const ids = (list: Row[]) => list.map((r) => r.dicecloud_character_id).join()

test('deleting data needs a session and a known scope', async () => {
  await seedImages()
  for (const token of [undefined, 'anon-key', 'junk']) {
    assert((await call(erase, { method: 'POST', token, body: { scope: 'all' } })).status === 401, String(token))
  }
  for (const body of [{}, { scope: 'everyone' }, { scope: 'character' }, { scope: 'character', characterId: '../x' }]) {
    assert((await call(erase, { method: 'POST', token: 'bob-token', body })).status === 400, JSON.stringify(body))
  }
  assert(rows.length === 3 && ir.length === 3, 'nothing deleted')
})

test("deleting one character takes its images and leaves everyone else's", async () => {
  await seedImages()
  const res = await call(erase, { method: 'POST', token: 'alice-token', body: { scope: 'character', characterId: 'a1' } })
  assert(res.body.success && res.body.characters === 1 && res.body.images === 2, JSON.stringify(res))
  assert(ids(rows) === 'a2,b1' && ids(ir) === 'a2,b1', ids(rows) + ids(ir))
  assert(left() === 'portraits/ash-a2-1.png,portraits/x-a1-2.png,a2/2.png,b1/3.png,tokens/a1-0.png', left())
  const other = await call(erase, { method: 'POST', token: 'bob-token', body: { scope: 'character', characterId: 'a2' } })
  assert(other.body.characters === 0 && ids(rows) === 'a2,b1', "bob can't delete a2")
})

test('deleting everything takes only the caller\'s data', async () => {
  await seedImages()
  const res = await call(erase, { method: 'POST', token: 'alice-token', body: { scope: 'all' } })
  assert(res.body.success && res.body.images === 4, JSON.stringify(res))
  assert(ids(rows) === 'b1' && ids(ir) === 'b1' && erased.join() === 'alice', 'only alice')
  assert(left() === 'portraits/x-a1-2.png,b1/3.png,tokens/a1-0.png', left())
})

test('if images cannot be removed, nothing is deleted', async () => {
  await seedImages(); storageDown = true
  const res = await call(erase, { method: 'POST', token: 'alice-token', body: { scope: 'all' } })
  assert(res.status === 500 && rows.length === 3 && erased.length === 0, JSON.stringify(res))
})
