<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Appraisal } from '#lib/appraisal-schema.ts';
	import { formatUsd } from '#lib/pricing.ts';
	import { refreshOnTradeInChanges } from '#lib/realtime.ts';
	import { browserSupabase } from '#lib/supabase/browser.ts';
	import {
		isImageType,
		MAX_IMAGE_BYTES,
		STATUS_LABEL,
		TRADE_IN_BUCKET,
		type TradeIn,
		type TradeInStatus
	} from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let phase = $state<'idle' | 'uploading' | 'appraising'>('idle');
	let clientError = $state<string | null>(null);
	let preview = $state<string | null>(null);

	const userId = $derived(data.user!.id);
	const approvedTotal = $derived(
		data.tradeIns
			.filter((t) => t.status === 'approved')
			.reduce((sum, t) => sum + Number(t.final_price ?? 0), 0)
	);
	const inReview = $derived(
		data.tradeIns.filter((t) => t.status === 'evaluating' || t.status === 'awaiting_review').length
	);

	$effect(() => refreshOnTradeInChanges(`user_id=eq.${userId}`));

	const EXT: Record<string, string> = {
		'image/jpeg': 'jpg',
		'image/png': 'png',
		'image/webp': 'webp',
		'image/gif': 'gif'
	};

	const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	let fileInput = $state<HTMLInputElement>();
	let selected = $state<{ name: string; size: number } | null>(null);
	/** dragenter/dragleave fire for every child element; count them to know when the drag left the page. */
	let dragDepth = $state(0);
	const dragging = $derived(dragDepth > 0);

	/**
	 * Use this file for the trade-in, however it arrived (picker, drop or paste). It is put into
	 * the form's file input, so the submit handler and the no-JavaScript fallback stay the same.
	 */
	function selectFile(file: File | null) {
		clientError = null;
		if (preview) URL.revokeObjectURL(preview);
		preview = null;
		selected = null;
		if (!fileInput) return;

		if (file && !isImageType(file.type)) {
			clientError = `That file is ${file.type || 'not an image'}. Use a JPEG, PNG, WebP or GIF photo.`;
			file = null;
		} else if (file && file.size > MAX_IMAGE_BYTES) {
			clientError = 'The photo must be 5 MB or smaller.';
			file = null;
		}
		if (!file) {
			fileInput.value = '';
			return;
		}

		if (fileInput.files?.[0] !== file) {
			const transfer = new DataTransfer();
			transfer.items.add(file);
			fileInput.files = transfer.files;
		}
		preview = URL.createObjectURL(file);
		selected = { name: file.name, size: file.size };
	}

	/** The first image among some files, or else the first file (so the error names its type). */
	function pickImage(files: FileList | undefined | null): File | null {
		const list = Array.from(files ?? []);
		return list.find((f) => f.type.startsWith('image/')) ?? list[0] ?? null;
	}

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
		event.dataTransfer!.dropEffect = phase === 'idle' ? 'copy' : 'none';
	}
	function onDrop(event: DragEvent) {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		dragDepth = 0;
		if (phase === 'idle') selectFile(pickImage(event.dataTransfer?.files));
	}

	/** Ctrl+V / Cmd+V anywhere on the page. Text pastes into fields are left alone. */
	function onPaste(event: ClipboardEvent) {
		const image = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
		if (!image || phase !== 'idle') return;
		event.preventDefault();
		selectFile(image);
	}

	function formatSize(bytes: number): string {
		return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}

	/** Short, customer-facing summary of the AI estimate, e.g. "Ring · 18K · 5 g". */
	function estimate(item: TradeIn): string | null {
		const ai = item.ai_result as Appraisal | null;
		if (!ai || !ai.is_gold_item) return null;
		const parts = [ai.item_type.toLowerCase()];
		if (ai.karat) parts.push(`${ai.karat}K`);
		if (item.est_gold_weight_g != null) parts.push(`${Number(item.est_gold_weight_g)} g`);
		return parts.join(' · ');
	}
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
	<p class="muted">Send a photo, get an estimate against the live gold price, and our team confirms the offer.</p>
</div>

