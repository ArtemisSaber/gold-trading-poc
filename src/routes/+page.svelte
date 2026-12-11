<script lang="ts">
	import { getContext } from 'svelte';
	import type { LiveQuote } from '#lib/live-quote.svelte.ts';
	import { formatUsd, KARATS, spotPerGram } from '#lib/pricing.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getContext<LiveQuote>('live-quote');

	const perGram = $derived(live.price !== null ? spotPerGram(live.price) : null);
	const updated = $derived(
		live.current ? new Date(live.current.quoted_at).toLocaleTimeString() : null
	);
</script>

<section class="hero">
	<div class="intro">
		<h1>Sell your gold, priced against the live market</h1>
		<p class="muted">
			Upload a photo of a ring, chain, coin or bar. An AI appraiser estimates its purity and gold
			weight, we price it against the live gold quote, and our team reviews the offer.
		</p>
		{#if data.user}
			<a class="cta" href="/trade-in">Start a trade-in</a>
		{:else}
			<a class="cta" href="/auth">Create an account or sign in</a>
		{/if}
	</div>

	<div class="card quote">
		<div class="muted">Spot gold (XAU/USD)</div>
		<div class="big">{formatUsd(live.price)} <span class="muted unit">/ troy oz</span></div>
		<div class="muted small">
			{#if live.current}
				{formatUsd(perGram)} / g · {live.current.source} · {updated}
			{:else}
				No quote yet: start the feed with <code>npm run feed</code>.
			{/if}
		</div>
	</div>
</section>

<section class="card">
	<h2>Live quotes by fineness</h2>
	<table>
		<thead>
			<tr>
				<th>Karat</th>
				<th class="num">Purity</th>
				<th class="num">Melt value / g</th>
				<th class="num">Buy-in rate / g ({Math.round(data.payoutRate * 100)}% of melt)</th>
			</tr>
		</thead>
		<tbody>
			{#each KARATS as k (k.karat)}
				<tr>
					<td>{k.karat}K</td>
					<td class="num">{k.purity.toFixed(3)}</td>
					<td class="num">{perGram !== null ? formatUsd(perGram * k.purity) : '—'}</td>
					<td class="num">
						{perGram !== null ? formatUsd(perGram * k.purity * data.payoutRate) : '—'}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<style>
	.hero {
		display: grid;
		grid-template-columns: 1.4fr 1fr;
		gap: 2rem;
		align-items: center;
		margin-bottom: 2rem;
	}
	@media (max-width: 700px) {
		.hero {
			grid-template-columns: 1fr;
		}
	}
	.intro {
		display: grid;
		gap: 1rem;
		justify-items: start;
	}
	.intro h1 {
		font-size: clamp(1.75rem, 4.5vw, 2.4rem);
	}
	.intro p {
		font-size: 1.05rem;
		max-width: 36rem;
	}
	.cta {
		display: inline-block;
		padding: 0.6rem 1.1rem;
		border-radius: 6px;
		background: var(--gold);
		color: #fff;
		font-weight: 600;
		text-decoration: none;
	}
	.quote .big {
		font-size: 2rem;
		font-weight: 700;
		margin: 0.3rem 0;
		font-variant-numeric: tabular-nums;
	}
	.unit {
		font-size: 1rem;
		font-weight: 400;
	}
	.small {
		font-size: 0.85rem;
	}
	h2 {
		margin-bottom: 0.75rem;
	}
</style>
