<script lang="ts">
	import { setContext, untrack } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import { LiveQuote } from '#lib/live-quote.svelte.ts';
	import { formatUsd } from '#lib/pricing.ts';
	import { browserSupabase } from '#lib/supabase/browser.ts';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const live = new LiveQuote(untrack(() => data.quote));
	setContext('live-quote', live);

	$effect(() => live.connect(browserSupabase()));
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Gold Buy-in POC</title>
</svelte:head>

<header>
	<div class="bar">
		<a class="brand" href="/">Gold Buy-in <span class="poc">POC</span></a>

		<div class="ticker" title={live.current ? `Source: ${live.current.source}` : ''}>
			<span class="dot {live.status}" aria-label="Quote feed {live.status}"></span>
			<span class="muted pair">XAU/USD</span>
			<strong class:up={live.direction > 0} class:down={live.direction < 0}>
				{formatUsd(live.price)}
			</strong>
			<span class="muted unit">/ oz</span>
		</div>

		<nav>
			{#if data.user}
				<a href="/trade-in">Trade in</a>
				{#if data.role === 'admin'}<a href="/admin">Admin</a>{/if}
				<span class="muted email" title={data.user.email}>{data.user.email}</span>
				<form method="POST" action="/auth/logout">
					<button class="link">Sign out</button>
				</form>
			{:else}
				<a href="/auth">Sign in</a>
			{/if}
		</nav>
	</div>
</header>

<main>
	{@render children()}
</main>

<footer class="muted">
	Proof of concept. No real trade, offer or payment takes place. Prices are advisory.
</footer>

<style>
	header {
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.bar {
		max-width: 72rem;
		margin: 0 auto;
		padding: 0.75rem 1.5rem;
		display: flex;
		align-items: center;
		gap: 0.5rem 1.5rem;
		flex-wrap: wrap;
	}
	.brand {
		font-weight: 700;
		color: var(--text);
		text-decoration: none;
		white-space: nowrap;
	}
	.poc {
		font-size: 0.65rem;
		font-weight: 700;
		padding: 0.1rem 0.35rem;
		border-radius: 4px;
		background: var(--gold-soft);
		color: var(--gold-strong);
		vertical-align: middle;
	}
	.ticker {
		display: flex;
		align-items: baseline;
		gap: 0.35rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.ticker strong {
		transition: color 0.3s;
	}
	.pair,
	.unit {
		font-size: 0.85rem;
	}
	.up {
		color: var(--up);
	}
	.down {
		color: var(--down);
	}
	.dot {
		align-self: center;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--muted);
	}
	.dot.live {
		background: var(--up);
	}
	.dot.offline {
		background: var(--down);
	}
	nav {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 1.25rem;
		white-space: nowrap;
		min-width: 0;
	}
	nav a,
	nav :global(button.link) {
		text-decoration: none;
		font-weight: 500;
	}
	nav a:hover,
	nav :global(button.link:hover) {
		text-decoration: underline;
	}
	nav form {
		margin: 0;
	}
	.email {
		font-size: 0.85rem;
		max-width: 16rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	main {
		max-width: 72rem;
		margin: 0 auto;
		padding: 1.75rem 1.5rem;
	}
	footer {
		text-align: center;
		font-size: 0.8rem;
		padding: 2rem 1rem;
	}
	@media (max-width: 640px) {
		.bar {
			padding: 0.6rem 1rem;
		}
		.ticker {
			margin-left: auto;
		}
		nav {
			flex-basis: 100%;
			margin-left: 0;
			padding-top: 0.4rem;
			border-top: 1px solid var(--border);
		}
		.email {
			display: none;
		}
		nav form {
			margin-left: auto;
		}
		main {
			padding: 1.25rem 1rem;
		}
	}
</style>
