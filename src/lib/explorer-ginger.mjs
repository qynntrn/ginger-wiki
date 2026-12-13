/**
 * Pure ginger-specific helpers for /explorer (shared by Explorer.astro,
 * explorer-client.ts, and tests/explorer-ginger.test.mjs).
 */

export const SUBFAMILY_BY_GENUS = Object.freeze({
	Alpinia: 'Alpinioideae',
	Etlingera: 'Alpinioideae',
	Amomum: 'Alpinioideae',
	Wurfbainia: 'Alpinioideae',
	Elettaria: 'Alpinioideae',
	Renealmia: 'Alpinioideae',
	Zingiber: 'Zingiberoideae',
	Curcuma: 'Zingiberoideae',
	Kaempferia: 'Zingiberoideae',
	Hedychium: 'Zingiberoideae',
	Boesenbergia: 'Zingiberoideae',
	Globba: 'Zingiberoideae',
	Roscoea: 'Zingiberoideae',
});

export const SUBFAMILY_META = Object.freeze([
	{
		value: 'Zingiberoideae',
		label: 'Zingiberoideae',
		viLabel: 'Phân họ Gừng',
		hint: 'Lá xếp song song thân rễ, thường có mùa nghỉ (Zingiber, Curcuma, Kaempferia, Hedychium)',
	},
	{
		value: 'Alpinioideae',
		label: 'Alpinioideae',
		viLabel: 'Phân họ Riềng',
		hint: 'Lá xếp vuông góc thân rễ, thường xanh quanh năm (Alpinia, Etlingera)',
	},
]);

export const HEIGHT_TIERS = Object.freeze([
	{ value: 'low', label: 'Thấp (≤ 1,5 m)' },
	{ value: 'mid', label: 'Trung bình (1,5–2,5 m)' },
	{ value: 'tall', label: 'Cao (> 2,5 m)' },
]);

export const PROFILE_OPTIONS = Object.freeze([
	{ value: 'has-image', label: 'Có ảnh' },
	{ value: 'has-vi-name', label: 'Có tên tiếng Việt' },
]);

/** @param {{ genus?: string | null, subfamily?: string | null }} species */
export function subfamilyOf(species) {
	const direct = String(species?.subfamily || '').trim();
	if (direct === 'Zingiberoideae' || direct === 'Alpinioideae') return direct;
	const genus = String(species?.genus || '').trim();
	return SUBFAMILY_BY_GENUS[genus] ?? null;
}

/**
 * Parse the maximum height in meters from free-text height strings like
 * "~1 m", "1.5–2 m", "3–6 m", "40–80 cm".
 * @param {string | null | undefined} heightStr
 * @returns {number | null}
 */
export function parseMaxHeightMeters(heightStr) {
	if (!heightStr) return null;
	const str = String(heightStr).toLowerCase();
	const nums = [...str.matchAll(/(\d+(?:[.,]\d+)?)/g)]
		.map((m) => parseFloat(m[1].replace(',', '.')))
		.filter((n) => Number.isFinite(n));
	if (!nums.length) return null;
	let maxH = Math.max(...nums);
	if (str.includes('cm') && !/\bm\b/.test(str)) maxH /= 100;
	return maxH;
}

/**
 * Bucket herbaceous ginger pseudostem height into 3 practical tiers.
 * @param {string | null | undefined} heightStr
 * @returns {'low' | 'mid' | 'tall' | null}
 */
export function heightBucket(heightStr) {
	const m = parseMaxHeightMeters(heightStr);
	if (m === null) return null;
	if (m <= 1.5) return 'low';
	if (m <= 2.5) return 'mid';
	return 'tall';
}

/** @param {{ imageUrl?: string | null, commonNameVi?: string | null }} species */
export function profileFlags(species) {
	const flags = [];
	if (String(species?.imageUrl || '').trim()) flags.push('has-image');
	if (String(species?.commonNameVi || '').trim()) flags.push('has-vi-name');
	return flags;
}

/**
 * Sort species list without mutating the input array.
 * @param {Array<any>} list
 * @param {'featured' | 'name-asc' | 'name-desc'} [mode]
 */
export function sortSpecies(list, mode = 'featured') {
	const copy = [...(list || [])];
	const labelOf = (s) => String(s?.commonNameVi || s?.name || s?.latin || '');
	if (mode === 'name-asc') {
		return copy.sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'vi'));
	}
	if (mode === 'name-desc') {
		return copy.sort((a, b) => labelOf(b).localeCompare(labelOf(a), 'vi'));
	}
	const score = (s) => (s?.commonNameVi ? 2 : 0) + (s?.imageUrl ? 1 : 0);
	return copy.sort((a, b) => score(b) - score(a) || labelOf(a).localeCompare(labelOf(b), 'vi'));
}
