<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Appraisal } from '#lib/appraisal-schema.ts';
	import PhotoPicker from '#lib/components/PhotoPicker.svelte';
	import { formatUsd } from '#lib/pricing.ts';
	import { refreshOnTradeInChanges } from '#lib/realtime.ts';
	import { browserSupabase } from '#lib/supabase/browser.ts';
	import {
		AMENDABLE,
		IMAGE_EXTENSIONS,
		isImageType,
		MAX_PHOTOS,
		STATUS_LABEL,
		TRADE_IN_BUCKET,
		type TradeIn,
		type TradeInStatus
	} from '#lib/types.ts';
	import type { PageProps, SubmitFunction } from './$types';

	let { data, form }: PageProps = $props();

	type Item = (typeof data.tradeIns)[number];

	const userId = $derived(data.user!.id);
	$effect(() => refreshOnTradeInChanges(`user_id=eq.${userId}`));

	/** The form that is working: 'new', or the id of the item being amended or answered. */
	let busy = $state<{ id: string; phase: 'uploading' | 'appraising' | 'sending' } | null>(null);
	let clientErrors = $state<Record<string, string | undefined>>({});
	let newCount = $state(0);

	let newPicker = $state<PhotoPicker>();
	const amendPickers: Record<string, PhotoPicker | undefined> = $state({});
	/** Open "add photos or details" panels, by item id, and the one opened last. */
	let openPanels = $state<Record<string, boolean>>({});
	let lastOpened = $state<string | null>(null);

	/** Where a drop outside any photo zone, or a paste, goes: the panel opened last, else the new form. */
	const defaultTarget = $derived(lastOpened && openPanels[lastOpened] ? lastOpened : 'new');

	const counts = $derived({
		inReview: data.tradeIns.filter((t) => t.status === 'evaluating' || t.status === 'awaiting_review').length,
		offers: data.tradeIns.filter((t) => t.status === 'approved').length,
		accepted: data.tradeIns
			.filter((t) => t.status === 'accepted')
			.reduce((sum, t) => sum + Number(t.final_price ?? 0), 0)
	});

	const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const formatDate = (iso: string) => dateFormat.format(new Date(iso));

	/** Short, customer-facing summary of the AI estimate, e.g. "ring · 18K · 5 g". */
	function estimate(item: TradeIn): string | null {
		const ai = item.ai_result as Appraisal | null;
		if (!ai || !ai.is_gold_item) return null;
		const parts = [ai.item_type.toLowerCase()];
		if (ai.karat) parts.push(`${ai.karat}K`);
		if (item.est_gold_weight_g != null) parts.push(`${Number(item.est_gold_weight_g)} g`);
		return parts.join(' · ');
	}

	/** An error for one form: from the browser (upload) or from the server action. */
	function errorFor(key: string): string | null {
		const client = clientErrors[key];
		if (client) return client;
		if (!form || !('error' in form)) return null;
		const formKey = form.action === 'submit' ? 'new' : 'id' in form ? form.id : null;
		return formKey === key ? (form.error ?? null) : null;
	}

	const justChanged = (item: Item) =>
		!!form && !('error' in form) && 'id' in form && form.id === item.id && form.action !== 'respond';

	// ---- Photos: uploads, page-wide drop and paste -----------------------------------------

	/** Upload the form's photos to Storage (RLS: own folder only) and send their paths instead. */
	async function uploadPhotos(formData: FormData): Promise<string | null> {
		const files = formData.getAll('image').filter((f): f is File => f instanceof File && f.size > 0);
		formData.delete('image');
		const results = await Promise.all(
			files.map(async (file): Promise<{ error: string } | { path: string }> => {
				const type = file.type;
				if (!isImageType(type)) return { error: `${file.name} is not a supported photo.` };
				const path = `${userId}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[type]}`;
				const { error } = await browserSupabase()
					.storage.from(TRADE_IN_BUCKET)
					.upload(path, file, { contentType: type });
				return error ? { error: `Upload failed: ${error.message}` } : { path };
			})
		);
		for (const result of results) {
			if ('error' in result) return result.error;
			formData.append('image_path', result.path);
		}
		return null;
	}

	function pickerFor(element: EventTarget | null): PhotoPicker | undefined {
		const key =
			(element instanceof Element && element.closest<HTMLElement>('[data-photos-for]')?.dataset.photosFor) ||
			defaultTarget;
		return key === 'new' ? newPicker : amendPickers[key];
	}

	let dragDepth = $state(0);
	const dragging = $derived(dragDepth > 0);
	const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

	// The whole page is a drop target, so a near miss never makes the browser open the image.
	function onDragEnter(event: DragEvent) {
		if (carriesFiles(event)) dragDepth++;
	}
	function onDragLeave(event: DragEvent) {
		if (carriesFiles(event)) dragDepth = Math.max(0, dragDepth - 1);
	}
	function onDragOver(event: DragEvent) {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		event.dataTransfer!.dropEffect = busy ? 'none' : 'copy';
	}
	function onDrop(event: DragEvent) {
		if (!carriesFiles(event)) return;
		const takenByZone = event.defaultPrevented;
		event.preventDefault();
		dragDepth = 0;
		if (!takenByZone && !busy) pickerFor(event.target)?.add(event.dataTransfer?.files ?? []);
	}

	/** Ctrl+V / Cmd+V anywhere on the page. Text pastes into fields are left alone. */
	function onPaste(event: ClipboardEvent) {
		const images = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
		if (images.length === 0 || busy) return;
		event.preventDefault();
		pickerFor(document.activeElement)?.add(images);
	}

	// ---- Forms ------------------------------------------------------------------------------

	const submitNew: SubmitFunction = async ({ formData, cancel }) => {
		clientErrors.new = undefined;
		if (newCount === 0) {
			clientErrors.new = 'Add a photo of the item.';
			return cancel();
		}
		busy = { id: 'new', phase: 'uploading' };
		const uploadError = await uploadPhotos(formData);
		if (uploadError) {
			clientErrors.new = uploadError;
			busy = null;
			return cancel();
		}
		busy = { id: 'new', phase: 'appraising' };
		return async ({ result, update }) => {
			await update();
			busy = null;
			if (result.type === 'success') newPicker?.clear();
		};
	};

	const submitAmend =
		(item: Item): SubmitFunction =>
		async ({ formData, cancel }) => {
			clientErrors[item.id] = undefined;
			busy = { id: item.id, phase: 'uploading' };
			const uploadError = await uploadPhotos(formData);
			if (uploadError) {
				clientErrors[item.id] = uploadError;
				busy = null;
				return cancel();
			}
			busy = { id: item.id, phase: 'appraising' };
			return async ({ result, update }) => {
				await update();
				busy = null;
				if (result.type === 'success') {
					openPanels[item.id] = false;
					amendPickers[item.id]?.clear();
				}
			};
		};

	const submitResponse =
		(item: Item): SubmitFunction =>
		({ submitter, cancel }) => {
			clientErrors[item.id] = undefined;
			const decision = submitter instanceof HTMLButtonElement ? submitter.value : '';
			if (
				decision === 'decline' &&
				!confirm(`Decline the offer of ${formatUsd(item.final_price)}? This closes the item.`)
			) {
				return cancel();
			}
			busy = { id: item.id, phase: 'sending' };
			return async ({ update }) => {
				await update();
				busy = null;
			};
		};

	const KARATS = [24, 22, 21, 18, 14, 10, 9];
