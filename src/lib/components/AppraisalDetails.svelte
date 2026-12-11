<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Appraisal } from '../appraisal-schema';
	import type { TradeIn } from '../types';

	let { item, actions }: { item: TradeIn; actions?: Snippet } = $props();

	const ai = $derived(item.ai_result as Appraisal | null);

	const WEIGHT_BASIS: Record<Appraisal['weight_basis'], string> = {
		declared: 'customer’s declaration',
		visual_estimate: 'photo estimate',
		declared_and_visual: 'declaration + photo',
		unknown: 'unknown'
	};
</script>

<section class="ai">
	<header>
		<h3>AI appraisal</h3>
		{#if item.ai_model}<span class="muted model">{item.ai_model}</span>{/if}
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</header>

	{#if item.status === 'evaluating'}
		<p class="muted">Running…</p>
	{/if}
	{#if item.ai_error}
		<p class="callout error-box">AI appraisal failed: {item.ai_error}</p>
	{/if}

	{#if ai}
		<dl>
			<dt>Item</dt>
			<dd>
				{ai.item_type}
				{#if !ai.is_gold_item}<span class="badge rejected">not gold?</span>{/if}
			</dd>
			<dt>Karat / purity</dt>
			<dd>
				{ai.karat != null ? `${ai.karat}K` : 'Unknown'}
				{#if item.est_purity != null}<span class="muted">({Number(item.est_purity).toFixed(3)})</span>{/if}
			</dd>
			<dt>Gold weight</dt>
			<dd>
				{item.est_gold_weight_g != null ? `${Number(item.est_gold_weight_g)} g` : 'Unknown'}
				{#if ai.total_weight_g != null && ai.total_weight_g !== Number(item.est_gold_weight_g)}
					<span class="muted">(total {ai.total_weight_g} g)</span>
				{/if}
			</dd>
			<dt>Weight from</dt>
			<dd>{WEIGHT_BASIS[ai.weight_basis]}</dd>
			<dt>Hallmarks</dt>
			<dd>{ai.hallmarks.length ? ai.hallmarks.join(', ') : 'none seen'}</dd>
			<dt>Confidence</dt>
			<dd><span class="conf {ai.confidence}">{ai.confidence}</span></dd>
		</dl>

		<p class="summary">{ai.summary}</p>

		{#if ai.risk_flags.length}
			<div class="callout">
				<strong>Check in person</strong>
				<ul>
					{#each ai.risk_flags as flag, i (i)}<li>{flag}</li>{/each}
				</ul>
			</div>
		{/if}

		<details>
			<summary>Reasoning</summary>
			<p>{ai.reasoning}</p>
		</details>
	{/if}
</section>

<style>
	.ai {
		display: grid;
		gap: 0.6rem;
		align-content: start;
	}
	header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.25rem 0.6rem;
	}
	.model {
		font-size: 0.75rem;
		font-family: ui-monospace, monospace;
	}
	.actions {
		margin-left: auto;
	}
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 0.2rem 1rem;
		margin: 0;
		font-size: 0.875rem;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
	}
	.conf {
		text-transform: capitalize;
		font-weight: 600;
	}
	.conf.low {
		color: var(--down);
	}
	.conf.medium {
		color: var(--gold-strong);
	}
	.conf.high {
		color: var(--up);
	}
	.summary {
		font-size: 0.875rem;
	}
	.callout {
		font-size: 0.85rem;
		padding: 0.6rem 0.75rem;
		border-radius: 6px;
		background: var(--warn-bg);
		border: 1px solid var(--warn-border);
	}
	.callout ul {
		margin: 0.3rem 0 0;
		padding-left: 1.1rem;
	}
	.error-box {
		background: #fdecea;
		border-color: #f3c3be;
		color: var(--down);
	}
	details {
		font-size: 0.85rem;
	}
	summary {
		cursor: pointer;
		color: var(--gold-strong);
	}
	details p {
		margin-top: 0.4rem;
		color: var(--muted);
	}
</style>
