import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import type { Database } from '../database.types';

let client: SupabaseClient<Database> | undefined;

/**
 * Browser-side client, used for Realtime subscriptions and direct photo uploads.
 * It reads the session from the cookies the server sets, so RLS applies as the signed-in user.
 * Call it only in the browser (onMount / $effect / event handlers).
 */
export function browserSupabase(): SupabaseClient<Database> {
	client ??= createBrowserClient<Database>(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY);
	return client;
}