</script>

<svelte:window
	ondragenter={onDragEnter}
	ondragleave={onDragLeave}
	ondragover={onDragOver}
	ondrop={onDrop}
	onpaste={onPaste}
/>

<div class="page-head">
	<h1>Trade in gold</h1>
	<p class="muted">
		Send photos, get an estimate against the live gold price, and our team makes you an offer.
	</p>
</div>

<div class="layout">
	<section class="card new">
		<h2>New trade-in</h2>
		<form
			method="POST"
			action="?/submit"
			enctype="multipart/form-data"
			data-photos-for="new"
			use:enhance={submitNew}
		>
			<div>
				<PhotoPicker
					bind:this={newPicker}
					bind:count={newCount}
					label="Photos of the item"
					max={MAX_PHOTOS}
					highlight={dragging && defaultTarget === 'new'}
					disabled={!!busy}
				/>
				<p class="muted small hint-line">JPEG, PNG, WebP or GIF, up to 5 MB each. Show the hallmark if you can.</p>
			</div>

			<label class="field">
				<span class="label">Description <span class="hint">(optional)</span></span>
				<textarea
					name="description"
					rows="3"
					maxlength="1000"
					placeholder="e.g. 18K wedding band, bought in Italy"
				></textarea>
			</label>

			<div class="row">
				<label class="field">
					<span class="label">Weight <span class="hint">(g, if known)</span></span>
					<input name="declared_weight_g" type="number" step="0.01" min="0.01" inputmode="decimal" />
				</label>
				<label class="field">
					<span class="label">Karat <span class="hint">(if known)</span></span>
					<select name="declared_karat">
						<option value="">Unknown</option>
						{#each KARATS as k (k)}<option value={k}>{k}K</option>{/each}
					</select>
				</label>
			</div>

			{#if errorFor('new')}<p class="error">{errorFor('new')}</p>{/if}

			<button disabled={!!busy}>
				{#if busy?.id === 'new' && busy.phase === 'uploading'}
					Uploading {newCount === 1 ? 'photo' : 'photos'}…
				{:else if busy?.id === 'new'}
					Appraising…
				{:else}
					Submit for appraisal
				{/if}
			</button>
			{#if busy?.id === 'new' && busy.phase === 'appraising'}
				<p class="muted small">The AI appraiser is looking at your photos. This can take up to a minute.</p>
			{/if}
		</form>
	</section>

	<section class="items">
		<div class="stats card">
			<div><span class="muted small">Items</span><strong>{data.tradeIns.length}</strong></div>
			<div><span class="muted small">In review</span><strong>{counts.inReview}</strong></div>
			<div><span class="muted small">Offers to answer</span><strong>{counts.offers}</strong></div>
			<div><span class="muted small">Accepted</span><strong>{formatUsd(counts.accepted)}</strong></div>
		</div>

		<h2>My items</h2>
		{#if data.tradeIns.length === 0}
			<p class="muted empty">Nothing yet. Submit your first item.</p>
		{/if}

		{#each data.tradeIns as item (item.id)}
			{@const status = item.status as TradeInStatus}
			{@const est = estimate(item)}
			{@const cover = item.photos[0]}
			{@const lastUpdate = item.amendments.at(-1)}
			{@const error = errorFor(item.id)}
			{@const room = MAX_PHOTOS - item.photos.length}
			{@const working = busy?.id === item.id}
			<article class="card item" class:highlight={justChanged(item)}>
				<a class="thumb" href={cover?.url} target="_blank" rel="noreferrer" title="Open the photo">
					{#if cover?.url}<img src={cover.url} alt="Trade-in item" loading="lazy" />{/if}
					{#if item.photos.length > 1}<span class="count">{item.photos.length} photos</span>{/if}
				</a>

				<div class="body">
					<div class="meta">
						<span class="badge {status}">{STATUS_LABEL[status]}</span>
						<span class="muted small">
							{lastUpdate ? `Updated ${formatDate(lastUpdate.created_at)}` : formatDate(item.created_at)}
						</span>
					</div>

					{#if item.description}<p class="desc">{item.description}</p>{/if}
					{#if est}<p class="muted small">AI estimate: {est}</p>{/if}

					<div class="outcome">
						{#if status === 'evaluating'}
							<span class="muted">Being appraised…</span>
						{:else if status === 'awaiting_review'}
							{#if item.advisory_price != null}
								<span class="price">{formatUsd(item.advisory_price)}</span>
								<span class="muted small">estimate, our team is reviewing it</span>
							{:else}
								<span class="muted">Our team will price this item by hand.</span>
							{/if}
						{:else if status === 'approved'}
							<span class="price offer">{formatUsd(item.final_price)}</span>
							<span class="muted small">our offer</span>
						{:else if status === 'accepted'}
							<span class="price offer">{formatUsd(item.final_price)}</span>
							<span class="muted small">
								accepted {item.customer_responded_at ? formatDate(item.customer_responded_at) : ''}
							</span>
						{:else if status === 'declined'}
							<span class="muted">You declined our offer of {formatUsd(item.final_price)}.</span>
						{:else}
							<span class="muted">We can't make an offer for this item.</span>
						{/if}
					</div>

					{#if item.admin_note && status !== 'evaluating' && status !== 'awaiting_review'}
						<p class="note small"><strong>From our team:</strong> {item.admin_note}</p>
					{/if}

					{#if status === 'approved'}
						<form method="POST" action="?/respond" class="respond" use:enhance={submitResponse(item)}>
							<input type="hidden" name="id" value={item.id} />
							<input type="hidden" name="price" value={item.final_price} />
							<button name="decision" value="accept" disabled={!!busy}>
								{working ? 'Sending…' : 'Accept offer'}
							</button>
							<button name="decision" value="decline" class="secondary" disabled={!!busy}>Decline</button>
						</form>
					{:else if status === 'accepted'}
						<p class="muted small">Next, we'd check the item in person. This is a demo: no real trade takes place.</p>
					{/if}
				</div>

				{#if error && !openPanels[item.id]}<p class="error small wide">{error}</p>{/if}

				{#if AMENDABLE.includes(status)}
					<details
						class="amend wide"
						data-photos-for={item.id}
						bind:open={openPanels[item.id]}
						ontoggle={(e) => {
							if (e.currentTarget.open) lastOpened = item.id;
						}}
					>
						<summary>
							{status === 'rejected' ? 'Add photos or details and ask again' : 'Add photos or details'}
						</summary>
						<form method="POST" action="?/amend" enctype="multipart/form-data" use:enhance={submitAmend(item)}>
							<input type="hidden" name="id" value={item.id} />
							{#if room > 0}
								<PhotoPicker
									bind:this={amendPickers[item.id]}
									label="More photos"
									max={room}
									highlight={dragging && defaultTarget === item.id}
									disabled={!!busy}
								/>
							{:else}
								<p class="muted small">This item has the maximum of {MAX_PHOTOS} photos.</p>
							{/if}
							<label class="field">
								<span class="label">Note <span class="hint">(optional)</span></span>
								<textarea
									name="note"
									rows="2"
									maxlength="1000"
									placeholder="e.g. Close-up of the 750 stamp. I weighed it: 5.4 g."
								></textarea>
							</label>
							<div class="row">
								<label class="field">
									<span class="label">Weight <span class="hint">(g)</span></span>
									<input
										name="declared_weight_g"
										type="number"
										step="0.01"
										min="0.01"
										inputmode="decimal"
										placeholder={item.declared_weight_g != null
											? `${Number(item.declared_weight_g)} (unchanged)`
											: 'not given'}
									/>
								</label>
								<label class="field">
									<span class="label">Karat</span>
									<select name="declared_karat">
										<option value="">
											{item.declared_karat != null ? `${item.declared_karat}K (unchanged)` : 'Unknown'}
										</option>
										{#each KARATS.filter((k) => k !== item.declared_karat) as k (k)}
											<option value={k}>{k}K</option>
										{/each}
									</select>
								</label>
							</div>
							{#if status === 'approved'}
								<p class="warn small">
									Sending this withdraws the offer of {formatUsd(item.final_price)} until our team has looked
									again. The new offer can be higher or lower.
								</p>
							{/if}
							{#if error}<p class="error small">{error}</p>{/if}
							<div class="actions">
								<button disabled={!!busy}>
									{#if working && busy?.phase === 'uploading'}Uploading…{:else if working}Appraising…{:else}Send for a new appraisal{/if}
								</button>
								<button type="button" class="secondary" disabled={working} onclick={() => (openPanels[item.id] = false)}>
									Cancel
								</button>
							</div>
						</form>
					</details>
				{/if}
			</article>
		{/each}
	</section>
</div>

<style>
	.page-head {
		display: grid;
		gap: 0.35rem;
		margin-bottom: 1.5rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 24rem) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}
	.new {
		position: sticky;
		top: 1rem;
	}
	@media (max-width: 860px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
		.new {
			position: static;
		}
	}
	h2 {
		margin-bottom: 1rem;
	}
	form {
		display: grid;
		gap: 1rem;
	}
	.hint-line {
		margin-top: 0.35rem;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(4, auto);
		justify-content: start;
		gap: 0.75rem 2.5rem;
		margin-bottom: 1.5rem;
	}
	.stats div {
		display: grid;
	}
	.stats strong {
		font-size: 1.35rem;
		font-variant-numeric: tabular-nums;
	}
	.empty {
		padding: 1rem 0;
	}
	.item {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		gap: 0.75rem 1rem;
		margin-bottom: 0.75rem;
		padding: 1rem;
	}
	.item.highlight {
		border-color: var(--gold);
		box-shadow: 0 0 0 3px var(--gold-soft);
	}
	.wide {
		grid-column: 1 / -1;
	}
	.thumb {
		position: relative;
		display: block;
		width: 6.5rem;
		aspect-ratio: 1;
		border-radius: 8px;
		overflow: hidden;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.count {
		position: absolute;
		left: 0.3rem;
		bottom: 0.3rem;
		padding: 0.05rem 0.4rem;
		border-radius: 999px;
		background: rgb(0 0 0 / 0.65);
		color: #fff;
		font-size: 0.72rem;
		font-weight: 600;
	}
	.body {
		display: grid;
		gap: 0.35rem;
		align-content: start;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 0.75rem;
	}
	.desc {
		font-weight: 500;
	}
	.outcome {
		font-size: 0.95rem;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.5rem;
		margin-top: 0.25rem;
	}
	.price {
		font-size: 1.2rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.price.offer {
		color: var(--up);
	}
	.note {
		margin-top: 0.25rem;
		padding: 0.5rem 0.65rem;
		border-radius: 6px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.respond {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.35rem;
	}
	.amend {
		border-top: 1px solid var(--border);
		padding-top: 0.6rem;
	}
	.amend summary {
		cursor: pointer;
		width: fit-content;
		color: var(--gold-strong);
		font-weight: 600;
		font-size: 0.9rem;
	}
	.amend[open] summary {
		margin-bottom: 0.85rem;
	}
	.amend form {
		gap: 0.85rem;
	}
	.warn {
		padding: 0.5rem 0.65rem;
		border-radius: 6px;
		background: var(--warn-bg);
		border: 1px solid var(--warn-border);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	@media (max-width: 480px) {
		.item {
			grid-template-columns: 4.5rem minmax(0, 1fr);
			gap: 0.75rem;
		}
		.thumb {
			width: 4.5rem;
		}
		.stats {
			grid-template-columns: repeat(2, auto);
			gap: 0.75rem 2rem;
		}
	}
</style>
