import React from 'react';
import { Routes, Route, useLocation, Link, useNavigate } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import ErrorBoundary from './components/ErrorBoundary';
import HomePage from './pages/HomePage';
import { GoogleAnalytics } from './components/GoogleAnalytics';
import SmbLandingPage from './pages/SmbLandingPage';
import RealtorLandingPage from './pages/RealtorLandingPage';
import EcommerceLandingPage from './pages/EcommerceLandingPage';
import AiUxAgent from './pages/AiUxAgent';
import MarketingLandingPage from './pages/MarketingLandingPage';
import SmbLandingPageVideo from './pages/SmbLandingPageVideo';
import RealtorLandingPageVideo from './pages/RealtorLandingPageVideo';
import IndustryLandingPage from './pages/IndustryLandingPage';
import MarketingLandingPageOptimized from './pages/MarketingLandingPageOptimized';
import EcommerceLandingPageOptimized from './pages/EcommerceLandingPageOptimized';
import EcommerceLandingPageVideo from './pages/EcommerceLandingPageVideo';
import MarketingLandingPageVideo from './pages/MarketingLandingPageVideo';
import FreeWebsiteAuditSmbOptimized from './pages/FreeWebsiteAuditSmbOptimized';
import RealtorLandingPageOptimized from './pages/RealtorLandingPageOptimized';
import DentistLandingPageOptimized from './pages/DentistLandingPageOptimized';
import FreeWebsiteAuditSmb from './pages/FreeWebsiteAuditSmb';
import BlogWhyAudit from './pages/BlogWhyAudit';
import AdminDashboard from './pages/AdminDashboard';
import MyAccount from './pages/MyAccount';
import UserLogin from './pages/UserLogin';
import AdminLogin from './pages/AdminLogin';
import WaitlistPage from './pages/WaitlistPage';
import StyleGuide from './pages/StyleGuidePage';
import PaymentConfirmation from './pages/PaymentConfirmation';
import ReferralClaim from './pages/ReferralClaim';
import NotFound from './pages/NotFound';
import AgencyUserTestingPage from './pages/AgencyUserTestingPage';
import AdminBlog from './components/AdminBlog';
import BlogPost from './components/BlogPost';
import Blog from './components/Blog';
import BlogLogin from './pages/BlogLogin';
import PrivacyPolicy from './pages/PrivacyPolicy';
import AdamLaneSmithProposal from './pages/AdamLaneSmithProposal';
import FactoringFirmProposal from './pages/FactoringFirmProposal';
import SeoFirmProposal from './pages/SeoFirmProposal';
import SeoOnboarding from './pages/SeoOnboarding';
import CareerAdmin from './pages/CareerAdmin'; // Ensure case-perfect resolution
import PublicResume from './pages/PublicResume';
import PersonaAdmin from './pages/PersonaAdmin';
import CommunityVault from './pages/CommunityVault';
import PublicExperiment from './pages/PublicExperiment';


