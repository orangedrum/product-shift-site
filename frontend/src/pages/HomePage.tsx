import React from 'react';
import Hero from '../components/Hero';
import IncubatorRibbon from '../components/IncubatorRibbon';
import CoreServices from '../components/CoreServices';
import AgencyPartner from '../components/AgencyPartner';
import ProductLab from '../components/ProductLab';
import StatsSection from '../components/StatsSection';
import Speaker from '../components/Speaker';
import About from '../components/About';
import Blog from '../components/Blog';
import CTA from '../components/CTA';

const HomePage = () => {
  return (
    <>
      <Hero />
      <IncubatorRibbon />
      <AgencyPartner />
      <StatsSection />
      <ProductLab />
      <CoreServices />
      <About />
      <Speaker />
      {/* FAQ section removed 2026-12-09 (Jean's call): no FAQs on the homepage.
          FAQPage schema now only ever comes from a post's own visible `## FAQ`
          section (see BlogPost.tsx / blog-ssr.ts extractFaq). */}
      <Blog />
      <CTA />
    </>
  );
};

export default HomePage;