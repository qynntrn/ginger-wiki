export declare const SUBFAMILY_BY_GENUS: Readonly<Record<string, 'Alpinioideae' | 'Zingiberoideae'>>;

export declare const SUBFAMILY_META: readonly {
	readonly value: 'Zingiberoideae' | 'Alpinioideae';
	readonly label: string;
	readonly viLabel: string;
	readonly hint: string;
}[];

export declare const HEIGHT_TIERS: readonly {
	readonly value: 'low' | 'mid' | 'tall';
	readonly label: string;
}[];

export declare const PROFILE_OPTIONS: readonly {
	readonly value: 'has-image' | 'has-vi-name';
	readonly label: string;
}[];

export declare function subfamilyOf(species: { genus?: string | null; subfamily?: string | null }): 'Zingiberoideae' | 'Alpinioideae' | null;
export declare function parseMaxHeightMeters(heightStr: string | null | undefined): number | null;
export declare function heightBucket(heightStr: string | null | undefined): 'low' | 'mid' | 'tall' | null;
export declare function profileFlags(species: { imageUrl?: string | null; commonNameVi?: string | null }): string[];
export declare function sortSpecies<T>(list: T[], mode?: 'featured' | 'name-asc' | 'name-desc'): T[];
