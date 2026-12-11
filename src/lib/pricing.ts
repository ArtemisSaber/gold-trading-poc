export const GRAMS_PER_TROY_OUNCE = 31.1034768;

/** Common gold finenesses shown in the live quote table. */
export const KARATS = [
	{ karat: 24, purity: 0.999 },
	{ karat: 22, purity: 0.916 },
	{ karat: 18, purity: 0.75 },
	{ karat: 14, purity: 0.585 },
	{ karat: 10, purity: 0.417 },
	{ karat: 9, purity: 0.375 }
] as const;

export function spotPerGram(spotPerOz: number): number {
	return spotPerOz / GRAMS_PER_TROY_OUNCE;
}

/**
 * The buy-in formula. The LLM supplies the estimates (gold weight, purity); the live quote
 * and the payout rate turn them into a price here, in code, so admins can audit every step.
 */
export function advisoryPrice(input: {
	goldWeightG: number;
	purity: number;
	spotPerOz: number;
	payoutRate: number;
}): number {
	const melt = input.goldWeightG * input.purity * spotPerGram(input.spotPerOz);
	return Math.round(melt * input.payoutRate * 100) / 100;
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatUsd(value: number | string | null | undefined): string {
	if (value === null || value === undefined || value === '') return '—';
	return usd.format(Number(value));
}
