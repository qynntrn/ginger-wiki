/**
 * Tripwire: research archive data contract & Europe PMC normalizer.
 * - content/research/*.json has >= 12 valid Open Access papers
 * - every paper has valid title, abstract, authors, publishedAt, journal, doi,
 *   doiUrl (https://doi.org/...), pdfUrl (https://...), sourceUrl, topics, genera
 * - no duplicate DOIs across files
 * - unit checks for classifyPaper() and normalizeEpmcRecord()
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import {
	RESEARCH_TOPICS,
	RESEARCH_GENERA,
	classifyPaper,
	extractPdfUrl,
	normalizeEpmcRecord,
} from '../src/lib/research.mjs';

const VALID_TOPICS = new Set(RESEARCH_TOPICS.map((t) => t.key));
const VALID_GENERA = new Set(RESEARCH_GENERA);

// 1. Unit checks for helper logic
{
	const cls = classifyPaper(
		'Chloroplast genome and essential oil composition of Zingiber officinale and Alpinia galanga',
		'Phylogenetic analysis and anti-inflammatory bioactivity of gingerol compounds.',
	);
	assert.ok(cls.genera.includes('Zingiber') && cls.genera.includes('Alpinia'), 'detects genera');
	assert.ok(cls.topics.includes('dna-barcode'), 'detects dna-barcode');
	assert.ok(cls.topics.includes('phytochemistry'), 'detects phytochemistry');
	assert.ok(cls.topics.includes('pharmacology'), 'detects pharmacology');
	assert.ok(cls.topics.includes('taxonomy'), 'detects taxonomy');

	// Regression: English pronoun "its" must NOT trigger dna-barcode
	const noFalseIts = classifyPaper(
		'Essential oil of Alpinia zerumbet and its antifungal activity',
		'Its volatile composition was characterized by GC-MS.',
	);
	assert.ok(!noFalseIts.topics.includes('dna-barcode'), 'does not match English pronoun "its" as ITS barcode');

	const rejected = normalizeEpmcRecord({ title: 'No PDF or DOI', abstractText: 'Short' }, '2026-12-13');
	assert.equal(rejected, null, 'drops incomplete records without DOI/PDF/abstract');

	const sample = normalizeEpmcRecord(
		{
			title: '&lt;i&gt;Curcuma longa&lt;/i&gt; rhizome phytochemistry.',
			abstractText: 'Detailed phytochemical and antioxidant characterization of curcuminoids from Curcuma longa rhizomes collected in Vietnam.',
			authorString: 'Nguyen A, Tran B.',
			firstPublicationDate: '2026-11-20',
			journalInfo: { journal: { title: 'Phytochemistry' } },
			doi: '10.1016/j.phytochem.2026.00001',
			pmcid: 'PMC12345678',
			isOpenAccess: 'Y',
			fullTextUrlList: {
				fullTextUrl: [
					{ documentStyle: 'pdf', availabilityCode: 'OA', url: 'https://europepmc.org/articles/PMC12345678?pdf=render' },
				],
			},
		},
		'2026-12-13',
	);
	assert.ok(sample, 'normalizes valid OA Europe PMC record');
	assert.equal(sample.slug, '2026-11-20-pmc12345678');
	assert.equal(sample.data.title, 'Curcuma longa rhizome phytochemistry');
	assert.equal(sample.data.doiUrl, 'https://doi.org/10.1016/j.phytochem.2026.00001');
	assert.equal(sample.data.pdfUrl, 'https://europepmc.org/articles/PMC12345678?pdf=render');
	assert.equal(
		extractPdfUrl({ pmcid: 'PMC9999999', isOpenAccess: 'Y' }),
		'https://europepmc.org/backend/ptpmcrender.fcgi?accid=PMC9999999&blobtype=pdf',
		'falls back to Europe PMC PDF renderer when OA pmcid is present',
	);
}

// 2. Content integrity checks for content/research/*.json
const DIR = 'content/research';
assert.ok(existsSync(DIR), `${DIR} directory must exist`);
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
assert.ok(files.length >= 12, `expected at least 12 seeded research papers, found ${files.length}`);

const seenDois = new Set();
for (const file of files) {
	const full = `${DIR}/${file}`;
	const data = JSON.parse(readFileSync(full, 'utf8'));

	assert.ok(data.title && data.title.length >= 10, `${full}: missing/short title`);
	assert.ok(data.abstract && data.abstract.length >= 80, `${full}: missing/short abstract`);
	assert.ok(data.authors && data.authors.length >= 2, `${full}: missing authors`);
	assert.match(String(data.publishedAt || ''), /^\d{4}-\d{2}-\d{2}$/, `${full}: invalid publishedAt`);
	assert.ok(data.journal && data.journal.length >= 2, `${full}: missing journal`);
	assert.ok(data.doi && data.doi.includes('/'), `${full}: invalid doi`);
	assert.equal(data.doiUrl, `https://doi.org/${data.doi}`, `${full}: doiUrl must match doi`);
	assert.match(String(data.pdfUrl || ''), /^https:\/\//, `${full}: pdfUrl must be https`);
	assert.match(String(data.sourceUrl || ''), /^https:\/\//, `${full}: sourceUrl must be https`);

	const normDoi = data.doi.toLowerCase();
	assert.ok(!seenDois.has(normDoi), `${full}: duplicate DOI ${data.doi}`);
	seenDois.add(normDoi);

	assert.ok(Array.isArray(data.topics) && data.topics.length >= 1, `${full}: must have >= 1 topic`);
	for (const t of data.topics) {
		assert.ok(VALID_TOPICS.has(t), `${full}: unknown topic "${t}"`);
	}

	assert.ok(Array.isArray(data.genera) && data.genera.length >= 1, `${full}: must have >= 1 genus`);
	for (const g of data.genera) {
		assert.ok(VALID_GENERA.has(g), `${full}: unknown genus "${g}"`);
	}
}

console.log(`tests/research.test.mjs — ${files.length} valid OA papers, unique DOIs, helper checks passed`);
