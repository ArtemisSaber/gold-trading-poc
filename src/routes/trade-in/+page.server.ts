import { error, fail } from '@sveltejs/kit';
import { appraiseTradeIn } from '#lib/server/appraisal.ts';
import { optionalNumber, withImageUrls } from '#lib/server/trade-ins.ts';
import { isImageType, MAX_IMAGE_BYTES, TRADE_IN_BUCKET } from '#lib/types.ts';
import type { Actions, PageServerLoad } from './$types';

const EXTENSIONS = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif'
} as const;

export const load: PageServerLoad = async ({ locals }) => {
	const { data, error: dbError } = await locals.supabase
		.from('trade_ins')
		.select('*')
		.eq('user_id', locals.user!.id)
		.order('created_at', { ascending: false });
	if (dbError) error(500, dbError.message);

	return { tradeIns: await withImageUrls(locals.supabase, data) };
};

export const actions: Actions = {
	submit: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();

		const description = String(form.get('description') ?? '').trim().slice(0, 1000) || null;
		const declaredWeightG = optionalNumber(form.get('declared_weight_g'));
		const declaredKarat = optionalNumber(form.get('declared_karat'));

		if (declaredWeightG !== null && !(declaredWeightG > 0 && declaredWeightG < 100_000)) {
			return fail(400, { error: 'Weight must be a positive number of grams.' });
		}
		if (declaredKarat !== null && !(Number.isInteger(declaredKarat) && declaredKarat >= 1 && declaredKarat <= 24)) {
			return fail(400, { error: 'Karat must be a whole number from 1 to 24.' });
		}

		// With JavaScript, the browser uploads the photo straight to Storage and sends its path.
		// Without it, the file arrives here and we upload it on the user's behalf.
		let imagePath = String(form.get('image_path') ?? '');
		if (imagePath) {
			if (!imagePath.startsWith(`${user.id}/`) || imagePath.includes('..')) {
				return fail(400, { error: 'Invalid photo path.' });
			}
		} else {
			const file = form.get('image');
			if (!(file instanceof File) || file.size === 0) {
				return fail(400, { error: 'Choose a photo of the item.' });
			}
			const type = file.type;
			if (!isImageType(type)) return fail(400, { error: 'Use a JPEG, PNG, WebP or GIF photo.' });
			if (file.size > MAX_IMAGE_BYTES) return fail(400, { error: 'The photo must be 5 MB or smaller.' });

			imagePath = `${user.id}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
			const { error: uploadError } = await locals.supabase.storage
				.from(TRADE_IN_BUCKET)
				.upload(imagePath, file, { contentType: type });
			if (uploadError) return fail(500, { error: `Upload failed: ${uploadError.message}` });
		}

		const { data: row, error: insertError } = await locals.supabase
			.from('trade_ins')
			.insert({
				image_path: imagePath,
				description,
				declared_weight_g: declaredWeightG,
				declared_karat: declaredKarat
			})
			.select('id')
			.single();
		if (insertError) return fail(400, { error: insertError.message });

		// POC: appraise inline, so the response arrives with the result. In production this would
		// be a background job (queue / Edge Function) and the page would update over Realtime.
		await appraiseTradeIn(row.id);

		return { submitted: row.id };
	}
};
