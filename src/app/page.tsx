import { geist } from "./fonts";
import LandingNav from "@/components/landing/LandingNav";
import { Faq, Features, Footer, Hero, Offline, WebApp } from "@/components/landing/Sections";
import RequestAccess from "@/components/RequestAccess";

export default function Home() {
  return (
    <div className={`${geist.variable} ra-app ra-landing`}>
      <LandingNav />
      <main>
        <Hero />
        <Features />
        <Offline />
        <WebApp />
        <Faq />
        <RequestAccess />
      </main>
      <Footer />
    </div>
  );
}
