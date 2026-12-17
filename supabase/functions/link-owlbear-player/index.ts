// Retired. This linked characters to an Owlbear player from a DiceCloud user id
// alone, with no proof of ownership. OwlCloud now loads characters by account.
// Kept as a stub so deploying replaces the old version.

import { corsHeaders, json } from '../_shared/auth.ts'

export function handler(req: Request): Response {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  return json({ error: 'Linking has been replaced by signing in. Reopen OwlCloud and sign in to load your characters.' }, 410)
}

Deno.serve(handler)
