import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import { TRADE_IN_BUCKET } from '../types';

/** Attach a signed URL (1 hour) to each row's photo. RLS on storage decides who may sign. */
export async function withImageUrls<T extends { image_path: string }>(
	supabase: SupabaseClient<Database>,
	rows: T[]
): Promise<(T & { image_url: string | null })[]> {
	if (rows.length === 0) return [];
	const { data } = await supabase.storage.from(TRADE_IN_BUCKET).createSignedUrls(
		rows.map((r) => r.image_path),
		60 * 60
	);
	const urls = new Map((data ?? []).map((d) => [d.path, d.error ? null : d.signedUrl]));
	return rows.map((r) => ({ ...r, image_url: urls.get(r.image_path) ?? null }));
}

/** Parse an optional numeric form field: '' → null, invalid → NaN. */
export function optionalNumber(value: FormDataEntryValue | null): number | null {
	if (value === null || String(value).trim() === '') return null;
	return Number(value);
}
