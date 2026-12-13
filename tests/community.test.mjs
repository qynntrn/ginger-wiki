/**
 * Tripwire: community species submission module matches CMS schema + taxonomy rules.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import {
	slugifySpeciesName,
	validateSubmission,
	buildSpeciesMdx,
	buildPrBody,
} from '../src/lib/community-submission.mjs';
import { isGingerSpecies } from '../src/lib/taxonomy-map.mjs';
import { signR2Put } from '../src/lib/community-api.mjs';

const config = parse(readFileSync('public/admin/config.yml', 'utf8'));
const speciesSchema = config.collections.find((c) => c.name === 'species');
const schemaFields = new Map(speciesSchema.fields.map((f) => [f.name, f]));

// 1. Slugification
assert.equal(slugifySpeciesName('Curcuma rubescens'), 'curcuma-rubescens');
assert.equal(slugifySpeciesName('Nghệ Đỏ Tây Nguyên!'), 'nghe-do-tay-nguyen');

// 2. Validation rejects invalid genus & missing fields
const invalid = validateSubmission({
	commonNameVi: 'A',
	name: '',
	genus: 'Bambusa',
	seoDescription: 'Quá ngắn',
});
assert.equal(invalid.ok, false);
assert.ok(invalid.errors.commonNameVi);
assert.ok(invalid.errors.name);
assert.ok(invalid.errors.genus);
assert.ok(invalid.errors.seoDescription);

// 3. Valid submission produces strict YAML matching config.yml & safe MDX
const valid = validateSubmission({
	commonNameVi: 'Nghệ đỏ: giống địa phương',
	name: 'Curcuma rubescens',
	commonNameEn: 'Red turmeric',
	genus: 'Curcuma',
	imageCredit: 'Nguyễn Văn A (CC BY)',
	height: '1–1.5 m',
	diameter: '2–3 cm',
	size: ['Vừa', 'Không hợp lệ'],
	growthHabit: ['Bụi'],
	climate: ['Nhiệt đới'],
	regions: 'Việt Nam, Lào',
	applicationTags: ['medicine', 'food', 'invalid-tag'],
	floweringMonths: ['5', '6', '13', '0'],
	seoDescription: 'Giống nghệ thân rễ đỏ đậm bản địa vùng núi phía Bắc, giàu tinh dầu.',
	descriptionBody: 'Thân rễ <3 cm, chứa {hoạt chất} đặc trưng.',
	contributorName: 'Nguyễn Văn A',
});

assert.equal(valid.ok, true, JSON.stringify(valid.errors));
assert.deepEqual(valid.data.size, ['Vừa']);
assert.deepEqual(valid.data.applicationTags, ['medicine', 'food']);
assert.deepEqual(valid.data.floweringMonths, [5, 6]);
assert.equal(valid.data.speciesEpithet, 'rubescens');

const mdx = buildSpeciesMdx(valid.data, 'https://cdn.example.com/community/curcuma-rubescens.jpg', '2026-12-13');
const fmMatch = mdx.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
assert.ok(fmMatch, 'MDX must contain valid frontmatter delimiters');

const fm = parse(fmMatch[1]);
assert.equal(isGingerSpecies(fm), true, 'Generated species must belong to Zingiberaceae');
assert.equal(fm.verified, false);
assert.equal(fm.imageUrl, 'https://cdn.example.com/community/curcuma-rubescens.jpg');

// Every frontmatter key & select option must exist in public/admin/config.yml
for (const [key, value] of Object.entries(fm)) {
	const field = schemaFields.get(key);
	assert.ok(field, `Undeclared frontmatter field "${key}"`);
	if (field.widget === 'select' && value != null) {
		for (const v of [value].flat()) {
			assert.ok(field.options.includes(v), `Invalid select value ${key}="${v}"`);
		}
	}
}

// Body must escape raw < and { so MDX never breaks
const body = fmMatch[2];
assert.ok(!body.includes('<3'), 'Raw < must be escaped in MDX body');
assert.ok(!body.includes('{hoạt chất}'), 'Raw { must be escaped in MDX body');

// 4. PR body contains R2 image preview
const prBody = buildPrBody(valid.data, 'https://cdn.example.com/community/curcuma-rubescens.jpg', valid.data.slug);
assert.ok(prBody.includes('https://cdn.example.com/community/curcuma-rubescens.jpg'));
assert.ok(prBody.includes('content/species/curcuma-rubescens.mdx'));

// 5. R2 SigV4 signing
const signed = signR2Put(
	{
		endpoint: 'https://79adde9eeb57d3188d2f2dfc8177e6bf.r2.cloudflarestorage.com',
		region: 'auto',
		bucket: 'ginger-images',
		accessKeyId: 'test-access',
		secretAccessKey: 'test-secret',
	},
	'community/curcuma-rubescens-1.jpg',
	Buffer.from('fake-jpeg'),
);
assert.equal(signed.url, 'https://79adde9eeb57d3188d2f2dfc8177e6bf.r2.cloudflarestorage.com/ginger-images/community/curcuma-rubescens-1.jpg');
assert.ok(signed.headers.Authorization.startsWith('AWS4-HMAC-SHA256 Credential=test-access/'));
assert.ok(signed.headers['x-amz-content-sha256'].length === 64);

console.log('tests/community.test.mjs — validation, strict YAML, CMS schema, MDX escaping & R2 SigV4 OK');