<div class="layout">
	<section class="card new">
		<h2>New trade-in</h2>
		<form
			method="POST"
			action="?/submit"
			enctype="multipart/form-data"
			use:enhance={async ({ formData, cancel }) => {
				clientError = null;
				const file = formData.get('image');
				if (!(file instanceof File) || file.size === 0) {
					clientError = 'Choose a photo of the item.';
					return cancel();
				}
				if (!isImageType(file.type)) {
					clientError = 'Use a JPEG, PNG, WebP or GIF photo.';
					return cancel();
				}
				if (file.size > MAX_IMAGE_BYTES) {
					clientError = 'The photo must be 5 MB or smaller.';
					return cancel();
				}

				// Upload straight to Supabase Storage (RLS: only into our own folder).
				phase = 'uploading';
				const path = `${userId}/${crypto.randomUUID()}.${EXT[file.type]}`;
				const { error } = await browserSupabase()
					.storage.from(TRADE_IN_BUCKET)
					.upload(path, file, { contentType: file.type });
				if (error) {
					clientError = `Upload failed: ${error.message}`;
					phase = 'idle';
					return cancel();
				}
				formData.delete('image');
				formData.set('image_path', path);
				phase = 'appraising';

				return async ({ result, update }) => {
					await update();
					phase = 'idle';
					if (result.type === 'success') {
						if (preview) URL.revokeObjectURL(preview);
						preview = null;
						selected = null;
					}
				};
			}}
		>
			<div class="field">
				<span class="label" id="photo-label">Photo of the item</span>
				<label class="dropzone" class:dragging class:has-file={!!selected}>
					<!-- Visually hidden but focusable: Enter/Space opens the picker. -->
					<input
						bind:this={fileInput}
						class="visually-hidden"
						name="image"
						type="file"
						accept="image/jpeg,image/png,image/webp,image/gif"
						aria-labelledby="photo-label"
						onchange={(e) => selectFile(e.currentTarget.files?.[0] ?? null)}
					/>
					{#if preview && selected}
						<img class="preview" src={preview} alt="Selected item" />
						<span class="file-name">{selected.name}</span>
						<span class="muted small">{formatSize(selected.size)} · click, drop or paste to replace</span>
					{:else if dragging}
						<span class="drop-title">Drop the photo here</span>
					{:else}
						<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
							<path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
						</svg>
						<span class="drop-title">Drag a photo here, or <u>choose a file</u></span>
						<span class="muted small">You can also paste an image (Ctrl+V / ⌘V)</span>
					{/if}
				</label>
				<span class="muted small">JPEG, PNG, WebP or GIF, up to 5 MB. Show hallmarks if you can.</span>
				{#if selected && phase === 'idle'}
					<button type="button" class="link small remove" onclick={() => selectFile(null)}>Remove photo</button>
				{/if}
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
						{#each [24, 22, 21, 18, 14, 10, 9] as k (k)}<option value={k}>{k}K</option>{/each}
					</select>
				</label>
			</div>

			{#if clientError || form?.error}<p class="error">{clientError ?? form?.error}</p>{/if}

			<button disabled={phase !== 'idle'}>
				{#if phase === 'uploading'}Uploading photo…{:else if phase === 'appraising'}Appraising…{:else}Submit for appraisal{/if}
			</button>
			{#if phase === 'appraising'}
				<p class="muted small">The AI appraiser is looking at your photo. This can take up to a minute.</p>
			{/if}
		</form>
	</section>

	<section class="items">
		<div class="stats card">
			<div><span class="muted small">Items</span><strong>{data.tradeIns.length}</strong></div>
			<div><span class="muted small">In review</span><strong>{inReview}</strong></div>
			<div><span class="muted small">Approved value</span><strong>{formatUsd(approvedTotal)}</strong></div>
		</div>

		<h2>My items</h2>
		{#if data.tradeIns.length === 0}
			<p class="muted empty">Nothing yet. Submit your first item.</p>
		{/if}

		{#each data.tradeIns as item (item.id)}
			{@const status = item.status as TradeInStatus}
			{@const est = estimate(item)}
			<article class="card item" class:highlight={form?.submitted === item.id}>
				<div class="thumb">
					{#if item.image_url}<img src={item.image_url} alt="Trade-in item" loading="lazy" />{/if}
				</div>

				<div class="body">
					<div class="meta">
						<span class="badge {status}">{STATUS_LABEL[status]}</span>
						<span class="muted small">{dateFormat.format(new Date(item.created_at))}</span>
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
							<span class="muted small">confirmed offer</span>
						{:else}
							<span class="muted">We can't make an offer for this item.</span>
						{/if}
					</div>

					{#if item.admin_note && (status === 'approved' || status === 'rejected')}
						<p class="note small"><strong>From our team:</strong> {item.admin_note}</p>
					{/if}
				</div>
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
	.row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	.dropzone {
		position: relative;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.3rem;
		min-height: 9.5rem;
		padding: 1rem;
		text-align: center;
		border: 2px dashed var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s;
	}
	.dropzone:hover,
	.dropzone:focus-within {
		border-color: var(--gold);
	}
	.dropzone:focus-within {
		box-shadow: 0 0 0 3px var(--gold-soft);
	}
	.dropzone.dragging {
		border-color: var(--gold);
		background: var(--gold-soft);
	}
	.dropzone.has-file {
		border-style: solid;
	}
	.drop-title {
		font-weight: 600;
	}
	.drop-title u {
		color: var(--gold-strong);
	}
	.icon {
		width: 1.75rem;
		height: 1.75rem;
		fill: none;
		stroke: var(--gold-strong);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.preview {
		max-height: 11rem;
		width: auto;
		border-radius: 6px;
	}
	.file-name {
		font-weight: 600;
		font-size: 0.9rem;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.remove {
		justify-self: start;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(3, auto);
		justify-content: start;
		gap: 0.5rem 2.5rem;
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
		gap: 1rem;
		margin-bottom: 0.75rem;
		padding: 1rem;
	}
	.item.highlight {
		border-color: var(--gold);
		box-shadow: 0 0 0 3px var(--gold-soft);
	}
	.thumb {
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
	@media (max-width: 480px) {
		.item {
			grid-template-columns: 4.5rem minmax(0, 1fr);
			gap: 0.75rem;
		}
		.thumb {
			width: 4.5rem;
		}
		.stats {
			gap: 0.5rem 1.5rem;
		}
	}
</style>
