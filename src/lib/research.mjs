/**
 * Shared research archive helpers (used by scripts/fetch-research.mjs,
 * src/pages/research.astro, and tests/research.test.mjs).
 */

export const RESEARCH_TOPICS = [
	{ key: 'taxonomy', label: 'Phân loại học' },
	{ key: 'dna-barcode', label: 'DNA Barcode' },
	{ key: 'phytochemistry', label: 'Hóa thực vật' },
	{ key: 'pharmacology', label: 'Dược lý' },
	{ key: 'ecology', label: 'Sinh thái' },
];

export const RESEARCH_GENERA = [
	'Zingiber',
	'Alpinia',
	'Curcuma',
	'Kaempferia',
	'Etlingera',
	'Hedychium',
	'Zingiberaceae',
];

export const TOPIC_LABELS = Object.fromEntries(RESEARCH_TOPICS.map((t) => [t.key, t.label]));

const CORE_GENERA = RESEARCH_GENERA.filter((g) => g !== 'Zingiberaceae');

const TOPIC_RULES = [
	{
		key: 'taxonomy',
		pattern: /\b(taxonom\w*|phylogen\w*|morpholog\w*|new species|nomenclature|systematics|anatom\w*|floristic|revision|checklist|diagnostic character)\b/i,
	},
	{
		key: 'dna-barcode',
		pattern: /\b(dna barcod\w*|chloroplast genome|plastome|internal transcribed spacer|matk|rbcl|transcriptom\w*|genomic\w*|phylogenomic\w*|ssr marker|microsatellite|molecular marker|sequencing)\b/i,
		exactPattern: /\bITS[12]?\b/,
	},
	{
		key: 'phytochemistry',
		pattern: /\b(essential oil\w*|phytochem\w*|curcuminoid\w*|gingerol\w*|shogaol\w*|zerumbone|flavonoid\w*|terpenoid\w*|sesquiterpene\w*|gc-ms|lc-ms|hplc|metabolit\w*|volatile\w*|chemical composition|phenolic\w*|diarylheptanoid\w*|polymethoxyflavone\w*)\b/i,
	},
	{
		key: 'pharmacology',
		pattern: /\b(anti-?inflam\w*|antioxidant\w*|anticancer|antimicrobial|antibacterial|antifungal|cytotoxic\w*|pharmacolog\w*|bioactiv\w*|neuroprotect\w*|hepatoprotect\w*|antidiabet\w*|analgesic|in vitro|in vivo|therapeutic|inhibitory)\b/i,
	},
	{
		key: 'ecology',
		pattern: /\b(ecolog\w*|distribut\w*|habitat\w*|cultivat\w*|agronom\w*|rhizome yield|drought|salinity|climate|endemic|conservation|pollinat\w*|biodivers\w*|germinat\w*|micropropagat\w*)\b/i,
	},
];

export function stripHtml(text) {
	if (!text) return '';
	return String(text)
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/<\/?(?:i|em|b|strong|sub|sup|span|u)\b[^>]*>/gi, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export function classifyPaper(title, abstract) {
	const text = `${title || ''} ${abstract || ''}`;
	const genera = CORE_GENERA.filter((g) => new RegExp(`\\b${g}\\b`, 'i').test(text));
	if (!genera.length) genera.push('Zingiberaceae');

	const topics = TOPIC_RULES.filter(
		(rule) => rule.pattern.test(text) || (rule.exactPattern && rule.exactPattern.test(text)),
	).map((rule) => rule.key);
	if (!topics.length) {
		topics.push(/\b(species|genus|genera|zingiberaceae)\b/i.test(title || '') ? 'taxonomy' : 'phytochemistry');
	}

	return { topics, genera };
}

export function extractPdfUrl(record) {
	const urls = record?.fullTextUrlList?.fullTextUrl;
	if (Array.isArray(urls)) {
		const oaPdf = urls.find(
			(u) => u?.documentStyle === 'pdf' && u?.availabilityCode === 'OA' && /^https?:\/\//i.test(u?.url || ''),
		);
		if (oaPdf) return oaPdf.url.replace(/^http:\/\//i, 'https://');

		const anyPdf = urls.find(
			(u) => u?.documentStyle === 'pdf' && /^https?:\/\//i.test(u?.url || ''),
		);
		if (anyPdf) return anyPdf.url.replace(/^http:\/\//i, 'https://');
	}

	if (record?.pmcid && record?.isOpenAccess === 'Y') {
		return `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${encodeURIComponent(record.pmcid)}&blobtype=pdf`;
	}

	return null;
}

function _shortHash(input) {
	let hash = 2166136261;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(36);
}

export function normalizeEpmcRecord(record, fetchedAt) {
	if (!record) return null;

	const title = stripHtml(record.title).replace(/\.$/, '').trim();
	const abstract = stripHtml(record.abstractText);
	const authors = stripHtml(record.authorString).replace(/\.$/, '').trim();
	const publishedAt = String(record.firstPublicationDate || '').trim();
	const journal = stripHtml(record.journalInfo?.journal?.title || record.bookOrReportDetails?.publisher || '');
	const doi = String(record.doi || '').trim();
	const pdfUrl = extractPdfUrl(record);

	if (!title || abstract.length < 80 || !authors || !journal || !doi || !pdfUrl) return null;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) return null;

	const doiUrl = `https://doi.org/${doi}`;
	const pmcid = record.pmcid ? String(record.pmcid).trim() : null;
	const pmid = record.pmid ? String(record.pmid).trim() : null;
	const { topics, genera } = classifyPaper(title, abstract);
	const idPart = (pmcid || `doi-${_shortHash(doi.toLowerCase())}`).toLowerCase().replace(/[^a-z0-9-]/g, '');
	const slug = `${publishedAt}-${idPart}`;

	const data = {
		title,
		abstract,
		authors,
		publishedAt,
		journal,
		doi,
		doiUrl,
		pdfUrl,
		sourceUrl: doiUrl,
		...(pmcid ? { pmcid } : {}),
		...(pmid ? { pmid } : {}),
		topics,
		genera,
		source: 'Europe PMC',
		fetchedAt,
	};

	return { slug, data };
}
