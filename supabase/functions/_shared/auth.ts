// Shared helpers: CORS, JSON responses, and caller identity.
//
// Never take the caller's identity from the query string or body. Owlbear player
// ids, DiceCloud ids and Supabase user ids are all visible to other people, so
// they prove nothing. Only a verified session token does.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept-encoding',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  })
}

/** Log the detail, return a generic message: database errors can leak schema. */
export function serverError(context: string, error: unknown): Response {
  console.error(`${context}:`, error)
  return json({ error: 'Something went wrong. Please try again.' }, 500)
}

/**
 * Resolve the signed-in caller, or null. The returned client carries the caller's
 * own token, so row-level security applies to everything it does.
 */
export async function getCaller(req: Request) {
  const token = (req.headers.get('authorization') ?? '').match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return null

  const client = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  )
  // The public anon key is also a valid JWT, but it has no user, so it fails here.
  const { data, error } = await client.auth.getUser(token)
  if (error || !data?.user) return null
  return { client, userId: data.user.id as string }
}

export const unauthorized = () => json({ error: 'Please sign in to access your characters.' }, 401)
