/**
 * Ginger taxonomy loader for /taxonomy — thin wrapper around the pure
 * builder in taxonomy-map.mjs (shared with scripts/verify-taxonomy.mjs).
 */
import { listSpecies, listTaxa } from './data';
import { buildGingerTaxonomy, normalizeRank, RANKS, isGingerSpecies } from './taxonomy-map.mjs';

export type TaxonRank = 'family' | 'subfamily' | 'tribe' | 'subtribe' | 'genus';

export interface TaxonomySpecies {
	slug: string;
	name: string;
	latin: string | null;
	commonNameVi: string | null;
	verified: boolean | null;
}

export interface TaxonNode {
	name: string;
	rank: TaxonRank;
	descriptionVi: string | null;
	order: number | null;
	children: TaxonNode[];
	species: TaxonomySpecies[];
	speciesCount: number;
	genusCount: number;
	virtual?: boolean;
}

export interface GingerTaxonomy {
	root: TaxonNode;
	stats: {
		species: number;
		placed: number;
		genera: number;
		tribes: number;
		subtribes: number;
	};
	unplaced: string[];
	virtualGenera: string[];
}

export { normalizeRank, RANKS, isGingerSpecies };

export async function loadGingerTaxonomy(): Promise<GingerTaxonomy> {
	const [taxa, species] = await Promise.all([listTaxa(), listSpecies()]);
	return buildGingerTaxonomy(taxa, species) as GingerTaxonomy;
}
