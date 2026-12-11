/**
 * Gold quote feed: polls a gold price source and inserts each tick into public.gold_quotes.
 * Browsers receive the inserts over Supabase Realtime; the appraisal prices against the latest row.
 *
 *   npm run feed                          # live XAU/USD from api.gold-api.com (free, no key)
 *   QUOTE_SOURCE=simulated npm run feed   # random walk, for demos when the market is closed
 */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.types';

try {
	process.loadEnvFile('.env');
} catch {
	// no .env: rely on the process environment
}

const url = process.env.PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const source = process.env.QUOTE_SOURCE === 'simulated' ? 'simulated' : 'gold-api.com';
const intervalMs = Math.max(1000, Number(process.env.QUOTE_INTERVAL_MS ?? 5000));
const RETENTION_MS = 24 * 60 * 60 * 1000;

if (!url || !secretKey) {
	console.error('Set PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example).');
	process.exit(1);
}

const db = createClient<Database>(url, secretKey, {
	auth: { persistSession: false, autoRefreshToken: false }
});

type Tick = { price: number; sourceUpdatedAt: string | null };

async function fetchGoldApi(): Promise<Tick> {
	const res = await fetch('https://api.gold-api.com/price/XAU', {
		signal: AbortSignal.timeout(8000)
	});
	if (!res.ok) throw new Error(`gold-api.com answered ${res.status}`);
	const body = (await res.json()) as { price?: unknown; updatedAt?: unknown };
	const price = Number(body.price);
	if (!Number.isFinite(price) || price <= 0) throw new Error(`unexpected payload: ${JSON.stringify(body)}`);
	return { price, sourceUpdatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : null };
}

let simulated: number | null = null;

async function simulate(): Promise<Tick> {
	if (simulated === null) {
		// Start from the last stored quote so the chart does not jump.
		const { data } = await db
			.from('gold_quotes')
			.select('price_per_oz')
			.order('quoted_at', { ascending: false })
			.limit(1)
			.maybeSingle();
		simulated = data ? Number(data.price_per_oz) : 2650;
	}
	// Random walk, ~0.05 % standard move per tick.
	simulated *= 1 + (Math.random() - 0.5) * 0.001;
	return { price: Math.round(simulated * 100) / 100, sourceUpdatedAt: null };
}

async function tick(): Promise<void> {
	try {
		const { price, sourceUpdatedAt } = source === 'simulated' ? await simulate() : await fetchGoldApi();
		const { error } = await db.from('gold_quotes').insert({
			price_per_oz: price,
			source,
			source_updated_at: sourceUpdatedAt
		});
		if (error) throw new Error(`insert failed: ${error.message}`);
		console.log(`${new Date().toISOString()}  XAU/USD ${price.toFixed(2)}  (${source})`);
	} catch (err) {
		// No fake fallback: a missed tick is better than a made-up live price.
		console.error(`${new Date().toISOString()}  tick skipped: ${(err as Error).message}`);
	}
}

async function prune(): Promise<void> {
	const cutoff = new Date(Date.now() - RETENTION_MS).toISOString();
	const { error } = await db.from('gold_quotes').delete().lt('quoted_at', cutoff);
	if (error) console.error(`prune failed: ${error.message}`);
}

console.log(`Quote feed: ${source}, every ${intervalMs} ms → ${url}`);
await prune();
await tick();
const tickTimer = setInterval(tick, intervalMs);
const pruneTimer = setInterval(prune, 60 * 60 * 1000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.on(signal, () => {
		clearInterval(tickTimer);
		clearInterval(pruneTimer);
		console.log('Quote feed stopped.');
		process.exit(0);
	});
}
