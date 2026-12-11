import { BUYIN_PAYOUT_RATE } from '$app/env/private';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const { data: quote } = await locals.supabase
		.from('gold_quotes')
		.select('*')
		.order('quoted_at', { ascending: false })
		.limit(1)
		.maybeSingle();

	return {
		user: locals.user ? { id: locals.user.id, email: locals.user.email ?? '' } : null,
		role: locals.role,
		quote,
		payoutRate: BUYIN_PAYOUT_RATE
	};
};
