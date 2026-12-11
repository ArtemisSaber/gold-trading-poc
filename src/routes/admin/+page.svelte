<script lang="ts">
	import { getContext } from 'svelte';
	import { enhance } from '$app/forms';
	import AppraisalDetails from '#lib/components/AppraisalDetails.svelte';
	import type { LiveQuote } from '#lib/live-quote.svelte.ts';
	import { advisoryPrice, formatUsd, spotPerGram } from '#lib/pricing.ts';
	import { refreshOnTradeInChanges } from '#lib/realtime.ts';
	import { STATUS_LABEL, type TradeInStatus } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const live = getContext<LiveQuote>('live-quote');

	type Item = (typeof data.tradeIns)[number];

	/** id of the item whose form is submitting */
	let busy = $state<string | null>(null);
	/** Price inputs the admin has edited, by item id. Untouched ones show the default price. */
	let edited = $state<Record<string, number | null>>({});
	/** Which photo each item shows large, by item id. */
	let shown = $state<Record<string, number>>({});

	$effect(() => refreshOnTradeInChanges());

	const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

	/** The advisory price re-computed at the live spot price. */
	function atLiveSpot(item: Item): number | null {
		if (live.price === null || item.est_purity == null || item.est_gold_weight_g == null) return null;
		return advisoryPrice({
			goldWeightG: Number(item.est_gold_weight_g),
			purity: Number(item.est_purity),
			spotPerOz: live.price,
			payoutRate: Number(item.payout_rate ?? data.payoutRate)
		});
	}

	const grams = (value: number | null) => (value != null ? `${Number(value)} g` : 'none');
	const karat = (value: number | null) => (value != null ? `${value}K` : 'none');

	/** One line per thing the customer changed in an update. */
	function changes(item: Item, amendment: Item['amendments'][number]): string[] {
		const lines: string[] = [];
		const added = item.photos.filter((p) => p.amendment_id === amendment.id).length;
		if (added) lines.push(`Added ${added} photo${added === 1 ? '' : 's'}`);
		if (Number(amendment.weight_before) !== Number(amendment.weight_after)) {
			lines.push(`Weight ${grams(amendment.weight_before)} → ${grams(amendment.weight_after)}`);
		}
		if (amendment.karat_before !== amendment.karat_after) {
			lines.push(`Karat ${karat(amendment.karat_before)} → ${karat(amendment.karat_after)}`);
		}
		const price = amendment.previous_price != null ? formatUsd(amendment.previous_price) : null;
		if (amendment.previous_status === 'approved') lines.push(`Withdrew the offer of ${price}`);
		else if (amendment.previous_status === 'rejected') lines.push('Asked again after "no offer"');
		else if (price) lines.push(`Replaced the estimate of ${price}`);
		return lines;
	}

	function defaultPrice(item: Item): number | null {
		const value = item.status === 'approved' ? item.final_price : item.advisory_price;
		return value != null ? Number(value) : null;
	}

	/**
	 * Form URLs keep the filter. SvelteKit lands on the URL a form posts to (minus the action
	 * name), so a bare "?/approve" would switch the "All" view back to "Open".
	 */
	const act = (name: string) => `?${data.show === 'all' ? 'show=all&' : ''}/${name}`;

	const submitting = (id: string) => () => {
		busy = id;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			busy = null;
		};
	};
</script>

<div class="title">
	<h1>Review trade-ins</h1>
	<nav class="filter" aria-label="Filter">
		<a href="?show=open" class:active={data.show === 'open'}>Open</a>
		<a href="?show=all" class:active={data.show === 'all'}>All</a>
	</nav>
</div>

