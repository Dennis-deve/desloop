# Getting listed on Google

## What is already done
- Public pages (home, sign-up, events, safety, privacy, terms, community rules, referral terms) are drawn on the server, so Google reads real content, headings and links.
- Each has a title, description and canonical address. The home page has sharing previews (Facebook, WhatsApp, X, LinkedIn) with `public/og.png`, and structured data (school, website, first course).
- `/robots.txt` and `/sitemap.xml` are generated. Signed-in screens (learning, parent, staff, settings and so on) are blocked in robots.txt and also send `noindex`.
- Pages are fast, mobile friendly and installable, which Google rewards.

## What only you can do (about 15 minutes)
1. Set `NEXT_PUBLIC_SITE_URL` to your real address, then rebuild and deploy. Without it the sitemap points at localhost.
2. Open https://search.google.com/search-console, add your site, choose the HTML tag method, copy the code into `GOOGLE_SITE_VERIFICATION`, redeploy, and press Verify.
3. In Search Console go to Sitemaps and submit `sitemap.xml`. Then use URL inspection on the home page and press Request indexing.
4. Do the same at https://www.bing.com/webmasters (this also covers DuckDuckGo and others).
5. Make a Google Business Profile if you have a physical office, and link your social pages to the site.

## Honest expectations
- Nobody can promise a ranking. New sites usually take days to weeks to appear and months to rank for competitive searches like "learn coding".
- What moves you up: real pages with useful words, other sites linking to you, and people staying and returning. Over time add public pages people search for (for example "learn HTML for kids", "coding classes in Ghana") with real, helpful content, such as free lesson previews and articles.
- Lesson pages are behind sign-in and are not listed. If you want lessons to bring search traffic, publish a few free preview lessons on public pages.
- The page text is English. French is for the interface only, so search results in other languages will not appear until public pages exist in them.

## Free guides
`/guides` has four public guides (HTML, CSS, JavaScript, AI) with structured data and a sign-up link. They are in the sitemap. Add more in `apps/web/lib/guides.ts`: one entry per page, real useful text, pointing to the free course. This is the main way lesson-style content can bring search traffic.
