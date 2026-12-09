import type { Request, Response } from 'express';
import { supabase } from './services';

/**
 * SERVER-RENDERED BLOG POSTS (AEO/GEO critical, 2026-12-07)
 *
 * Why: the SPA shell serves the SAME homepage HTML for every /blog/* URL, and AI crawlers
 * (ChatGPT, Perplexity, Claude fetchers) generally do NOT execute JavaScript. Before this
 * handler, a fetch of any audit post returned homepage content with a homepage canonical —
 * i.e. our citable content was invisible and Google consolidated every post into "/".
 *
 * How: vercel.json routes /blog/<slug> to the Express app. We read the post from Supabase,
 * fetch the built SPA shell (cached), inject per-post meta + canonical + Article JSON-LD +
 * the article body into #root, and return static HTML. React then hydrates over it for JS
 * clients, so users lose nothing.
 *
 * Not-found slugs fall through to the SPA shell:
 *  - SPA-only articles get the shell + self canonical (Google renders their JS fine)
 *  - everything else gets the shell + noindex (proper soft-404 handling)
 */

const ORIGIN = 'https://www.theproductshift.com';

// Slugs that exist as React components (not Supabase posts) — serve shell, keep indexable.
const SPA_BLOG_SLUGS = new Set(['why-small-businesses-need-website-audit']);

let shellCache: { html: string; at: number; origin: string } | null = null;

const getShell = async (origin: string): Promise<string> => {
  if (shellCache && shellCache.origin === origin && Date.now() - shellCache.at < 10 * 60 * 1000) {
    return shellCache.html;
  }
  // Fetch THIS deployment's own shell (correct asset hashes on staging/previews);
  // local dev has no static shell, so fall back to prod's.
  try {
    const res = await fetch(`${origin}/`, {
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProductShiftSSR/1.0)' },
    });
    if (!res.ok) throw new Error(`origin ${res.status}`);
    const html = await res.text();
    if (!html.includes('<div id="root">')) throw new Error('shell missing #root');
    shellCache = { html, at: Date.now(), origin };
    return html;
  } catch (e: any) {
    console.error(`❌ [BLOG SSR] Shell fetch from ${origin} failed: ${e.message}`);
    if (shellCache) return shellCache.html; // stale beats broken
    if (origin !== ORIGIN) return getShell(ORIGIN);
    throw e;
  }
};

// Mirror of the frontend's simpleMarkdownToHtml (BlogPost.tsx) — keep both in sync.
const simpleMarkdownToHtml = (text = '') => {
  const contentWithoutSeo = text.replace(/## SEO Data \(JSON-LD\)[\s\S]*$/, '').trim();
  return contentWithoutSeo
    .split('\n')
    .map(line => {
      line = line.replace(/!Cover Image/gi, '').trim();
      if (line === '') return null;
      // Demoted one level (2026-12-08): the post title is the page's single <h1>.
      // Markdown headings render below it (multi-H1 = Bing/GSC error).
      if (line.startsWith('### ')) return `<h4>${line.substring(4)}</h4>`;
      if (line.startsWith('## ')) return `<h3>${line.substring(3)}</h3>`;
      if (line.startsWith('# ')) return `<h2>${line.substring(2)}</h2>`;
      if (line.trim() === '---') return '<hr />';
      if (line.startsWith('> ')) return `<blockquote><p>${line.substring(2)}</p></blockquote>`;
      line = line
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2">$1</a>');
      return `<p>${line}</p>`;
    })
    .filter(Boolean)
    .join('');
};

const originFor = (req: Request): string => {
  const host = String(req.headers.host || '').split(',')[0].trim();
  if (!host || /localhost|127\.0\.0\.1|\[::1\]/.test(host)) return ORIGIN;
  return `https://${host}`;
};

const escapeAttr = (s: string) =>
  String(s)
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;');

const injectHead = (shell: string, opts: {
  title: string; description: string; canonical: string;
  ogType: string; robots?: string; jsonLd?: string[];
}): string => {
  let html = shell;
  html = html.replace(/<title[^>]*>[\s\S]*?<\/title>/, `<title>${escapeAttr(opts.title)}</title>`);
  html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escapeAttr(opts.description)}" />`);
  html = html.replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${escapeAttr(opts.canonical)}" />`);
  html = html.replace(/<meta property="og:type"[^>]*>/, `<meta property="og:type" content="${escapeAttr(opts.ogType)}" />`);
  html = html.replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escapeAttr(opts.title)}" />`);
  html = html.replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${escapeAttr(opts.description)}" />`);
  html = html.replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${escapeAttr(opts.canonical)}" />`);
  if (opts.robots) {
    html = html.replace('</head>', `<meta name="robots" content="${opts.robots}" /></head>`);
  }
  // The shell's FAQPage block describes HOMEPAGE questions — on a post page that content
  // isn't visible, which Google flags as a content mismatch. Strip it (kept on "/").
  html = html.replace(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    (m: string, body: string) => (body.includes('"@type": "FAQPage"') ? '' : m)
  );
  if (opts.jsonLd?.length) {
    const scripts = opts.jsonLd
      .filter(Boolean)
      // data-ssr-jsonld: BlogPost removes this marker once Helmet owns the tag (one valid block)
      .map(j => {
        const json = typeof j === 'string' ? j : JSON.stringify(j);
        return `<script type="application/ld+json" data-ssr-jsonld>${json.replace(/<\//g, '<\\/')}</script>`;
      })
      .join('\n');
    html = html.replace('</head>', `${scripts}\n</head>`);
  }
  return html;
};

