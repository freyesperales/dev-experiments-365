#### Description (required)

The four adapter CHANGELOG links in the v6 upgrade guide (`@astrojs/cloudflare`, `netlify`, `node`, `vercel`) point to the `next` branch of `withastro/astro`. That branch is gone, so all four return 404. This changes them to `main`, where the same files exist.

English page only.

Found with a link check over `src/content/docs/en`. I used an AI assistant (Claude) to run the check and prepare the change, and reviewed it myself.

Two more links in that scan are broken but live in generated pages, so I left them alone: the Astro CHANGELOG link in `configuration-reference.mdx` (also on the `next` branch, comes from `packages/astro/src/types/public/config.ts`) and the Actions RFC link in two error reference pages.

#### References

- Related to #15125 (previous dead-link fix)
