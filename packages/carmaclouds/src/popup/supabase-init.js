/**
 * Initialize Supabase client for browser extension
 * This must be a separate external file due to CSP restrictions on inline scripts
 */
import { debugLog } from '../common/log.js';
import { createClient } from '@supabase/supabase-js';

window.createSupabaseClient = createClient;
debugLog('✅ Supabase createClient loaded');
