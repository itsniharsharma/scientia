import { Hero } from './sections/Hero';
import { WhySchoolhunt } from './sections/WhySchoolhunt';
import { HowItWorks } from './sections/HowItWorks';
import { Features } from './sections/Features';
import { BuiltFor } from './sections/BuiltFor';
import { CallToAction } from './sections/CallToAction';

export function HomePage() {
  return (
    <>
      <Hero />
      <WhySchoolhunt />
      <HowItWorks />
      <Features />
      <BuiltFor />
      <CallToAction />
    </>
  );
}