// Posts without a seo_schema (the auto-generated audits) still deserve a valid Article
// block — built from the post's own fields so every published post is enhancement-eligible.
const buildArticleSchema = (post: any, canonical: string): string => JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: post.title,
  ...(post.excerpt ? { description: post.excerpt } : {}),
  url: canonical,
  image: post.image_url || post.cover_image_url || 'https://www.theproductshift.com/social-share.png',
  datePublished: (post.published_at || post.created_at || '').slice(0, 10) || undefined,
  dateModified: (post.published_at || post.created_at || '').slice(0, 10) || undefined,
  author: {
    '@type': 'Person',
    name: 'Jean Kaluza',
    jobTitle: 'AI Experience (AX) Designer & Founder',
    url: 'https://www.theproductshift.com',
  },
  publisher: {
    '@type': 'Organization',
    name: 'ProductShift',
    logo: { '@type': 'ImageObject', url: 'https://www.theproductshift.com/logo.png' },
  },
  mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
});

/**
 * LANDING PAGE HEAD SSR (2026-12-08)
 *
 * Why: every landing page was served the static homepage head — homepage canonical,
 * generic title, no page-specific H1 in raw HTML. Google/Bing saw 6+ pages all claiming
 * canonical → "/" (consolidating real landing pages into the homepage) and AI crawlers
 * (no JS) saw a generic title + description on every URL.
 *
 * How: vercel.json routes these paths to Express; we inject title/description/canonical/og
 * from this map into the shell and swap the fallback H1. Titles/descriptions MUST match
 * what each page's React component sets after hydration (keep in sync with the
 * CONFIG.pageTitle / metaDescription values in frontend/src/pages/*).
 */
