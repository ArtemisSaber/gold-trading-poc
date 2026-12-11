import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import type { GoldQuote } from './types';

/** The latest gold quote, kept current through Supabase Realtime (INSERTs on gold_quotes). */
export class LiveQuote {
	current = $state<GoldQuote | null>(null);
	previous = $state<GoldQuote | null>(null);
	status = $state<'connecting' | 'live' | 'offline'>('connecting');

	constructor(initial: GoldQuote | null) {
		this.current = initial;
	}

	get price(): number | null {
		return this.current ? Number(this.current.price_per_oz) : null;
	}

	/** +1 if the last tick went up, -1 if down, 0 otherwise. */
	get direction(): -1 | 0 | 1 {
		if (!this.current || !this.previous) return 0;
		return Math.sign(Number(this.current.price_per_oz) - Number(this.previous.price_per_oz)) as
			| -1
			| 0
			| 1;
	}

	/** Subscribe; returns the unsubscribe function. */
	connect(supabase: SupabaseClient<Database>): () => void {
		const channel = supabase
			.channel('gold-quotes')
			.on(
				'postgres_changes',
				{ event: 'INSERT', schema: 'public', table: 'gold_quotes' },
				(payload) => {
					this.previous = this.current;
					this.current = payload.new as GoldQuote;
				}
			)
			.subscribe((status) => {
				this.status = status === 'SUBSCRIBED' ? 'live' : status === 'CLOSED' ? 'offline' : this.status;
				if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') this.status = 'offline';
			});

		return () => {
			supabase.removeChannel(channel);
		};
	}
}
