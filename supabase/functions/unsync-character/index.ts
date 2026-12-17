// Disconnect the signed-in user's active character from their Owlbear session.

import { corsHeaders, getCaller, json, serverError, unauthorized } from '../_shared/auth.ts'

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const caller = await getCaller(req)
    if (!caller) return unauthorized()

    const { data, error } = await caller.client.from('clouds_characters')
      .update({ owlbear_player_id: null, is_active: false, updated_at: new Date().toISOString() })
      .eq('supabase_user_id', caller.userId)
      .eq('is_active', true)
      .select('character_name')
    if (error) return serverError('unsync character', error)
    if (!data?.length) return json({ success: false, error: 'No active character found to unsync' }, 404)

    return json({ success: true, message: `Character ${data[0].character_name} unsynced from Owlbear session` })
  } catch (error) {
    return serverError('unsync-character', error)
  }
}

Deno.serve(handler)