export const PAGE_SEO: Record<string, { title: string; description: string; h1: string }> = {
  '/blog': {
    title: 'AI Experience (AX) Insights & UX Audit Teardowns | Product Shift',
    description: 'Field notes on designing, auditing, and optimizing the human experience of AI products — plus teardowns from real audits run with User Mirror.',
    h1: 'AI Experience (AX) Insights & UX Audit Teardowns',
  },
  '/simple-website-checkup': {
    title: 'Simple Website Checkup for Small Businesses | Product Shift',
    description: 'Get a simple website checkup for your small business. Stop losing customers with instant AI analysis based on industry usability standards.',
    h1: 'Simple Website Checkup for Local Small Businesses',
  },
  '/convert-more-real-estate-website-visitors': {
    title: 'Convert More Real Estate Website Visitors into Clients | AI Audit | Product Shift',
    description: 'Convert more local home buyers into clients. Our AI audits your real estate agent website to identify lead generation blockers and improve local SEO performance.',
    h1: 'Convert More Real Estate Website Visitors into Qualified Leads',
  },
  '/increase-ecommerce-conversion-rates': {
    title: 'Increase E-commerce Conversion Rates | AI Audit | Product Shift',
    description: 'Reduce cart abandonment and boost e-commerce revenue. Our AI analyzes your Shopify or WooCommerce store to find friction points causing shoppers to leave.',
    h1: 'Increase E-commerce Conversion Rates & Sales Instantly',
  },
  '/free-website-audit-for-small-business': {
    title: 'Free Website Audit for Small Business | Product Shift',
    description: 'Get a free website audit for your small business. Our AI agent analyzes your site for usability and conversion issues instantly.',
    h1: 'Free Website Audit for Small Businesses',
  },
  '/dentist-website-audit': {
    title: 'Get More New Patients from Your Dental Website | AI Audit | Product Shift',
    description: 'Increase new patient bookings for your dental practice. Our AI analyzes your dental website to fix booking friction and improve local patient conversion.',
    h1: 'Get More New Patients',
  },
  '/marketing-optimized': {
    title: 'AI UX Research for Product Teams | Product Shift',
    description: 'Instant AI usability testing for UX professionals and product managers. Get unbiased feedback on your SaaS interface in seconds.',
    h1: 'AI-Powered UX Research',
  },
  '/ecommerce-optimized': {
    title: 'E-commerce Conversion Rate Audit | AI Audit | Product Shift',
    description: 'See why shoppers abandon cart before checkout. An instant AI UX audit of your Shopify or WooCommerce store finds the friction killing your conversion rate.',
    h1: 'Increase E-commerce Conversion Rates',
  },
  '/free-website-audit-smb-optimized': {
    title: 'Free Website Audit for Small Businesses | Product Shift',
    description: 'Is your small business website losing local customers? Get a free, instant AI-powered audit to fix usability issues and rank higher in local search.',
    h1: 'Free Website Audit for Small Businesses',
  },
  '/convert-more-real-estate-website-visitors-optimized': {
    title: 'Real Estate Website Conversion Audit | AI Audit | Product Shift',
    description: 'Convert more local home buyers into clients. Our AI audits your real estate agent website to identify lead generation blockers and improve local SEO performance.',
    h1: 'Convert More Real Estate Website Visitors',
  },
  '/agency-user-testing': {
    title: 'White Label User Testing for Agencies | Product Shift',
    description: 'Scale your digital agency with white-label AI user testing. Validate client designs instantly, prove ROI, and deliver data-driven website audits without the wait.',
    h1: 'The Secret Weapon for Selling & Delivering High-Converting Websites',
  },
  '/landingpg-aiuxagent': {
    title: 'AI-Powered UX Research Agent | Product Shift',
    description: 'Instant AI usability testing for UX professionals and product managers. Get unbiased feedback on your SaaS interface in seconds.',
    h1: 'AI-Powered UX Research Instant Usability Feedback for SaaS',
  },
};

export const renderLandingShell = async (req: Request, res: Response) => {
  const path = req.path.replace(/\/+$/, '') || '/';
  try {
    const shell = await getShell(originFor(req));
    const seo = PAGE_SEO[path];
    if (!seo) {
      // Route moved/renamed — serving the plain shell beats a 404 for a real URL.
      return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(shell);
    }
    const canonical = `${ORIGIN}${path}`;
    let html = injectHead(shell, {
      title: seo.title,
      description: seo.description,
      canonical,
      ogType: 'website',
      // stripFaq: the shell's FAQPage block describes HOMEPAGE questions; injectHead
      // already removes it (homepage "/" is never routed through here).
    });
    // Swap the no-JS fallback H1 so crawlers that don't execute JS still see the
    // page's real headline instead of the generic shell one.
    html = html.replace(/<h1>ProductShift — AI Experience[^<]*<\/h1>/, `<h1>${escapeAttr(seo.h1)}</h1>`);
    console.log(`🏠 [PAGE SSR] ${path} → server-injected head (${seo.title.length} char title)`);
    return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(html);
  } catch (e: any) {
    console.error(`❌ [PAGE SSR ERROR] ${path}:`, e.message);
    try {
      const html = await getShell(originFor(req));
      return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(html);
    } catch {
      return res.status(500).send('Server error');
    }
  }
};

// Replace the static fallback content inside #root with the article body.
const injectBody = (shell: string, articleHtml: string): string => {
  const wrapper = `<style>
      #root article.ssr-post{max-width:760px;margin:0 auto;padding:48px 20px;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#111827;line-height:1.75}
      #root article.ssr-post h1{font-size:2rem;font-weight:800;margin:0 0 1rem}
      #root article.ssr-post h2{font-size:1.5rem;font-weight:800;margin:2rem 0 .75rem}
      #root article.ssr-post h3{font-size:1.2rem;font-weight:700;margin:1.5rem 0 .5rem}
      #root article.ssr-post h4{font-size:1.0625rem;font-weight:700;margin:1.25rem 0 .35rem}
      #root article.ssr-post p{margin:0 0 1.1rem;font-size:1.0625rem}
      #root article.ssr-post a{color:#4f46e5;text-decoration:underline}
      #root article.ssr-post blockquote{border-left:4px solid #4f46e5;padding-left:1rem;color:#4b5563;font-style:italic;margin:1.25rem 0}
      #root article.ssr-post hr{border:0;border-top:1px solid #e5e7eb;margin:2rem 0}
    </style>`;
  const injected = `<div id="root"><article class="ssr-post">${articleHtml}</article>${wrapper}</div>`;
  // Match #root to its own closing tag (the static fallback has no nested divs).
  // CTO FIX (2026-12-08): the old lookahead for `<script type="module"` never matched —
  // in the BUILT shell that script lives in <head> (before #root) — so every post fell
  // through to the append fallback and served TWO #roots / TWO h1s to crawlers.
  const re = /<div id="root">[\s\S]*?<\/div>/;
  if (re.test(shell)) return shell.replace(re, injected);
  return shell.replace('</body>', `${injected}</body>`);
};

