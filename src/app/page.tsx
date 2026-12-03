import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import Features from "@/components/Features";
import Calculator from "@/components/Calculator";
import FAQ from "@/components/FAQ";
import RequestAccess from "@/components/RequestAccess";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <>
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
