#### Description (required)

Fixes two dead links in English pages:

- Solid's TypeScript page moved from `docs.solidjs.com/configuration/typescript` (now 404) to `docs.solidjs.com/guides/typescript`. Updated in the TypeScript guide and the toolbar apps recipe.
- The Gatsby migration example used `https://www.astro.build`, which doesn't resolve (no DNS record for `www`). Changed the three occurrences to `https://astro.build`.

Found with a link check over `src/content/docs/en/guides`. I used an AI assistant (Claude) to run the check and prepare the change, and reviewed it myself.

#### References

- Related to #15000 (previous dead-link fix)
