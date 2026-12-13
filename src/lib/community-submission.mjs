/**
 * Shared validation, slugification, and MDX/PR generators for /community species submissions.
 * Zero dependencies — imported by Astro frontend, unit tests, and Cloudflare Worker.
 */

export const VALID_GENERA = Object.freeze([
	'Alpinia',
	'Curcuma',
	'Etlingera',
	'Hedychium',
	'Kaempferia',
	'Zingiber',
]);

export const VALID_SIZES = Object.freeze(['Nhỏ', 'Vừa', 'Lớn', 'Khổng lồ']);
export const VALID_HABITS = Object.freeze(['Bụi', 'Tản']);
export const VALID_CLIMATES = Object.freeze(['Nhiệt đới', 'Cận nhiệt', 'Ôn đới']);

export const APPLICATION_OPTIONS = Object.freeze([
	{ key: 'medicine', label: 'Dược liệu', icon: '🌿', subtitle: 'Ứng dụng y học cổ truyền & dược học' },
	{ key: 'food', label: 'Ẩm thực & Gia vị', icon: '🍲', subtitle: 'Gia vị, thực phẩm và đồ uống' },
	{ key: 'essential-oil', label: 'Tinh dầu', icon: '💧', subtitle: 'Chiết xuất tinh dầu và hương liệu' },
	{ key: 'ornamental', label: 'Cảnh quan', icon: '🌺', subtitle: 'Cây cảnh sân vườn và hoa cắt cành' },
]);

export const VALID_APPLICATION_TAGS = Object.freeze(APPLICATION_OPTIONS.map((o) => o.key));

export const ALLOWED_IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const _cleanStr = (value, maxLen = 200) => {
	if (typeof value !== 'string') return '';
	return value.replace(/\r\n?/g, '\n').trim().slice(0, maxLen);
};

const _cleanOneLine = (value, maxLen = 200) => _cleanStr(value, maxLen).replace(/\s+/g, ' ');

const _cleanList = (value, allowedSet = null) => {
	const raw = Array.isArray(value)
		? value
		: typeof value === 'string'
			? value.split(',')
			: [];
	const out = [];
	const seen = new Set();
	for (const item of raw) {
		const cleaned = _cleanOneLine(String(item ?? ''), 80);
		if (!cleaned || seen.has(cleaned)) continue;
		if (allowedSet && !allowedSet.has(cleaned)) continue;
		seen.add(cleaned);
		out.push(cleaned);
	}
	return out;
};

const _cleanMonths = (value) => {
	const raw = Array.isArray(value)
		? value
		: typeof value === 'string'
			? value.split(',')
			: [];
	const nums = new Set();
	for (const item of raw) {
		const n = Number(String(item ?? '').trim());
		if (Number.isInteger(n) && n >= 1 && n <= 12) nums.add(n);
	}
	return [...nums].sort((a, b) => a - b);
};

/**
 * Convert a scientific or Vietnamese species name into a safe ASCII kebab-case slug.
 * @param {string} raw
 * @returns {string}
 */
export function slugifySpeciesName(raw) {
	return String(raw || '')
		.replace(/[đĐ]/g, 'd')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 80);
}

/**
 * Escape raw characters that break MDX compilation (`<`, `{`, `}`).
 * @param {string} text
 * @returns {string}
 */
export function escapeMdxText(text) {
	return String(text || '')
		.replace(/</g, '&lt;')
		.replace(/\{/g, '\\{')
		.replace(/\}/g, '\\}');
}

/**
 * Extract species epithet from a binomial scientific name, e.g. "Curcuma rubescens" → "rubescens".
 * @param {string} scientificName
 * @returns {string}
 */
export function extractEpithet(scientificName) {
	const parts = _cleanOneLine(scientificName, 160).split(' ').filter(Boolean);
	if (parts.length < 2) return '';
	const candidate = parts[1].replace(/[^a-zA-Z-]/g, '').toLowerCase();
	return candidate || '';
}

/**
 * Validate and normalize a community species submission payload.
 * @param {Record<string, any>} input
 * @returns {{ ok: boolean, errors: Record<string, string>, data: Record<string, any> }}
 */
