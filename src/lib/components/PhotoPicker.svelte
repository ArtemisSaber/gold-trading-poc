<!--
	Several photos for one form, chosen with the file dialog, dropped on the zone, or handed in
	by the page (add(), for drops elsewhere on the page and pastes). The photos are kept in the
	form's file input, so the form submits them like any file field, also without JavaScript.
-->
<script lang="ts">
	import { isImageType, MAX_IMAGE_BYTES } from '../types';

	interface Props {
		label: string;
		/** How many photos may be added here. */
		max: number;
		/** A file is being dragged over the page and a drop outside any zone would land here. */
		highlight?: boolean;
		disabled?: boolean;
		/** The file input's name. */
		name?: string;
		/** How many photos are selected (bindable, read-only for the parent). */
		count?: number;
	}

	let { label, max, highlight = false, disabled = false, name = 'image', count = $bindable(0) }: Props = $props();

	type Selected = { file: File; url: string; key: number };

	const id = $props.id();
	let input = $state<HTMLInputElement>();
	let selected = $state<Selected[]>([]);
	let message = $state<string | null>(null);
	/** dragenter/dragleave fire for every child; count them to know when the drag left the zone. */
	let over = $state(0);
	let nextKey = 0;

	$effect(() => () => selected.forEach((s) => URL.revokeObjectURL(s.url)));

	/** Put the selection into the file input, so the form submits exactly these files. */
	function sync() {
		if (input) {
			const transfer = new DataTransfer();
			for (const s of selected) transfer.items.add(s.file);
			input.files = transfer.files;
		}
		count = selected.length;
	}

	/** Add photos. Files that aren't usable photos are skipped with a message. */
	export function add(files: Iterable<File>) {
		if (disabled) return;
		const problems: string[] = [];
		let leftOut = 0;
		for (const file of files) {
			if (!isImageType(file.type)) {
				problems.push(`${file.name || 'That file'} is not a JPEG, PNG, WebP or GIF photo.`);
			} else if (file.size > MAX_IMAGE_BYTES) {
				problems.push(`${file.name || 'That photo'} is larger than 5 MB.`);
			} else if (selected.length >= max) {
				leftOut++;
			} else {
				selected.push({ file, url: URL.createObjectURL(file), key: nextKey++ });
			}
		}
		if (leftOut) problems.push(`You can add up to ${max} photo${max === 1 ? '' : 's'}; ${leftOut} left out.`);
		message = problems.join(' ') || null;
		sync();
	}

	export function clear() {
		selected.forEach((s) => URL.revokeObjectURL(s.url));
		selected = [];
		message = null;
		sync();
	}

	function remove(key: number) {
		const gone = selected.find((s) => s.key === key);
		if (gone) URL.revokeObjectURL(gone.url);
		selected = selected.filter((s) => s.key !== key);
		message = null;
		sync();
	}

	const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

	function ondragenter(event: DragEvent) {
		if (carriesFiles(event)) over++;
	}
	function ondragleave(event: DragEvent) {
		if (carriesFiles(event)) over = Math.max(0, over - 1);
	}
	function ondragover(event: DragEvent) {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		event.dataTransfer!.dropEffect = disabled ? 'none' : 'copy';
	}
	// preventDefault also tells the page's own drop handler that this drop is taken.
	function ondrop(event: DragEvent) {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		over = 0;
		add(event.dataTransfer?.files ?? []);
	}
</script>

<div class="field">
	<span class="label" id="{id}-label">{label}</span>
	<div
		class="photos"
		class:empty={selected.length === 0}
		class:dragging={over > 0 || highlight}
		role="group"
		aria-labelledby="{id}-label"
		{ondragenter}
		{ondragleave}
		{ondragover}
		{ondrop}
	>
		{#each selected as s, i (s.key)}
			<figure class="thumb">
				<img src={s.url} alt="Photo {i + 1}" />
				<button
					type="button"
					class="remove"
					aria-label="Remove photo {i + 1}"
					title="Remove"
					{disabled}
					onclick={() => remove(s.key)}>×</button
				>
			</figure>
		{/each}

		<!-- Always rendered, so the input keeps its files; hidden once the limit is reached. -->
		<label class="zone" class:full={selected.length >= max}>
			<input
				bind:this={input}
				class="visually-hidden"
				type="file"
				{name}
				multiple
				accept="image/jpeg,image/png,image/webp,image/gif"
				aria-labelledby="{id}-label"
				{disabled}
				onchange={(e) => add(Array.from(e.currentTarget.files ?? []))}
			/>
			{#if selected.length === 0}
				<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
					<path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
				</svg>
				<span class="title">{over > 0 || highlight ? 'Drop the photos here' : 'Drag photos here, or'}
					{#if !(over > 0 || highlight)}<u>choose files</u>{/if}</span>
				<span class="muted small">or paste (Ctrl+V / ⌘V) · up to {max}</span>
			{:else}
				<span class="plus" aria-hidden="true">+</span>
				<span class="small">Add more</span>
			{/if}
		</label>
	</div>
	{#if message}<p class="error small">{message}</p>{/if}
</div>

<style>
	.photos {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr));
		gap: 0.5rem;
		border-radius: 8px;
	}
	.thumb {
		position: relative;
		margin: 0;
		aspect-ratio: 1;
		border-radius: 8px;
		overflow: hidden;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.remove {
		position: absolute;
		top: 0.2rem;
		right: 0.2rem;
		width: 1.5rem;
		height: 1.5rem;
		min-height: 0;
		padding: 0;
		border-radius: 50%;
		border: none;
		background: rgb(0 0 0 / 0.6);
		color: #fff;
		font-size: 1rem;
		line-height: 1;
	}
	.remove:hover:not(:disabled) {
		background: var(--down);
	}
	.zone {
		position: relative;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 0.2rem;
		aspect-ratio: 1;
		padding: 0.5rem;
		text-align: center;
		border: 2px dashed var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		color: var(--gold-strong);
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s;
	}
	.empty .zone {
		grid-column: 1 / -1;
		aspect-ratio: auto;
		min-height: 9rem;
		padding: 1rem;
		color: inherit;
	}
	.zone.full {
		display: none;
	}
	.zone:hover,
	.zone:focus-within {
		border-color: var(--gold);
	}
	.zone:focus-within {
		box-shadow: 0 0 0 3px var(--gold-soft);
	}
	.dragging .zone {
		border-color: var(--gold);
		background: var(--gold-soft);
	}
	.title {
		font-weight: 600;
	}
	.title u {
		color: var(--gold-strong);
	}
	.plus {
		font-size: 1.5rem;
		line-height: 1;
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
</style>
