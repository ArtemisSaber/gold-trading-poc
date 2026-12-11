import { z } from 'zod';

/** What the LLM returns for one photo. Shared so the UI can type the stored ai_result. */
export const AppraisalSchema = z.object({
	is_gold_item: z
		.boolean()
		.describe('False if the photo does not show an item that is plausibly made of gold.'),
	item_type: z.string().describe('e.g. ring, chain, bracelet, earrings, coin, bar, scrap'),
	summary: z.string().describe('One or two sentences describing the item as seen in the photo.'),
	hallmarks: z
		.array(z.string())
		.describe('Stamps or hallmarks you can read, verbatim (e.g. "750", "14K"). Empty if none.'),
	karat: z
		.number()
		.nullable()
		.describe('Estimated karat as a number of karats, e.g. 22, 18, 14 (not a fraction). Null if unknown.'),
	purity: z
		.number()
		.nullable()
		.describe('Estimated fraction of pure gold between 0 and 1, e.g. 0.75 for 18K.'),
	total_weight_g: z.number().nullable().describe('Estimated total weight of the item in grams.'),
	gold_weight_g: z
		.number()
		.nullable()
		.describe(
			'Weight in grams of the karat-gold metal (the alloy as stamped), excluding stones and non-gold parts. Do not multiply by purity: the price calculation applies purity separately.'
		),
	weight_basis: z
		.enum(['declared', 'visual_estimate', 'declared_and_visual', 'unknown'])
		.describe('Where the weight estimate comes from.'),
	confidence: z.enum(['low', 'medium', 'high']),
	reasoning: z.string().describe('Short explanation of the estimates, for the reviewing admin.'),
	risk_flags: z
		.array(z.string())
		.describe('Things an appraiser must check in person before paying. Empty if none.')
});

export type Appraisal = z.infer<typeof AppraisalSchema>;
