import { Navbar } from "@/components/layout/Navbar";
import { Footer, FinalCTA } from "@/components/layout/Footer";
import { Hero } from "@/components/hero/Hero";
import { AppSection } from "@/components/app/AppSection";
import { PrivacyVisualization } from "@/components/sections/PrivacyVisualization";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Trust } from "@/components/sections/Trust";
import { Marquee } from "@/components/sections/Marquee";
import { Tools } from "@/components/sections/Tools";
import { Quantum } from "@/components/sections/Quantum";

export default function Home() {
  return (
    <>
      <Navbar />
      <main id="main">
        <Hero />
        <Marquee />
        <Quantum />
        <AppSection />
        <Tools />
        <PrivacyVisualization />
        <HowItWorks />
        <Trust />
        <FinalCTA />
      </main>
      <Footer />
    </>
  );
}
