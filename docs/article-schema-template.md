# Article Schema Template — paste into a post's SEO Data field

**Why:** Priority 2 requires Article schema on every blog post. `BlogPost.tsx` injects whatever
JSON-LD you store in the post's `seo_schema` field — so paste this in when you publish.

**How:** In the Supabase blog admin, open the post → SEO Data (JSON-LD) field → paste the filled-in
template below (one line, valid JSON). If the post has FAQs, you can add a second block using
`docs/drafts/01-what-is-ai-experience-ax.md` FAQ section as FAQPage schema.

---

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "PASTE POST TITLE",
  "description": "PASTE POST EXCERPT / META DESCRIPTION",
  "url": "https://www.theproductshift.com/blog/PASTE-SLUG",
  "datePublished": "YYYY-MM-DD",
  "dateModified": "YYYY-MM-DD",
  "image": "PASTE POST COVER IMAGE URL (absolute; REQUIRED by Google Article rich results — omitting it = GSC 'has issues')",
  "author": {
    "@type": "Person",
    "name": "Jean Kaluza",
    "jobTitle": "AI Experience (AX) Designer & Founder",
    "url": "https://www.theproductshift.com"
  },
  "publisher": {
    "@type": "Organization",
    "name": "ProductShift",
    "logo": {
      "@type": "ImageObject",
      "url": "https://www.theproductshift.com/logo.png"
    }
  },
  "mainEntityOfPage": {
    "@type": "WebPage",
    "@id": "https://www.theproductshift.com/blog/PASTE-SLUG"
  }
}
```

**Checklist per post (from .ai-rules.md §13):**
1. Paste Article schema above into the post's SEO Data field.
2. Publish in Supabase admin.
3. Add the URL to `frontend/public/sitemap.xml`.
4. Commit, push to `pswerback`, redeploy (prerender + sitemap freshness).
5. GSC → URL Inspection → Request Indexing on the new URL.