{#if data.tradeIns.length === 0}
	<p class="muted card">Nothing to review.</p>
{/if}

{#each data.tradeIns as item (item.id)}
	{@const status = item.status as TradeInStatus}
	{@const livePrice = atLiveSpot(item)}
	{@const photo = item.photos[shown[item.id] ?? 0] ?? item.photos[0]}
	{@const reviewable = status === 'awaiting_review' || status === 'approved'}
	{@const formError = form && 'id' in form && form.id === item.id && 'error' in form ? form.error : null}
	<article class="card item">
		<div class="left">
			<a class="photo" href={photo?.url} target="_blank" rel="noreferrer" title="Open full size">
				{#if photo?.url}<img src={photo.url} alt="Trade-in item" loading="lazy" />{/if}
			</a>
			{#if item.photos.length > 1}
				<div class="thumbs">
					{#each item.photos as p, i (p.id)}
						<button
							type="button"
							class="thumb"
							class:active={p === photo}
							class:later={!!p.amendment_id}
							title={p.amendment_id ? `Photo ${i + 1}, added in an update` : `Photo ${i + 1}`}
							onclick={() => (shown[item.id] = i)}
						>
							{#if p.url}<img src={p.url} alt="Photo {i + 1}" loading="lazy" />{/if}
						</button>
					{/each}
				</div>
			{/if}
			<div class="meta">
				<span class="badge {status}">{STATUS_LABEL[status]}</span>
				<span class="small">{item.customer?.email}</span>
				<span class="muted small">{dateFormat.format(new Date(item.created_at))}</span>
			</div>
			{#if item.description}<p class="desc">“{item.description}”</p>{/if}
			<p class="muted small">
				Declared: {item.declared_weight_g != null ? `${Number(item.declared_weight_g)} g` : 'no weight'},
				{item.declared_karat != null ? `${item.declared_karat}K` : 'no karat'}
			</p>
			{#if item.amendments.length}
				<ol class="history">
					{#each item.amendments as a, i (a.id)}
						<li>
							<span class="small"><strong>Customer update {i + 1}</strong> · {dateFormat.format(new Date(a.created_at))}</span>
							{#if a.note}<span class="small">“{a.note}”</span>{/if}
							{#each changes(item, a) as line, j (j)}<span class="muted small">{line}</span>{/each}
						</li>
					{/each}
				</ol>
			{/if}
		</div>

		<AppraisalDetails {item}>
			{#snippet actions()}
				{#if status === 'awaiting_review'}
					<form method="POST" action={act('reappraise')} use:enhance={submitting(item.id)}>
						<input type="hidden" name="id" value={item.id} />
						<button class="secondary small" disabled={busy === item.id}>
							{busy === item.id ? 'Working…' : 'Re-run AI'}
						</button>
					</form>
				{/if}
			{/snippet}
		</AppraisalDetails>

		<div class="decision">
			<h3>Pricing</h3>
			{#if item.advisory_price != null}
				<div class="advisory">
					<span class="muted small">Advisory</span>
					<strong>{formatUsd(item.advisory_price)}</strong>
				</div>
				<p class="formula small">
					{Number(item.est_gold_weight_g)} g × {Number(item.est_purity).toFixed(3)} ×
					{formatUsd(spotPerGram(Number(item.spot_price_per_oz)))}/g × {Number(item.payout_rate)}
				</p>
				<p class="muted small">
					Spot {formatUsd(item.spot_price_per_oz)}/oz at {timeFormat.format(new Date(item.spot_quoted_at!))}
				</p>
				{#if livePrice !== null}
					<p class="small">At live spot now: <strong>{formatUsd(livePrice)}</strong></p>
				{/if}
			{:else if status !== 'evaluating'}
				<p class="muted small">No advisory price. Enter one by hand.</p>
			{/if}

			{#if status === 'approved' || status === 'accepted' || status === 'declined'}
				<p class="verdict {status === 'declined' ? 'rejected' : 'approved'}">
					{#if status === 'approved'}
						Offered <strong>{formatUsd(item.final_price)}</strong>, waiting for the customer
					{:else}
						Customer {status} <strong>{formatUsd(item.final_price)}</strong>
						{#if item.customer_responded_at}
							<span class="when">{dateFormat.format(new Date(item.customer_responded_at))}</span>
						{/if}
					{/if}
					{#if item.advisory_price != null && Number(item.final_price) !== Number(item.advisory_price)}
						<span class="badge">manual price</span>
					{/if}
				</p>
			{:else if status === 'rejected'}
				<p class="verdict rejected">Rejected{item.admin_note ? `: ${item.admin_note}` : ''}</p>
			{/if}

			{#if reviewable}
				<form method="POST" use:enhance={submitting(item.id)}>
					<input type="hidden" name="id" value={item.id} />
					<label class="field">
						<span class="label">Offer price (USD)</span>
						<input
							name="price"
							type="number"
							step="0.01"
							min="0"
							inputmode="decimal"
							placeholder="Enter a price"
							bind:value={() => edited[item.id] ?? defaultPrice(item), (v) => (edited[item.id] = v)}
						/>
					</label>
					{#if livePrice !== null}
						<button
							type="button"
							class="link small"
							onclick={() => (edited[item.id] = Number(livePrice.toFixed(2)))}
						>
							Use live-spot price ({formatUsd(livePrice)})
						</button>
					{/if}
					<label class="field">
						<span class="label">Note <span class="hint">(shown to the customer)</span></span>
						<textarea name="note" rows="2" maxlength="1000" defaultValue={item.admin_note ?? ''}></textarea>
					</label>
					{#if formError}<p class="error">{formError}</p>{/if}
					<div class="buttons">
						<button formaction={act('approve')} disabled={busy === item.id}>
							{status === 'approved' ? 'Update price' : 'Approve'}
						</button>
						{#if status === 'awaiting_review'}
							<button class="danger" formaction={act('reject')} disabled={busy === item.id}>Reject</button>
						{/if}
					</div>
				</form>
			{/if}
		</div>
	</article>
{/each}

<style>
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		margin-bottom: 1.5rem;
	}
	.filter {
		display: flex;
		padding: 0.2rem;
		border-radius: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
	}
	.filter a {
		padding: 0.3rem 0.9rem;
		border-radius: 6px;
		text-decoration: none;
		color: var(--muted);
		font-size: 0.9rem;
	}
	.filter a.active {
		background: var(--gold-soft);
		color: var(--gold-strong);
		font-weight: 600;
	}
	.item {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr) 17rem;
		gap: 1.5rem;
		margin-bottom: 1rem;
	}
	@media (max-width: 1050px) {
		.item {
			grid-template-columns: 11rem minmax(0, 1fr);
		}
		.decision {
			grid-column: 1 / -1;
		}
	}
	@media (max-width: 640px) {
		.item {
			grid-template-columns: minmax(0, 1fr);
			gap: 1rem;
		}
	}
	.left {
		display: grid;
		gap: 0.4rem;
		align-content: start;
	}
	.photo {
		display: block;
		aspect-ratio: 1;
		border-radius: 8px;
		overflow: hidden;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.photo img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	@media (max-width: 640px) {
		.photo {
			aspect-ratio: 4 / 3;
		}
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.5rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.desc {
		font-weight: 500;
	}
	.thumbs {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr));
		gap: 0.3rem;
	}
	.thumb {
		aspect-ratio: 1;
		min-height: 0;
		height: auto;
		padding: 0;
		border-radius: 6px;
		overflow: hidden;
		border: 2px solid var(--border);
		background: var(--surface-2);
	}
	.thumb.later {
		border-style: dashed;
	}
	.thumb.active {
		border: 2px solid var(--gold);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.history {
		display: grid;
		gap: 0.5rem;
		margin: 0.35rem 0 0;
		padding: 0.6rem 0 0;
		list-style: none;
		border-top: 1px solid var(--border);
	}
	.history li {
		display: grid;
		gap: 0.1rem;
		overflow-wrap: anywhere;
	}
	.when {
		display: block;
		font-size: 0.8rem;
		opacity: 0.85;
	}
	.decision {
		display: grid;
		gap: 0.4rem;
		align-content: start;
		padding: 1rem;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.advisory {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	.advisory strong {
		font-size: 1.35rem;
		font-variant-numeric: tabular-nums;
	}
	.formula {
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.verdict {
		padding: 0.4rem 0.6rem;
		border-radius: 6px;
		font-size: 0.9rem;
	}
	.verdict.approved {
		background: #dcf2e6;
		color: var(--up);
	}
	.verdict.rejected {
		background: #fbe3e1;
		color: var(--down);
	}
	.decision form {
		display: grid;
		gap: 0.75rem;
		margin-top: 0.5rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--border);
	}
	.decision .link {
		justify-self: start;
		margin-top: -0.4rem;
	}
	.buttons {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		gap: 0.5rem;
	}
</style>
