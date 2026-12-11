import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import {
	IMAGE_EXTENSIONS,
	isImageType,
	MAX_IMAGE_BYTES,
	MAX_PHOTOS,
	TRADE_IN_BUCKET,
	type Photo
} from '../types';

type PhotoRow = Omit<Photo, 'url'>;

const byTime = (a: { created_at: string }, b: { created_at: string }) =>
	a.created_at.localeCompare(b.created_at);

/**
 * Sort each row's photos and amendments oldest first and give every photo a signed URL
 * (1 hour). RLS on storage decides who may sign.
 */
export async function withPhotoUrls<T extends { photos: PhotoRow[]; amendments: { created_at: string }[] }>(
	supabase: SupabaseClient<Database>,
	rows: T[]
): Promise<(Omit<T, 'photos'> & { photos: Photo[] })[]> {
	const paths = rows.flatMap((r) => r.photos.map((p) => p.path));
	const urls = new Map<string, string | null>();
	if (paths.length > 0) {
		const { data } = await supabase.storage.from(TRADE_IN_BUCKET).createSignedUrls(paths, 60 * 60);
		for (const d of data ?? []) if (d.path) urls.set(d.path, d.error ? null : d.signedUrl);
	}
	return rows.map((r) => ({
		...r,
		photos: [...r.photos].sort(byTime).map((p) => ({ ...p, url: urls.get(p.path) ?? null })),
		amendments: [...r.amendments].sort(byTime)
	}));
}

/**
 * The photos a form sends, as storage paths. With JavaScript the browser has uploaded them
 * already and sends `image_path` fields; without it the files arrive as `image` and are
 * uploaded here, as the user. The database checks the paths again.
 */
export async function photoPathsFromForm(
	supabase: SupabaseClient<Database>,
	userId: string,
	form: FormData
): Promise<{ paths: string[] } | { error: string }> {
	const paths = form.getAll('image_path').map(String).filter(Boolean);
	if (paths.length > 0) {
		if (paths.length > MAX_PHOTOS) return { error: `Send at most ${MAX_PHOTOS} photos.` };
		if (paths.some((p) => !p.startsWith(`${userId}/`) || p.includes('..'))) {
			return { error: 'Invalid photo path.' };
		}
		return { paths };
	}

	const files = form.getAll('image').filter((f): f is File => f instanceof File && f.size > 0);
	if (files.length > MAX_PHOTOS) return { error: `Send at most ${MAX_PHOTOS} photos.` };
	for (const file of files) {
		if (!isImageType(file.type)) return { error: `${file.name}: use a JPEG, PNG, WebP or GIF photo.` };
		if (file.size > MAX_IMAGE_BYTES) return { error: `${file.name}: photos must be 5 MB or smaller.` };
	}
	const uploaded: string[] = [];
	for (const file of files) {
		const type = file.type;
		if (!isImageType(type)) continue;
		const path = `${userId}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[type]}`;
		const { error } = await supabase.storage.from(TRADE_IN_BUCKET).upload(path, file, { contentType: type });
		if (error) return { error: `Upload failed: ${error.message}` };
		uploaded.push(path);
	}
	return { paths: uploaded };
}

/** Parse an optional numeric form field: '' → null, invalid → NaN. */
export function optionalNumber(value: FormDataEntryValue | null): number | null {
	if (value === null || String(value).trim() === '') return null;
	return Number(value);
}

/** Check the optional declared weight and karat of a form. Returns an error message or null. */
export function checkDeclared(weight: number | null, karat: number | null): string | null {
	if (weight !== null && !(weight > 0 && weight < 100_000)) return 'Weight must be a positive number of grams.';
	if (karat !== null && !(Number.isInteger(karat) && karat >= 1 && karat <= 24)) {
		return 'Karat must be a whole number from 1 to 24.';
	}
	return null;
}

/** Postgres error text from an RPC, without the "trade-in" jargon customers don't need. */
export function rpcMessage(error: { message: string }): string {
	const text = error.message.replace(/^trade-in /, 'item ');
	return text.charAt(0).toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? '' : '.');
}

/** Select string for a trade-in with its photos and amendments. */
export const TRADE_IN_WITH_HISTORY =
	'*, photos:trade_in_photos(id, path, amendment_id, created_at), amendments:trade_in_amendments(*)' as const;
