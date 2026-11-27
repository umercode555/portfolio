import { useCallback, useEffect, useState } from 'react';
import type { Content, Reel } from './types';
import { loadContent } from './lib';
import { About, CaseStudy, Contact, Experience, Footer, Header, Hero, Oltre } from './components/Sections';
import PhoneCarousel, { VideoModal } from './components/PhoneCarousel';

export default function Site() {
  const [c, setC] = useState<Content | null>(null);
  const [reel, setReel] = useState<Reel | null>(null);
  useEffect(() => { loadContent().then(setC); }, []);
  const close = useCallback(() => setReel(null), []);
  if (!c) return <div className="min-h-screen bg-black" aria-busy="true" />;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-black">Skip to content</a>
      <Header c={c} />
      <main id="main">
        <Hero c={c} />
        <Oltre c={c} />
        <CaseStudy c={c} />
        <PhoneCarousel reels={c.reels} onOpen={setReel} modalOpen={reel !== null} />
        <Experience c={c} />
        <About c={c} />
        <Contact c={c} />
      </main>
      <Footer c={c} />
      <VideoModal reel={reel} onClose={close} />
    </>
  );
}