// FAQPage schema comes ONLY from the post's own visible `## FAQ` section (Jean's rule:
// schema must match content on screen; homepage carries no FAQ). Client mirror lives in
// BlogPost.tsx — keep both in sync, like simpleMarkdownToHtml above.
const extractFaq = (content = ''): Array<{ q: string; a: string }> => {
  const idx = content.search(/^##+ *FAQ/mi);
  if (idx === -1) return [];
  const start = content.indexOf('\n', idx) + 1;
  const rest = content.slice(start);
  const end = rest.indexOf('\n---');
  const body = end === -1 ? rest : rest.slice(0, end);
  return [...body.matchAll(/\*\*(.+?)\*\*\s*\n([\s\S]*?)(?=\n\s*\n\s*\*\*|$)/g)]
    .map(m => ({ q: m[1].trim(), a: m[2].replace(/\*+/g, '').replace(/\s+/g, ' ').trim() }))
    .filter(p => p.q && p.a);
};

const buildFaqSchema = (items: Array<{ q: string; a: string }>): string =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  });

export const renderBlogPost = async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').replace(/\/+$/, '').trim();
  if (!slug) return res.status(404).send('Not found');

  try {
    const { data: post, error } = await supabase
      .from('posts')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();

    const canonical = `${ORIGIN}/blog/${slug}`;
    const shell = await getShell(originFor(req));

    if (error || !post) {
      if (SPA_BLOG_SLUGS.has(slug)) {
        // Real React page (not a Supabase post) — shell + self-canonical, JS renders it.
        const html = injectHead(shell, {
          title: 'Why Your Website Needs a Usability Audit | ProductShift',
          description: 'Why every small business needs a usability audit to fix hidden friction points and increase conversions.',
          canonical, ogType: 'article',
        });
        console.log(`📄 [BLOG SSR] ${slug} → SPA shell (React-rendered page)`);
        return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(html);
      }
      const html = injectHead(shell, {
        title: 'Post Not Found | ProductShift',
        description: 'This post does not exist.',
        canonical, ogType: 'website', robots: 'noindex, follow',
      });
      console.log(`📄 [BLOG SSR] ${slug} → noindex (no published post)`);
      return res.set('Content-Type', 'text/html; charset=utf-8').status(404).send(html);
    }

    // Raw HTML needs exactly one H1: the post title (markdown headings render one level down).
    // React replaces this with the client hero, which also renders the title as <h1>.
    const articleHtml = `<h1>${escapeAttr(post.title)}</h1>${simpleMarkdownToHtml(post.content || '')}`;
    let html = injectHead(shell, {
      title: `${post.title} | Product Shift`,
      description: post.excerpt || '',
      canonical,
      ogType: 'article',
      jsonLd: [
        post.seo_schema || buildArticleSchema(post, canonical),
        // FAQPage only when the post renders a visible FAQ section (AX pillar post).
        // Injected AFTER injectHead strips the shell's homepage FAQ block, so exactly
        // one FAQPage reaches non-JS crawlers.
        ...(() => {
          const faq = extractFaq(post.content || '');
          return faq.length ? [buildFaqSchema(faq)] : [];
        })(),
      ],
    });
    html = injectBody(html, articleHtml);

    console.log(`📄 [BLOG SSR] ${slug} → server-rendered (${articleHtml.length} chars of HTML)`);
    return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(html);
  } catch (e: any) {
    console.error(`❌ [BLOG SSR ERROR] ${slug}:`, e.message);
    // Degrade to the client-side SPA rather than serving a broken page
    try {
      const html = await getShell(originFor(req));
      return res.set('Content-Type', 'text/html; charset=utf-8').status(200).send(html);
    } catch {
      return res.status(500).send('Server error');
    }
  }
};
