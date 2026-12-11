import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Database } from '#lib/database.types.ts';
import type { Role } from '#lib/types.ts';

// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			/** Request-scoped Supabase client acting as the signed-in user (RLS applies). */
			supabase: SupabaseClient<Database>;
			user: User | null;
			role: Role | null;
		}
		// interface Error {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
