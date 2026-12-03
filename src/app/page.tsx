import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import Features from "@/components/Features";
import Calculator from "@/components/Calculator";
import FAQ from "@/components/FAQ";
import RequestAccess from "@/components/RequestAccess";
import Footer from "@/components/Footer";
import SmoothScroll from "@/components/SmoothScroll";

export default function Home() {
  return (
    <>
      <SmoothScroll />
      <Navbar />
      <main>
        <Hero />
        <Features />
        <Calculator />
        <FAQ />
        <RequestAccess />
      </main>
      <Footer />
    </>
  );
}
