import { invalidateAll } from '$app/navigation';
import { browserSupabase } from './supabase/browser';

/**
 * Re-run the page's load functions whenever a trade-in row changes. RLS decides which rows
 * a subscriber hears about: customers their own, admins all. Returns the unsubscribe function.
 */
export function refreshOnTradeInChanges(filter?: string): () => void {
	const supabase = browserSupabase();
	let timer: ReturnType<typeof setTimeout> | undefined;

	const channel = supabase
		.channel(`trade-ins:${filter ?? 'all'}`)
		.on('postgres_changes', { event: '*', schema: 'public', table: 'trade_ins', filter }, () => {
			// Bursts (insert + appraisal update) collapse into one refresh.
			clearTimeout(timer);
			timer = setTimeout(() => invalidateAll(), 300);
		})
		.subscribe();

	return () => {
		clearTimeout(timer);
		supabase.removeChannel(channel);
	};
}
