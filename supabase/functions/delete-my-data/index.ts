// Delete the signed-in user's own cloud data, including their images.
//
//   POST { scope: 'character', characterId }  one character
//   POST { scope: 'characters' }              every character
//   POST { scope: 'all' }                     characters, pairings and stored tokens
//
// Images go first: if that fails nothing else is touched, and trying again works.
// The service role is used only to remove image files found for the verified caller.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.93.3'
import { corsHeaders, getCaller, imageFolder, json, serverError, unauthorized } from '../_shared/auth.ts'

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const caller = await getCaller(req)
    if (!caller) return unauthorized()
    const { client, userId } = caller

    const { scope, characterId } = await req.json().catch(() => ({})) as Record<string, unknown>
    const one = scope === 'character'
    if (!one && scope !== 'characters' && scope !== 'all') return json({ error: 'Unknown scope' }, 400)
    if (one && (typeof characterId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(characterId))) {
      return json({ error: 'characterId required' }, 400)
    }

    const storage = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    ).storage

    // Portraits uploaded by this user. Their file names contain the character id.
    const { data: owned, error: ownedError } = await client.rpc('my_portrait_paths')
    if (ownedError) return serverError('list portraits', ownedError)
    const portraits = (owned as string[] ?? []).filter((name) => !one || name.includes(`-${characterId}-`))

    // Token images, in this user's own folder (one subfolder per character).
    const tokens: string[] = []
    const folder = await imageFolder(userId)
    const bucket = storage.from('clouds-assets')
    const listAll = async (path: string) => {
      const found: string[] = []
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await bucket.list(path, { limit: 100, offset })
        if (error) throw error
        found.push(...(data ?? []).map((item) => item.name))
        if ((data ?? []).length < 100) return found
      }
    }
    for (const sub of one ? [characterId as string] : await listAll(folder)) {
      for (const name of await listAll(`${folder}/${sub}`)) tokens.push(`${folder}/${sub}/${name}`)
    }

    for (const [name, paths] of [['character-portrait', portraits], ['clouds-assets', tokens]] as const) {
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await storage.from(name).remove(paths.slice(i, i + 100))
        if (error) return serverError(`remove ${name} images`, error)
      }
    }

    let characters = 0
    for (const [table, owner] of [['clouds_character_ir', 'owner_id'], ['clouds_characters', 'supabase_user_id']]) {
      let query = client.from(table).delete().eq(owner, userId)
      if (one) query = query.eq('dicecloud_character_id', characterId as string)
      const { data, error } = await query.select('dicecloud_character_id')
      if (error) return serverError(`delete from ${table}`, error)
      if (table === 'clouds_characters') characters = data?.length ?? 0
    }
    if (scope === 'all') {
      const { error } = await client.rpc('delete_my_account_data')
      if (error) return serverError('delete_my_account_data', error)
    }

    return json({ success: true, characters, images: portraits.length + tokens.length })
  } catch (error) {
    return serverError('delete-my-data', error)
  }
}

Deno.serve(handler)
