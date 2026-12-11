import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_SECRET_KEY } from '$app/env/private';
import { PUBLIC_SUPABASE_URL } from '$app/env/public';
import type { Database } from '../database.types';

let client: SupabaseClient<Database> | undefined;

/** Service-role client. Bypasses RLS: only for writes users must not make themselves. */
export function adminSupabase(): SupabaseClient<Database> {
	client ??= createClient<Database>(PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
		auth: { persistSession: false, autoRefreshToken: false }
	});
	return client;
}
