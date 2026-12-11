import type { RealtimeChannel } from '@supabase/supabase-js';
import { invalidateAll } from '$app/navigation';
import { browserSupabase } from './supabase/browser';

/**
 * Re-run the page's load functions whenever a trade-in row changes. RLS decides which rows
 * a subscriber hears about: customers their own, admins all. Returns the unsubscribe function.
 */
export function refreshOnTradeInChanges(filter?: string): () => void {
	const supabase = browserSupabase();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let channel: RealtimeChannel | undefined;
	let stopped = false;

	void (async () => {
		// supabase-js hands the user's token to Realtime on sign-in and token refresh, but not
		// for a session restored from cookies on page load. Without it the subscription is
		// anonymous: RLS hides every trade-in, and a user_id filter is refused outright.
		const { data } = await supabase.auth.getSession();
		if (stopped || !data.session) return;
		await supabase.realtime.setAuth(data.session.access_token);
		if (stopped) return;

		channel = supabase
			.channel(`trade-ins:${filter ?? 'all'}`)
			.on('postgres_changes', { event: '*', schema: 'public', table: 'trade_ins', filter }, () => {
				// Bursts (insert + appraisal update) collapse into one refresh.
				clearTimeout(timer);
				timer = setTimeout(() => invalidateAll(), 300);
			})
			.subscribe((status, err) => {
				if (err) console.warn(`Realtime (${status}): ${err.message}`);
			});
	})();

	return () => {
		stopped = true;
		clearTimeout(timer);
		if (channel) void supabase.removeChannel(channel);
	};
}
