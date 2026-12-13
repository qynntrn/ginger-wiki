#!/usr/bin/env node
/**
 * Tripwire for /explorer ginger-specific filters and sorting:
 *   - every species in content/species/*.mdx resolves to a subfamily
 *   - height parsing + herbaceous buckets handle m, cm, ranges, and empty values
 *   - profileFlags and sortSpecies behave deterministically
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
	subfamilyOf,
	parseMaxHeightMeters,
	heightBucket,
	profileFlags,
	sortSpecies,
} from '../src/lib/explorer-ginger.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SPECIES_DIR = join(ROOT, 'content/species');

// 1. Subfamily resolution on all real species
const species = readdirSync(SPECIES_DIR)
	.filter((f) => f.endsWith('.mdx'))
	.map((f) => {
		const raw = readFileSync(join(SPECIES_DIR, f), 'utf8');
		const fm = parse(raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '') ?? {};
		return { ...fm, _file: f };
	});

const unmapped = species.filter((s) => !subfamilyOf(s)).map((s) => `${s._file} (${s.genus})`);
assert.deepEqual(unmapped, [], `species without subfamily: ${unmapped.join(', ')}`);
assert.equal(subfamilyOf({ genus: 'Alpinia' }), 'Alpinioideae');
assert.equal(subfamilyOf({ genus: 'Etlingera' }), 'Alpinioideae');
assert.equal(subfamilyOf({ genus: 'Zingiber' }), 'Zingiberoideae');
assert.equal(subfamilyOf({ genus: 'Curcuma' }), 'Zingiberoideae');

// 2. Height parsing & buckets
assert.equal(parseMaxHeightMeters('~1 m'), 1);
assert.equal(parseMaxHeightMeters('1.5–2 m'), 2);
assert.equal(parseMaxHeightMeters('40–80 cm'), 0.8);
assert.equal(parseMaxHeightMeters('3–6 m'), 6);
assert.equal(parseMaxHeightMeters(''), null);

assert.equal(heightBucket('~1 m'), 'low');
assert.equal(heightBucket('1–1.5 m'), 'low');
assert.equal(heightBucket('1.5–2 m'), 'mid');
assert.equal(heightBucket('2.5 m'), 'mid');
assert.equal(heightBucket('2.5–3 m'), 'tall');
assert.equal(heightBucket(null), null);

// 3. Profile flags
assert.deepEqual(profileFlags({ imageUrl: 'https://x.jpg', commonNameVi: 'Gừng' }), ['has-image', 'has-vi-name']);
assert.deepEqual(profileFlags({ imageUrl: '', commonNameVi: '' }), []);

// 4. Sorting
const sample = [
	{ name: 'Zingiber b', commonNameVi: null, imageUrl: null },
	{ name: 'Alpinia a', commonNameVi: 'Riềng', imageUrl: 'https://x.jpg' },
	{ name: 'Curcuma c', commonNameVi: null, imageUrl: 'https://y.jpg' },
];
assert.deepEqual(sortSpecies(sample, 'featured').map((s) => s.name), ['Alpinia a', 'Curcuma c', 'Zingiber b']);
assert.deepEqual(sortSpecies(sample, 'name-asc').map((s) => s.name), ['Curcuma c', 'Alpinia a', 'Zingiber b']);
assert.deepEqual(sortSpecies(sample, 'name-desc').map((s) => s.name), ['Zingiber b', 'Alpinia a', 'Curcuma c']);

console.log(`explorer-ginger.test.mjs: ${species.length} species mapped, all assertions passed`);
