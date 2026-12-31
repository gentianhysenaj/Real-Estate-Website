# How to add a blog post

Each post is one file in this folder. Nothing here is served to visitors (netlify.toml hides it).

1. Make a file named `YYYY-MM-DD-short-slug.md`, for example `2026-12-14-rates-hold-what-it-means.md`.
   The part after the date becomes the address: gentianhysenaj.com/blog/rates-hold-what-it-means/
2. Start it with this header, then write the post in Markdown under it:

```
---
title: The Bank of Canada held rates. Here's what it means for GTA buyers
seoTitle: Bank of Canada Holds Rates, December 2026
description: One or two sentences for Google and the post card (about 150 characters).
intro: Optional opening line shown under the title. Leave it out to reuse the description.
date: 2026-12-14
topic: Market
image: /assets/img/blog/rates-hold.webp
imageLarge: /assets/img/blog/rates-hold-lg.webp
imageAlt: Optional description of the picture
---
## A heading
A paragraph with **bold**, *italic* and a [link](https://example.com).

- A list item

## Sources
- [Bank of Canada, rate announcement, Dec 10 2026](https://www.bankofcanada.ca/)
```

   - `seoTitle` is the short title Google shows (under about 45 characters). Leave it out to reuse the title.
   - `topic` is one of: Buying, Selling, Buying and selling, Market. It drives the filter buttons on /blog/.
   - `image` is optional (a 1200×750 webp). Without one, the card shows a plain coloured panel with the topic.
   - Add `draft: yes` to keep a post off the site while it waits for approval.
   - Research posts end with a Sources list that links each article used.
3. From the repo root run `node tools/site/build.mjs`. It writes `blog/<slug>/index.html`, updates the post list
   on /blog/, the three newest posts on the home page and sitemap.xml.
4. Commit and deploy as usual.

Posts can also be plain HTML (`.html` instead of `.md`); the three first posts are.
Before publishing: no sold prices or deal terms without the written consent of both buyer and seller (RECO),
no client names without permission, and name the brokerage where the post talks about services.
