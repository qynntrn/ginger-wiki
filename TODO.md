# TODO — iNaturalist → content (plan: docs/.plan/inaturalist.md)

- [x] Crawl step + co-occurrence (live run: 184 Zingiber species)
- [x] README: merge + render contract for relatedSpeciesNames / floweringMonths
- [x] merge-crawl-data.mjs: relatedSpeciesNames + floweringMonths (missing only)
- [x] config.yml + data.ts: floweringMonths field
- [x] [slug].astro: internal vs iNat related links, "Mùa hoa" fact
- [x] tests/inat.test.mjs: flowering + related derivation
- [x] Dry run, apply, build, bun run test
- [x] Bamboo crawl (267) + merge: observationCount, verifiedCount, commonNameEn, imageUrl + imageCredit


# TODO — /community species submission (Wizard + Cloudflare Worker + R2 + GitHub PR)

- [x] README.md + .env.example updated with community submission contract
- [x] Shared module src/lib/community-submission.mjs + tests/community.test.mjs
- [x] Clean content/community/ (remove edit-data.json & identify.json) + rebuild /community 3-step wizard
- [x] Cloudflare Worker (workers/community-submit/) for R2 upload + GitHub PR
- [x] GitHub Actions PR check (.github/workflows/pr-check.yml) + pages.yml env var
- [x] Verify with bun run test, bun run check, bun run build
