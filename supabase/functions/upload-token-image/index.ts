// Store a signed-in user's token image and return its public URL.
//
// Uses the service role for the storage write only, after the caller is verified.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.93.3'
import { corsHeaders, getCaller, imageFolder, json, serverError, unauthorized } from '../_shared/auth.ts'

const MAX_BYTES = 5 * 1024 * 1024
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const caller = await getCaller(req)
    if (!caller) return unauthorized()

    // Reject on the declared size before buffering the body (allow form overhead).
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES + 64 * 1024) {
      return json({ error: 'Image is too large (5 MB maximum)' }, 413)
    }

    const form = await req.formData().catch(() => null)
    const file = form?.get('file')
    if (!(file instanceof File)) return json({ error: 'No file provided' }, 400)
    if (file.size > MAX_BYTES) return json({ error: 'Image is too large (5 MB maximum)' }, 413)

    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return json({ error: 'Only PNG images are supported' }, 400)

    const characterId = form?.get('characterId')
    const safeId = typeof characterId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(characterId) ? characterId : 'token'
    // In a folder of their own, so delete-my-data can find them again.
    const path = `${await imageFolder(caller.userId)}/${safeId}/${crypto.randomUUID()}.png`

    const storage = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    ).storage.from('clouds-assets')
    const { error } = await storage.upload(path, bytes, {
      contentType: 'image/png', upsert: false, cacheControl: '3600',
    })
    if (error) return serverError('upload token image', error)

    return json({ success: true, url: storage.getPublicUrl(path).data.publicUrl, path })
  } catch (error) {
    return serverError('upload-token-image', error)
  }
}

Deno.serve(handler)
