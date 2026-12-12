/**
 * Pure ginger-taxonomy core (Zingiberaceae): tree builder shared by
 * `src/lib/taxonomy.ts` and `scripts/verify-taxonomy.mjs`.
 */

/** Allowed ranks, lowercase — matches public/admin/config.yml options. */
export const RANKS = Object.freeze(['family', 'subfamily', 'tribe', 'subtribe', 'genus']);

/** @param {string | null | undefined} rank @returns {string | null} */
export function normalizeRank(rank) {
	const r = (rank || '').trim().toLowerCase();
	return RANKS.includes(r) ? r : null;
}

/**
 * Parent name from either shape: raw JSON stores the file path or slug,
 * CMS reference resolves to { name }.
 * @param {{ name?: string|null } | string | null | undefined} parent
 * @returns {string | null}
 */
export function parentName(parent) {
	if (!parent) return null;
	if (typeof parent === 'string') return parent.replace(/^.*\//, '').replace(/\.json$/, '').trim() || null;
	return (parent.name || '').trim() || null;
}

/** A species belongs to the ginger scope when its family is Zingiberaceae. */
export function isGingerSpecies(species) {
	return species.family === 'Zingiberaceae';
}

/**
 * Build the Zingiberaceae taxonomy tree with per-node species/genus counts.
 * @param {Array<{ name?: string|null, rank?: string|null, order?: number|null,
 *   descriptionVi?: string|null, parent?: { name?: string|null } | string | null }>} taxa
 * @param {Array<{ name?: string|null, latin?: string|null, commonNameVi?: string|null,
 *   verified?: boolean|null, family?: string|null, subfamily?: string|null,
 *   genus?: string|null, _sys?: { filename?: string|null }|null }>} species
 */
export function buildGingerTaxonomy(taxa, species) {
	/** @type {Map<string, any>} */
	const nodes = new Map();
	for (const t of taxa) {
		const name = (t.name || '').trim();
		const rank = normalizeRank(t.rank);
		if (!name || !rank) continue;
		const key = name.toLowerCase();
		if (nodes.has(key)) continue;
		nodes.set(key, {
			name,
			rank,
			descriptionVi: t.descriptionVi || null,
			order: typeof t.order === 'number' ? t.order : null,
			children: [],
			species: [],
			speciesCount: 0,
			genusCount: 0,
		});
	}

	for (const t of taxa) {
		const node = nodes.get((t.name || '').trim().toLowerCase());
		const parentKey = (parentName(t.parent) || '').toLowerCase();
		const parent = nodes.get(parentKey);
		if (node && parent && node !== parent) parent.children.push(node);
	}

	const root = nodes.get('zingiberaceae');
	if (!root) throw new Error('content/taxa: node "Zingiberaceae" missing');

	/** @type {Set<any>} */
	const reachable = new Set();
	(function walk(n) {
		reachable.add(n);
		n.children.forEach(walk);
	})(root);

	const ginger = species.filter(isGingerSpecies);
	const unplaced = [];
	const virtualGenera = [];

	for (const s of ginger) {
		const genus = (s.genus || '').trim();
		const genusKey = genus.toLowerCase();
		const node = genus ? nodes.get(genusKey) : undefined;
		if (!node || node.rank !== 'genus' || !reachable.has(node)) {
			unplaced.push(genus || '(thiếu chi)');
			continue;
		}
		node.species.push({
			slug: s._sys?.filename || '',
			name: s.name || '',
			latin: s.latin || null,
			commonNameVi: s.commonNameVi || null,
			verified: s.verified ?? null,
		});
	}

	const byOrderName = (a, b) =>
		(a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
		a.name.localeCompare(b.name);

	let tribes = 0;
	let subtribes = 0;
	(function finalize(n) {
		n.species.sort((a, b) => a.name.localeCompare(b.name));
		n.children.sort(byOrderName);
		n.speciesCount = n.species.length;
		n.genusCount = n.rank === 'genus' ? 1 : 0;
		for (const c of n.children) {
			finalize(c);
			n.speciesCount += c.speciesCount;
			n.genusCount += c.genusCount;
		}
		if (n.rank === 'tribe') tribes += 1;
		if (n.rank === 'subtribe') subtribes += 1;
	})(root);

	return {
		root,
		stats: {
			species: ginger.length,
			placed: root.speciesCount,
			genera: root.genusCount,
			tribes,
			subtribes,
		},
		unplaced,
		virtualGenera,
	};
}
