# 0028: The landing page

Date: 2026-12-19. The owner's words: "give me a landing page", in the brand of 0027, close to the mockup he liked.

## Chosen
- **The home address does two jobs.** The proxy serves `src/app/welcome` at "/" to anyone signed out, by rewrite, so the address stays "/". A signed-in writer gets Home as before, and is sent from /welcome to "/". Both answers are `private, no-store`, so no cache can hand one person's answer to the other. The page reads no data. The desktop window now opens at /sign-in, which sends a signed-in writer to Home, so the app never shows the landing page.
- **Sections:** the logo with Sign in and "Join the rebellion"; the headline "Do your own thinking." with the logo's own pass behind "own" (`Highlight`, the same outline stretched to the word, never broken across lines); what Hone will never do, as four ruled rows taken from docs/product.md; the four steps as numbered columns; "Join the rebellion." again; the logo in the footer. EB Garamond for headings only.
- **Tested:** the proxy's unit tests, and the landing page added to the readability test (A19) at laptop and phone width in both themes.

## References
Mobbin, searched by the coordinator: mymind's hero (a serif headline on a plain, text-led page: taken), Ditto (a highlighter block behind one phrase: taken, once per screen), Exa's and Clay's "How it works" (numbered steps, no pictures: taken), Attio's beliefs (ruled two-column rows: taken for the "never" rows), Granola (a serif headline over a crisp sans page: taken).

## Rejected
The mockup's nav (Manifesto, Pricing) and product picture, which show pages and suggestions that do not exist. Notion's illustrations, Craft's collage, Windsurf's gradient, stock images, testimonials, logos of other companies and invented numbers.
