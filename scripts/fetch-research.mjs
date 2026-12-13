#!/usr/bin/env node
/**
 * fetch-research.mjs — fetch Open Access Zingiberaceae papers from Europe PMC
 * and write them as JSON records in content/research/*.json.
 *
 * Usage:
 *   bun scripts/fetch-research.mjs --days 14 --limit 5     # daily incremental sync
 *   bun scripts/fetch-research.mjs --seed 12               # balanced initial seed
 *   bun scripts/fetch-research.mjs --dry --days 14         # preview without writing
 */

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeEpmcRecord } from '../src/lib/research.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RESEARCH_DIR = path.join(ROOT, 'content', 'research');
const EPMC_API = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';
const UA = 'gingerwiki-research-sync/1.0 (+https://zingbambu.staas.io)';

const SEED_QUERIES = [
	{ label: 'Zingiber', query: 'TITLE:"Zingiber"' },
	{ label: 'Alpinia', query: 'TITLE:"Alpinia"' },
	{ label: 'Curcuma', query: 'TITLE:"Curcuma"' },
	{ label: 'Kaempferia', query: 'TITLE:"Kaempferia"' },
	{ label: 'Etlingera', query: 'TITLE:"Etlingera"' },
	{ label: 'Hedychium', query: 'TITLE:"Hedychium"' },
	{ label: 'Zingiberaceae', query: 'TITLE:"Zingiberaceae"' },
];

const DAILY_QUERY =
	'(TITLE:"Zingiberaceae" OR TITLE:"Zingiber" OR TITLE:"Alpinia" OR TITLE:"Curcuma" OR TITLE:"Kaempferia" OR TITLE:"Etlingera" OR TITLE:"Hedychium")';

const _sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function _arg(name, fallback = null) {
	const idx = process.argv.indexOf(`--${name}`);
	return idx > -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const DRY = process.argv.includes('--dry');
const SEED = _arg('seed') ? Number(_arg('seed')) : 0;
const LIMIT = SEED > 0 ? SEED : Number(_arg('limit', '5'));
const DAYS = _arg('days') ? Number(_arg('days')) : 0;

function _todayIso() {
	return new Date().toISOString().slice(0, 10);
}

function _daysAgoIso(days) {
	const d = new Date(Date.now() - days * 86400 * 1000);
	return d.toISOString().slice(0, 10);
}

async function _fetchJson(url, tries = 3) {
	for (let attempt = 1; ; attempt++) {
		let res;
		try {
			res = await fetch(url, {
				headers: { 'User-Agent': UA, Accept: 'application/json' },
				signal: AbortSignal.timeout(30000),
			});
		} catch (err) {
			if (attempt >= tries) throw err;
			await _sleep(1500 * attempt);
			continue;
		}
		if (res.ok) return res.json();
		if ((res.status === 429 || res.status >= 500) && attempt < tries) {
			await _sleep(2000 * attempt);
			continue;
		}
		throw new Error(`Europe PMC HTTP ${res.status}: ${url}`);
	}
}

async function _loadExistingIds() {
	await mkdir(RESEARCH_DIR, { recursive: true });
	const files = (await readdir(RESEARCH_DIR)).filter((f) => f.endsWith('.json'));
	const dois = new Set();
	const pmcids = new Set();
	for (const file of files) {
		try {
			const data = JSON.parse(await readFile(path.join(RESEARCH_DIR, file), 'utf8'));
			if (data.doi) dois.add(String(data.doi).toLowerCase());
			if (data.pmcid) pmcids.add(String(data.pmcid).toUpperCase());
		} catch {
			// Skip unreadable files; tripwire tests catch invalid JSON.
		}
	}
	return { dois, pmcids, count: files.length };
}

async function _queryEpmc(baseQuery, pageSize = 25) {
	const dateFilter = DAYS > 0 ? ` AND FIRST_PDATE:[${_daysAgoIso(DAYS)} TO ${_todayIso()}]` : '';
	const fullQuery = `${baseQuery} AND OPEN_ACCESS:y AND HAS_DOI:y AND HAS_ABSTRACT:y${dateFilter}`;
	const params = new URLSearchParams({
		query: fullQuery,
		resultType: 'core',
		pageSize: String(pageSize),
		sort: 'P_PDATE_D desc',
		format: 'json',
	});
	const json = await _fetchJson(`${EPMC_API}?${params.toString()}`);
	return json?.resultList?.result || [];
}

function _isDuplicate(paper, seen) {
	if (seen.dois.has(paper.data.doi.toLowerCase())) return true;
	if (paper.data.pmcid && seen.pmcids.has(paper.data.pmcid.toUpperCase())) return true;
	return false;
}

function _markSeen(paper, seen) {
	seen.dois.add(paper.data.doi.toLowerCase());
	if (paper.data.pmcid) seen.pmcids.add(paper.data.pmcid.toUpperCase());
}

async function _collectSeed(target, seen, fetchedAt) {
	const picked = [];
	const perGenus = Math.max(2, Math.ceil(target / 6));

	for (const { label, query } of SEED_QUERIES) {
		if (picked.length >= target) break;
		const rows = await _queryEpmc(query, 20);
		let addedForGenus = 0;
		for (const row of rows) {
			if (picked.length >= target || addedForGenus >= perGenus) break;
			const paper = normalizeEpmcRecord(row, fetchedAt);
			if (!paper || _isDuplicate(paper, seen)) continue;
			_markSeen(paper, seen);
			picked.push(paper);
			addedForGenus++;
		}
		console.log(`[seed] ${label}: +${addedForGenus} (total ${picked.length}/${target})`);
		await _sleep(300);
	}

	return picked;
}

async function _collectDaily(limit, seen, fetchedAt) {
	const rows = await _queryEpmc(DAILY_QUERY, Math.max(25, limit * 5));
	const picked = [];
	for (const row of rows) {
		if (picked.length >= limit) break;
		const paper = normalizeEpmcRecord(row, fetchedAt);
		if (!paper || _isDuplicate(paper, seen)) continue;
		_markSeen(paper, seen);
		picked.push(paper);
	}
	return picked;
}

async function main() {
	const fetchedAt = _todayIso();
	const seen = await _loadExistingIds();
	console.log(`[research] Existing papers: ${seen.count} | Mode: ${SEED > 0 ? `seed(${SEED})` : `daily(limit=${LIMIT}, days=${DAYS || 'all'})`}${DRY ? ' [DRY]' : ''}`);

	const picked = SEED > 0
		? await _collectSeed(SEED, seen, fetchedAt)
		: await _collectDaily(LIMIT, seen, fetchedAt);

	if (!picked.length) {
		console.log('[research] No new Open Access papers found.');
		return;
	}

	for (const paper of picked) {
		const outPath = path.join(RESEARCH_DIR, `${paper.slug}.json`);
		if (DRY) {
			console.log(`[dry] ${paper.slug}.json — ${paper.data.title} (${paper.data.genera.join(', ')})`);
			continue;
		}
		await writeFile(outPath, `${JSON.stringify(paper.data, null, 2)}\n`, 'utf8');
		console.log(`[write] content/research/${paper.slug}.json`);
	}

	console.log(`[research] Added ${picked.length} paper(s).`);
}

main().catch((err) => {
	console.error(`[research] Fatal: ${err.message}`);
	process.exit(1);
});