const App: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  // Normalize path to handle optional trailing slashes (e.g. /simple-website-checkup/)
  const normalizedPath = location.pathname.endsWith('/') && location.pathname.length > 1 
    ? location.pathname.slice(0, -1) 
    : location.pathname;
  
  // PAGES WHERE THE GLOBAL HEADER SHOULD BE HIDDEN
  const isLandingPage = [
    '/simple-website-checkup', 
    '/convert-more-real-estate-website-visitors', 
    '/increase-ecommerce-conversion-rates', 
    '/free-website-audit-smb-optimized',
    '/convert-more-real-estate-website-visitors-optimized',
    '/dentist-website-audit',
    '/landingpg-aiuxagent',
    '/simple-website-checkup-video',
    '/marketing-optimized',
    '/ecommerce-optimized',
    '/convert-more-real-estate-website-visitors-video',
    '/increase-ecommerce-conversion-rates-video',
    '/landingpg-aiuxagent-video',
    '/free-website-audit-for-small-business',
    '/blog/why-small-businesses-need-website-audit',
    '/admin-dashboard',
    '/admin-blog',
    '/login', // <--- CRITICAL: Hides header on login page
    '/proposal/adam-lane-smith',
    '/factoring-firm-proposal',
    '/seo-firm-proposal',
    '/seo-onboarding',
    '/admin-career',
    '/admin-personas', // CTO FIX: These are now product pages, not landing pages
    '/admin-community', // CTO FIX: These are now product pages, not landing pages
    '/blog-login',
    '/styleguide'
  ].includes(normalizedPath) || location.pathname.startsWith('/login') || location.pathname.startsWith('/resume/') || location.pathname.startsWith('/experiment/');

  // PAGES THAT USE THE MINIMAL PRODUCT FOOTER (Standardized with AI UX Agent)
  const isProductPage = [
    '/ai-powered-ux',
    '/personas',
    '/community-vault',
    '/account'
  ].includes(normalizedPath);
  
  // Debugging: Log current path to ensure router is working
  React.useEffect(() => {
    console.log('App v2.5 - [DEPLOYMENT VERIFIED] Path:', location.pathname, 'isLandingPage:', isLandingPage, 'isProductPage:', isProductPage);
  }, [location, normalizedPath, isLandingPage, isProductPage]);

  // --- CTO FIX (2026-12-08, hardened 2026-12-09): HEAD TAG DEDUPE --------------------
  // react-helmet-async APPENDS its canonical/description/og tags instead of replacing the
  // static data-react-helmet tags in index.html. Crawlers read the FIRST tag, so every
  // Helmet page was serving TWO canonicals (static → "/" first, real self URL second) —
  // Bing flagged it as missing title/description/H1 and Google risked consolidating
  // landing pages into the homepage. Keep only the LAST tag of each kind (Helmet's /
  // the page's), which is always the page-correct one, and force canonical to self.
  // Imperative pages (setMeta) edit the single static tag in place → untouched.
  // A one-shot timer loses races against Helmet's late updates (post fetches ~1-2s), so
  // a MutationObserver re-runs the (idempotent) pass whenever <head> changes — it settles
  // as soon as a pass makes no changes.
  React.useEffect(() => {
    const DUPLICATE_PRONE = [
      'link[rel="canonical"]',
      'meta[name="description"]',
      'meta[name="robots"]',
      'meta[property="og:title"]',
      'meta[property="og:description"]',
      'meta[property="og:url"]',
      'meta[property="og:type"]',
      'meta[property="og:image"]',
      'meta[name="twitter:card"]',
      'meta[name="twitter:title"]',
      'meta[name="twitter:description"]',
      'meta[name="twitter:image"]',
    ];
    const dedupe = () => {
      for (const sel of DUPLICATE_PRONE) {
        const nodes = Array.from(document.head.querySelectorAll(sel));
        if (nodes.length > 1) nodes.slice(0, -1).forEach(n => n.remove());
      }
      // Canonical policy: exactly ONE, always self-referencing (regardless of how the
      // user arrived — direct load, client-side nav, or query params). Pages with no
      // canonical source of their own would otherwise keep the static "/" one.
      const selfHref = `${window.location.origin}${window.location.pathname}`;
      const canonicals = Array.from(document.head.querySelectorAll('link[rel="canonical"]'));
      if (canonicals.length === 0) {
        const link = document.createElement('link');
        link.rel = 'canonical';
        link.href = selfHref;
        document.head.appendChild(link);
      } else {
        const keep = canonicals[canonicals.length - 1];
        if (keep.getAttribute('href') !== selfHref) keep.setAttribute('href', selfHref);
      }
    };
    const t = setTimeout(dedupe, 50);
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => { queued = false; dedupe(); }, 0);
    });
    observer.observe(document.head, { childList: true });
    return () => { clearTimeout(t); observer.disconnect(); };
  }, [location.pathname]);

  // Global Redirect Handler (e.g. for Magic Links)
  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const redirectTo = params.get('redirect_to');
    if (redirectTo) {
      navigate(redirectTo);
    }
  }, [location.search, navigate]);

  // Scroll handling: Respect hash if present, otherwise scroll to top
  React.useEffect(() => {
    if (location.hash) {
      // Fix: Ignore Supabase auth hashes (access_token, error_description) to prevent querySelector crash
      if (location.hash.includes('access_token') || location.hash.includes('error_description') || location.hash.includes('refresh_token')) {
        console.log('Supabase auth redirect detected. Ignoring hash to prevent crash.');
        return;
      }

      setTimeout(() => {
        try {
          const element = document.querySelector(location.hash);
          if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
          }
        } catch (e) {
          console.warn('Invalid hash selector:', location.hash);
        }
      }, 100);
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  return (
    <div className="flex flex-col min-h-screen">
      <GoogleAnalytics />
      {/* We pass session={undefined} so Header fetches it internally */}
      {!isLandingPage && <Header />}
      
      <main className="flex-grow">
        <ErrorBoundary>
        <Routes>
          {/* Homepage */}
          <Route path="/" element={<HomePage />} />

          {/* Marketing Site Pages */}
          <Route path="/agency-user-testing" element={<AgencyUserTestingPage />} />
          
          {/* SMB Landing Page Route (SEO Optimized) */}
          <Route path="/simple-website-checkup" element={<SmbLandingPage />} />
          <Route path="/convert-more-real-estate-website-visitors" element={<RealtorLandingPage />} />
          <Route path="/increase-ecommerce-conversion-rates" element={<EcommerceLandingPage />} />
          <Route path="/free-website-audit-smb-optimized" element={<FreeWebsiteAuditSmbOptimized />} />
          <Route path="/convert-more-real-estate-website-visitors-optimized" element={<RealtorLandingPageOptimized />} />
          <Route path="/dentist-website-audit" element={<DentistLandingPageOptimized />} />

          <Route path="/landingpg-aiuxagent" element={<MarketingLandingPage />} />
          <Route path="/marketing-optimized" element={<MarketingLandingPageOptimized />} />
          <Route path="/ecommerce-optimized" element={<EcommerceLandingPageOptimized />} />

          {/* New Template Route */}
          <Route path="/landing-template" element={<IndustryLandingPage />} />
          
          {/* Video Landing Page Variants */}
          <Route path="/simple-website-checkup-video" element={<SmbLandingPageVideo />} />
          <Route path="/convert-more-real-estate-website-visitors-video" element={<RealtorLandingPageVideo />} />
          <Route path="/increase-ecommerce-conversion-rates-video" element={<EcommerceLandingPageVideo />} />
          <Route path="/landingpg-aiuxagent-video" element={<MarketingLandingPageVideo />} />
          <Route path="/free-website-audit-for-small-business" element={<FreeWebsiteAuditSmb />} />
          <Route path="/blog/why-small-businesses-need-website-audit" element={<BlogWhyAudit />} />

          <Route path="/ai-powered-ux" element={<AiUxAgent />} />
          <Route path="/admin-dashboard" element={<AdminDashboard />} />
          <Route path="/account" element={<MyAccount />} />
          
          {/* This connects the /login URL to your new Neo-styled Login.tsx */}
          <Route path="/login" element={<UserLogin />} />
          <Route path="/admin-login" element={<AdminLogin />} />
          <Route path="/blog-login" element={<BlogLogin />} />
          <Route path="/waitlist" element={<WaitlistPage />} />
          
          <Route path="/styleguide" element={<StyleGuide />} />
          <Route path="/payment-success" element={<PaymentConfirmation />} />
          <Route path="/claim-test" element={<ReferralClaim />} />

          <Route path="/admin-blog" element={<AdminBlog />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/proposal/adam-lane-smith" element={<AdamLaneSmithProposal />} />
          <Route path="/factoring-firm-proposal" element={<FactoringFirmProposal />} />
          <Route path="/seo-firm-proposal" element={<SeoFirmProposal />} />
          <Route path="/seo-onboarding" element={<SeoOnboarding />} />
          <Route path="/admin-career" element={<CareerAdmin />} />
          <Route path="/resume/:slug" element={<PublicResume />} />
          <Route path="/personas" element={<PersonaAdmin />} />
          <Route path="/community-vault" element={<CommunityVault />} />
          <Route path="/experiment/:slug" element={<PublicExperiment />} />
          
          {/* Fallback for unknown routes */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ErrorBoundary>
      </main>
      
      {/* CTO FIX: Conditional Footer Rendering */}
      {/* If it's a landing page, use the marketing footer. If it's a product page, use the simplified product footer. */}
      {/* Otherwise, if it's a public resume/experiment, use the default Footer component */}
      {(isLandingPage || isProductPage) ? (
        // This is the simplified product footer (Neo-Brutalist)
        <footer className="py-8 text-center bg-white border-t-4 border-black no-print">
          <div className="flex justify-center items-center gap-6">
            <a href="https://www.theproductshift.com" className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-indigo-600 transition-colors">
              <img src="/Favicon_1Favicon.png" alt="" className="h-5 w-5" />
              <span>Instant Insights by The Product Shift</span>
            </a>
            <span className="text-gray-300">|</span>
            <Link to="/free-website-audit-for-small-business" className="text-sm font-medium text-gray-500 hover:text-indigo-600 transition-colors">Free Website Audit</Link>
            <span className="text-gray-300">|</span>
            <Link to="/blog/why-small-businesses-need-website-audit" className="text-sm font-medium text-gray-500 hover:text-indigo-600 transition-colors">Why Audit?</Link>
            <span className="text-xs text-gray-300 ml-4">v1.1</span>
          </div>
        </footer>
      ) : (
        <Footer />
      )}
    </div>
  );
};

export default App;