export function validateSubmission(input = {}) {
	const errors = {};

	const commonNameVi = _cleanOneLine(input.commonNameVi, 120);
	const name = _cleanOneLine(input.name, 140);
	const commonNameEn = _cleanOneLine(input.commonNameEn, 120);
	const genus = _cleanOneLine(input.genus, 60);
	const imageCredit = _cleanOneLine(input.imageCredit, 160);
	const height = _cleanOneLine(input.height, 60);
	const diameter = _cleanOneLine(input.diameter, 60);
	const seoDescription = _cleanOneLine(input.seoDescription, 320);
	const descriptionBody = _cleanStr(input.descriptionBody, 4000);
	const contributorName = _cleanOneLine(input.contributorName, 100);

	const size = _cleanList(input.size, new Set(VALID_SIZES));
	const growthHabit = _cleanList(input.growthHabit, new Set(VALID_HABITS));
	const climate = _cleanList(input.climate, new Set(VALID_CLIMATES));
	const regions = _cleanList(input.regions).slice(0, 12);
	const applicationTags = _cleanList(input.applicationTags, new Set(VALID_APPLICATION_TAGS));
	const floweringMonths = _cleanMonths(input.floweringMonths);

	if (!commonNameVi || commonNameVi.length < 2) {
		errors.commonNameVi = 'Vui lòng nhập tên tiếng Việt (tối thiểu 2 ký tự).';
	}
	if (!name || name.length < 3) {
		errors.name = 'Vui lòng nhập tên khoa học (ví dụ: Curcuma rubescens).';
	}
	if (!VALID_GENERA.includes(genus)) {
		errors.genus = `Vui lòng chọn chi hợp lệ (${VALID_GENERA.join(', ')}).`;
	}
	if (!seoDescription || seoDescription.length < 15) {
		errors.seoDescription = 'Vui lòng nhập mô tả ngắn tối thiểu 15 ký tự để hiển thị trên thẻ loài.';
	}

	const slug = slugifySpeciesName(name || commonNameVi);
	if (!slug || slug.length < 2) {
		errors.name = errors.name || 'Không thể tạo mã định danh hợp lệ từ tên loài.';
	}

	const data = {
		slug,
		name,
		latin: name,
		commonNameVi,
		commonNameEn,
		genus,
		speciesEpithet: extractEpithet(name),
		imageCredit,
		height,
		diameter,
		size,
		growthHabit,
		climate,
		regions,
		applicationTags,
		floweringMonths,
		seoDescription,
		descriptionBody,
		contributorName,
	};

	return { ok: Object.keys(errors).length === 0, errors, data };
}

const _yamlString = (value) => JSON.stringify(String(value));

const _yamlList = (key, items, quote = true) => {
	if (!items || !items.length) return [];
	return [
		`${key}:`,
		...items.map((item) => `  - ${quote ? _yamlString(item) : item}`),
	];
};

/**
 * Build a strict-YAML + safe-MDX species file matching public/admin/config.yml.
 * @param {Record<string, any>} data - Normalized data from validateSubmission().data
 * @param {string} imageUrl - Public R2 CDN URL
 * @param {string} [submittedDate] - YYYY-MM-DD
 * @returns {string}
 */
