import { Hero } from './sections/Hero';
import { OldWay } from './sections/OldWay';
import { Features } from './sections/Features';
import { BuiltFor } from './sections/BuiltFor';
import { CallToAction } from './sections/CallToAction';

export function HomePage() {
  return (
    <>
      <Hero />
      <OldWay />
      <Features />
      <BuiltFor />
      <CallToAction />
    </>
  );
}
