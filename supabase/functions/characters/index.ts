// Read the signed-in user's synced characters, and choose the active one.
//
//   GET  ?fields=list|essential|full                → { success, characters }
//   GET  ?active_only=true                          → { success, character }
//   GET  ?character_id=<DiceCloud id>               → { success, character }
//   POST { characterId } or { characterName }       → { success, character }
//
// The owner always comes from the session token. Identity parameters sent by
// older clients (supabase_user_id, owlbear_player_id, ...) are ignored.

import { corsHeaders, getCaller, json, serverError, unauthorized } from '../_shared/auth.ts'

const FIELDS: Record<string, string> = {
  list: 'dicecloud_character_id,character_name,class,level,race,is_active,user_id_dicecloud,supabase_user_id',
  essential: 'dicecloud_character_id,character_name,class,level,race,is_active,user_id_dicecloud,supabase_user_id',
  full: 'dicecloud_character_id,character_name,class,level,race,is_active,user_id_dicecloud,supabase_user_id,owlbear_player_id,updated_at,raw_dicecloud_data,foundcloud_parsed_data,owlcloud_parsed_data,live_state',
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) return json({ error: 'Method not allowed' }, 405)

  try {
    const caller = await getCaller(req)
    if (!caller) return unauthorized()
    const { client, userId } = caller

    const params = new URL(req.url).searchParams
    const requested = params.get('fields') ?? 'full'
    const fields = Object.hasOwn(FIELDS, requested) ? FIELDS[requested] : FIELDS.full

    // RLS already limits this to the caller's rows; the filter is a second guard.
    const mine = () => client.from('clouds_characters').select(fields).eq('supabase_user_id', userId)

    if (req.method === 'GET') {
      const characterId = params.get('character_id')
      if (characterId || params.get('active_only') === 'true') {
        const query = characterId ? mine().eq('dicecloud_character_id', characterId) : mine().eq('is_active', true)
        const { data, error } = await query.order('updated_at', { ascending: false }).limit(1).maybeSingle()
        if (error) return serverError('read character', error)
        return json({ success: true, character: data })
      }

      const { data, error } = await mine()
        .order('is_active', { ascending: false })
        .order('character_name', { ascending: true })
      if (error) return serverError('list characters', error)
      return json({ success: true, characters: data })
    }

    const body = await req.json().catch(() => null)
    const characterId = typeof body?.characterId === 'string' ? body.characterId : null
    const characterName = typeof body?.characterName === 'string' ? body.characterName : null
    if (!characterId && !characterName) return json({ error: 'characterId or characterName required' }, 400)

    // Find the target before touching anything, so a bad id can't leave the
    // player with no active character.
    const target = characterId
      ? mine().eq('dicecloud_character_id', characterId)
      : mine().eq('character_name', characterName)
    const { data: found, error: findError } = await target
      .order('updated_at', { ascending: false }).limit(1).maybeSingle()
    if (findError) return serverError('find character', findError)
    if (!found) return json({ error: 'Character not found' }, 404)
    const id = (found as any).dicecloud_character_id

    const { error: activateError } = await client.from('clouds_characters')
      .update({ is_active: true })
      .eq('supabase_user_id', userId).eq('dicecloud_character_id', id)
    if (activateError) return serverError('activate character', activateError)

    const { error: deactivateError } = await client.from('clouds_characters')
      .update({ is_active: false })
      .eq('supabase_user_id', userId).neq('dicecloud_character_id', id)
    if (deactivateError) return serverError('deactivate others', deactivateError)

    return json({ success: true, character: { ...(found as any), is_active: true } })
  } catch (error) {
    return serverError('characters', error)
  }
}

Deno.serve(handler)
