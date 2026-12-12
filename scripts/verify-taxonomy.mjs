#!/usr/bin/env node
/**
 * Ginger taxonomy verification gate — exits non-zero on any drift:
 *   - every taxa node has a valid lowercase rank and resolvable parent
 *   - Zingiberaceae root exists
 *   - every species in content/species/*.mdx belongs to Zingiberaceae
 *   - every species' genus has a taxa node reachable from Zingiberaceae
 *   - buildGingerTaxonomy counts sum to the exact species total
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { buildGingerTaxonomy, normalizeRank, parentName, isGingerSpecies } from '../src/lib/taxonomy-map.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TAXA_DIR = join(ROOT, 'content/taxa');
const SPECIES_DIR = join(ROOT, 'content/species');

const errors = [];
const fail = (msg) => errors.push(msg);

const taxa = readdirSync(TAXA_DIR)
	.filter((f) => f.endsWith('.json'))
	.map((f) => ({
		...JSON.parse(readFileSync(join(TAXA_DIR, f), 'utf8')),
		_file: f,
	}));

const byKey = new Map();
for (const t of taxa) {
	const name = (t.name || '').trim();
	const rank = normalizeRank(t.rank);
	if (!name) fail(`taxa/${t._file}: thiếu name`);
	if (!rank) fail(`taxa/${t._file}: rank không hợp lệ "${t.rank}"`);
	if (t.rank && t.rank !== rank) fail(`taxa/${t._file}: rank phải viết thường ("${t.rank}" → "${rank}")`);
	const key = name.toLowerCase();
	if (byKey.has(key)) fail(`taxa/${t._file}: trùng tên "${name}"`);
	byKey.set(key, t);
}

for (const t of taxa) {
	const p = parentName(t.parent);
	if (p && !byKey.has(p.toLowerCase())) {
		fail(`taxa/${t._file}: parent "${p}" không tồn tại`);
	}
}

const species = readdirSync(SPECIES_DIR)
	.filter((f) => f.endsWith('.mdx'))
	.map((f) => {
		const raw = readFileSync(join(SPECIES_DIR, f), 'utf8');
		const fm = parse(raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '') ?? {};
		return { ...fm, _sys: { filename: f.replace(/\.mdx$/, '') } };
	});

for (const s of species) {
	if (!isGingerSpecies(s)) {
		fail(`species/${s._sys.filename}: family="${s.family}" không thuộc Zingiberaceae`);
	}
}

const tree = buildGingerTaxonomy(taxa, species);
if (tree.unplaced.length > 0) {
	fail(`unplaced genera: ${[...new Set(tree.unplaced)].join(', ')}`);
}
if (tree.stats.placed !== species.length) {
	fail(`placed (${tree.stats.placed}) !== total species (${species.length})`);
}

if (errors.length) {
	console.error(`verify-taxonomy: ${errors.length} error(s):`);
	for (const e of errors) console.error('  -', e);
	process.exit(1);
}

console.log(`verify-taxonomy: OK — ${tree.stats.species} Zingiberaceae species across ${tree.stats.genera} genera`);
