import { error, fail } from '@sveltejs/kit';
import { appraiseTradeIn } from '#lib/server/appraisal.ts';
import {
	checkDeclared,
	optionalNumber,
	photoPathsFromForm,
	rpcMessage,
	TRADE_IN_WITH_HISTORY,
	withPhotoUrls
} from '#lib/server/trade-ins.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { data, error: dbError } = await locals.supabase
		.from('trade_ins')
		.select(TRADE_IN_WITH_HISTORY)
		.eq('user_id', locals.user!.id)
		.order('created_at', { ascending: false });
	if (dbError) error(500, dbError.message);

	return { tradeIns: await withPhotoUrls(locals.supabase, data) };
};

// Every write goes through a database function that checks ownership and status:
// create_trade_in, amend_trade_in and respond_to_offer.

export const actions: Actions = {
	submit: async ({ request, locals }) => {
		const form = await request.formData();
		const description = String(form.get('description') ?? '').trim().slice(0, 1000) || null;
		const weight = optionalNumber(form.get('declared_weight_g'));
		const karat = optionalNumber(form.get('declared_karat'));

		const invalid = checkDeclared(weight, karat);
		if (invalid) return fail(400, { action: 'submit' as const, error: invalid });

		const photos = await photoPathsFromForm(locals.supabase, locals.user!.id, form);
		if ('error' in photos) return fail(400, { action: 'submit' as const, error: photos.error });
		if (photos.paths.length === 0) return fail(400, { action: 'submit' as const, error: 'Add a photo of the item.' });

		const { data: id, error: rpcError } = await locals.supabase.rpc('create_trade_in', {
			p_photo_paths: photos.paths,
			p_description: description ?? undefined,
			p_declared_weight_g: weight ?? undefined,
			p_declared_karat: karat ?? undefined
		});
		if (rpcError) return fail(400, { action: 'submit' as const, error: rpcMessage(rpcError) });

		// POC: appraise inline, so the response arrives with the result. In production this would
		// be a background job (queue / Edge Function) and the page would update over Realtime.
		await appraiseTradeIn(id);
		return { action: 'submit' as const, id };
	},

	amend: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id'));
		const note = String(form.get('note') ?? '').trim().slice(0, 1000) || null;
		const weight = optionalNumber(form.get('declared_weight_g'));
		const karat = optionalNumber(form.get('declared_karat'));

		const invalid = checkDeclared(weight, karat);
		if (invalid) return fail(400, { action: 'amend' as const, id, error: invalid });

		const photos = await photoPathsFromForm(locals.supabase, locals.user!.id, form);
		if ('error' in photos) return fail(400, { action: 'amend' as const, id, error: photos.error });

		const { error: rpcError } = await locals.supabase.rpc('amend_trade_in', {
			p_id: id,
			p_photo_paths: photos.paths,
			p_note: note ?? undefined,
			p_declared_weight_g: weight ?? undefined,
			p_declared_karat: karat ?? undefined
		});
		if (rpcError) return fail(400, { action: 'amend' as const, id, error: rpcMessage(rpcError) });

		await appraiseTradeIn(id);
		return { action: 'amend' as const, id };
	},

	respond: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id'));
		const decision = form.get('decision') === 'accept' ? 'accept' : 'decline';
		const expectedPrice = Number(form.get('price'));

		const { error: rpcError } = await locals.supabase.rpc('respond_to_offer', {
			p_id: id,
			p_decision: decision,
			p_expected_price: expectedPrice
		});
		if (rpcError) return fail(400, { action: 'respond' as const, id, error: rpcMessage(rpcError) });
		return { action: 'respond' as const, id };
	}
};
