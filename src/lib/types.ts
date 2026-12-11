import type { Tables } from './database.types';

export type GoldQuote = Tables<'gold_quotes'>;
export type TradeIn = Tables<'trade_ins'>;
export type Role = 'customer' | 'admin';

export type TradeInStatus = 'evaluating' | 'awaiting_review' | 'approved' | 'rejected';

export const TRADE_IN_BUCKET = 'trade-in-images';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export function isImageType(value: string): value is ImageType {
	return (IMAGE_TYPES as readonly string[]).includes(value);
}

export const STATUS_LABEL: Record<TradeInStatus, string> = {
	evaluating: 'Evaluating',
	awaiting_review: 'Awaiting review',
	approved: 'Approved',
	rejected: 'Rejected'
};

/** A trade-in row plus a short-lived signed URL for its photo. */
export type TradeInWithImage = TradeIn & { image_url: string | null };