export function buildSpeciesMdx(data, imageUrl, submittedDate = new Date().toISOString().slice(0, 10)) {
	const lines = [
		'---',
		`name: ${_yamlString(data.name)}`,
		`latin: ${_yamlString(data.latin || data.name)}`,
		`commonNameVi: ${_yamlString(data.commonNameVi)}`,
	];

	if (data.commonNameEn) lines.push(`commonNameEn: ${_yamlString(data.commonNameEn)}`);
	lines.push('verified: false');
	lines.push('photoTone: green');

	if (data.height) lines.push(`height: ${_yamlString(data.height)}`);
	if (data.diameter) lines.push(`diameter: ${_yamlString(data.diameter)}`);
	lines.push(..._yamlList('size', data.size, true));
	lines.push(..._yamlList('growthHabit', data.growthHabit, true));
	lines.push(..._yamlList('climate', data.climate, true));
	lines.push(..._yamlList('regions', data.regions, true));

	if (imageUrl) lines.push(`imageUrl: ${_yamlString(imageUrl)}`);
	if (data.imageCredit) lines.push(`imageCredit: ${_yamlString(data.imageCredit)}`);

	lines.push('family: Zingiberaceae');
	lines.push(`genus: ${_yamlString(data.genus)}`);
	if (data.speciesEpithet) lines.push(`speciesEpithet: ${_yamlString(data.speciesEpithet)}`);
	lines.push(`seoDescription: ${_yamlString(data.seoDescription)}`);

	if (data.applicationTags?.length) {
		lines.push(..._yamlList('applicationTags', data.applicationTags, false));
		lines.push('useCards:');
		for (const tag of data.applicationTags) {
			const opt = APPLICATION_OPTIONS.find((o) => o.key === tag);
			if (!opt) continue;
			lines.push(`  - icon: ${_yamlString(opt.icon)}`);
			lines.push(`    title: ${_yamlString(opt.label)}`);
			lines.push(`    subtitle: ${_yamlString(opt.subtitle)}`);
		}
	}

	if (data.floweringMonths?.length) {
		lines.push(..._yamlList('floweringMonths', data.floweringMonths, false));
	}

	lines.push('---', '');

	const bodyParts = [];
	if (data.descriptionBody) {
		bodyParts.push('## Mô tả & Hình thái', '', escapeMdxText(data.descriptionBody));
	} else {
		bodyParts.push('## Mô tả chung', '', escapeMdxText(data.seoDescription));
	}

	const creditLine = data.contributorName
		? `Đóng góp cộng đồng bởi ${escapeMdxText(data.contributorName)} ngày ${submittedDate}.`
		: `Đóng góp từ cộng đồng GingerWiki ngày ${submittedDate}.`;
	bodyParts.push('', `_${creditLine}_`, '');

	return `${lines.join('\n')}\n${bodyParts.join('\n')}`;
}

/**
 * Build a readable Markdown Pull Request body with R2 image preview for admin review.
 * @param {Record<string, any>} data
 * @param {string} imageUrl
 * @param {string} slug
 * @returns {string}
 */
export function buildPrBody(data, imageUrl, slug) {
	const uses = (data.applicationTags || [])
		.map((tag) => APPLICATION_OPTIONS.find((o) => o.key === tag)?.label || tag)
		.join(', ');

	const rows = [
		['Tên tiếng Việt', data.commonNameVi],
		['Tên khoa học', `*${data.name}*`],
		['Tên tiếng Anh', data.commonNameEn || '—'],
		['Chi (Genus)', `*${data.genus}*`],
		['Chiều cao / Đường kính', [data.height, data.diameter].filter(Boolean).join(' · ') || '—'],
		['Kích thước / Dạng mọc', [...(data.size || []), ...(data.growthHabit || [])].join(', ') || '—'],
		['Khí hậu / Khu vực', [...(data.climate || []), ...(data.regions || [])].join(', ') || '—'],
		['Công dụng', uses || '—'],
		['Mùa hoa', data.floweringMonths?.length ? `Tháng ${data.floweringMonths.join(', ')}` : '—'],
		['Người đóng góp', data.contributorName || 'Ẩn danh'],
		['File dữ liệu', `\`content/species/${slug}.mdx\``],
	];

	const table = [
		'| Trường | Giá trị |',
		'| --- | --- |',
		...rows.map(([k, v]) => `| ${k} | ${String(v).replace(/\|/g, '\\|')} |`),
	].join('\n');

	const previewBlock = imageUrl
		? `### Ảnh xem trước (Cloudflare R2)\n\n![${data.commonNameVi}](${imageUrl})\n\nURL: ${imageUrl}\n`
		: '';

	return [
		`## Đề xuất bổ sung loài mới: ${data.commonNameVi} (*${data.name}*)`,
		'',
		previewBlock,
		'### Thông tin loài',
		'',
		table,
		'',
		'### Mô tả ngắn',
		'',
		`> ${data.seoDescription}`,
		'',
		'---',
		'Admin kiểm tra ảnh, tên khoa học và kết quả CI rồi bấm **Merge pull request** để xuất bản tự động lên GingerWiki.',
	].join('\n');
}
