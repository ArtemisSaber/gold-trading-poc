import type { Tables } from './database.types';

export type GoldQuote = Tables<'gold_quotes'>;
export type TradeIn = Tables<'trade_ins'>;
export type TradeInAmendment = Tables<'trade_in_amendments'>;
export type Role = 'customer' | 'admin';

export type TradeInStatus =
	| 'evaluating'
	| 'awaiting_review'
	| 'approved'
	| 'rejected'
	| 'accepted'
	| 'declined';

export const TRADE_IN_BUCKET = 'trade-in-images';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Photos per trade-in, including ones added later. Also enforced in the database. */
export const MAX_PHOTOS = 6;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export function isImageType(value: string): value is ImageType {
	return (IMAGE_TYPES as readonly string[]).includes(value);
}

export const STATUS_LABEL: Record<TradeInStatus, string> = {
	evaluating: 'Evaluating',
	awaiting_review: 'Awaiting review',
	approved: 'Offer made',
	rejected: 'No offer',
	accepted: 'Accepted',
	declined: 'Declined'
};

/** Statuses in which the customer may add photos or details. */
export const AMENDABLE: readonly TradeInStatus[] = ['awaiting_review', 'approved', 'rejected'];

/** A photo of a trade-in with a short-lived signed URL. amendment_id is null for photos sent with the item. */
export type Photo = { id: string; path: string; amendment_id: string | null; created_at: string; url: string | null };

export const IMAGE_EXTENSIONS: Record<ImageType, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif'
};
