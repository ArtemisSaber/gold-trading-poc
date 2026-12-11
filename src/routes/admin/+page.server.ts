import { error, fail } from '@sveltejs/kit';
import { appraiseTradeIn } from '#lib/server/appraisal.ts';
import { adminSupabase } from '#lib/server/supabase-admin.ts';
import { optionalNumber, TRADE_IN_WITH_HISTORY, withPhotoUrls } from '#lib/server/trade-ins.ts';
import type { Actions, PageServerLoad } from './$types';

// The hook already returns 403 for non-admins on /admin (page and actions), and
// review_trade_in() checks is_admin() again in the database.

const ORDER = { awaiting_review: 0, evaluating: 1, approved: 2, accepted: 3, declined: 4, rejected: 5 } as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const show = url.searchParams.get('show') === 'all' ? 'all' : 'open';

	let query = locals.supabase
		.from('trade_ins')
		.select(`${TRADE_IN_WITH_HISTORY}, customer:profiles!trade_ins_user_id_fkey(email)`)
		.order('created_at', { ascending: true })
		.limit(200);
	if (show === 'open') query = query.in('status', ['evaluating', 'awaiting_review']);

	const { data, error: dbError } = await query;
	if (dbError) error(500, dbError.message);

	const rows = [...data].sort(
		(a, b) =>
			ORDER[a.status as keyof typeof ORDER] - ORDER[b.status as keyof typeof ORDER] ||
			(show === 'all' ? b.created_at.localeCompare(a.created_at) : 0)
	);

	return { show, tradeIns: await withPhotoUrls(locals.supabase, rows) };
};

export const actions: Actions = {
	approve: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id'));
		const price = optionalNumber(form.get('price'));
		if (price !== null && !(price >= 0)) {
			return fail(400, { id, error: 'Enter a price of 0 or more, or leave it empty to use the advisory price.' });
		}

		const { error: rpcError } = await locals.supabase.rpc('review_trade_in', {
			p_id: id,
			p_decision: 'approve',
			p_final_price: price ?? undefined,
			p_note: String(form.get('note') ?? '')
		});
		if (rpcError) return fail(400, { id, error: rpcError.message });
		return { id, done: 'approved' };
	},

	reject: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id'));

		const { error: rpcError } = await locals.supabase.rpc('review_trade_in', {
			p_id: id,
			p_decision: 'reject',
			p_note: String(form.get('note') ?? '')
		});
		if (rpcError) return fail(400, { id, error: rpcError.message });
		return { id, done: 'rejected' };
	},

	reappraise: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id'));

		const { data, error: dbError } = await adminSupabase()
			.from('trade_ins')
			.update({ status: 'evaluating', ai_error: null })
			.eq('id', id)
			.eq('status', 'awaiting_review')
			.select('id');
		if (dbError) return fail(500, { id, error: dbError.message });
		if (!data.length) return fail(400, { id, error: 'Only items awaiting review can be re-appraised.' });

		await appraiseTradeIn(id);
		return { id, done: 'reappraised' };
	}
};
