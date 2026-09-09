"use client";

import { useState, useEffect } from "react";

export default function TypewriterHeadline() {
  const line1Text = "Sales, stock, expenses?";
  const line2Text = "Record am!";

  // Start with empty for typewriter on client, but SSR renders full text
  const [mounted, setMounted] = useState(false);
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [currentStage, setCurrentStage] = useState<"typing1" | "pause" | "typing2" | "done">("typing1");
  const [cursorVisible, setCursorVisible] = useState(true);

  useEffect(() => {
    setMounted(true);
    let l1Index = 0;
    let l2Index = 0;
    let timeout: NodeJS.Timeout;

    function typeL1() {
      if (l1Index < line1Text.length) {
        l1Index++;
        setLine1(line1Text.slice(0, l1Index));
        timeout = setTimeout(typeL1, 40 + Math.random() * 20); // subtle human variance
      } else {
        setCurrentStage("pause");
        timeout = setTimeout(typeL2, 320); // natural pause before punchline
      }
    }

    function typeL2() {
      setCurrentStage("typing2");
      if (l2Index < line2Text.length) {
        l2Index++;
        setLine2(line2Text.slice(0, l2Index));
        timeout = setTimeout(typeL2, 50 + Math.random() * 25);
      } else {
        setCurrentStage("done");
        timeout = setTimeout(() => setCursorVisible(false), 1800);
      }
    }

    timeout = setTimeout(typeL1, 200);

    return () => clearTimeout(timeout);
  }, []);

  // SSR or before mount fallback
  if (!mounted) {
    return (
      <h1 className="text-[44px] sm:text-[56px] lg:text-[68px] font-black text-ink leading-[1.02] tracking-tight mb-6">
        Sales, stock, expenses? <br />
        <span className="text-accent underline decoration-[#ff6b35]/30 underline-offset-8">
          Record am!
        </span>
      </h1>
    );
  }

  return (
    <h1 className="text-[44px] sm:text-[56px] lg:text-[68px] font-black text-ink leading-[1.02] tracking-tight mb-6">
      <span>
        {line1}
        {currentStage === "typing1" && cursorVisible && (
          <span className="inline-block w-[3px] h-[0.8em] bg-ink ml-1 align-baseline animate-pulse" />
        )}
      </span>
      <br />
      <span className="text-accent relative inline-block">
        <span
          className={`transition-all duration-700 ${
            currentStage === "done" ? "underline decoration-[#ff6b35]/35 underline-offset-8" : ""
          }`}
        >
          {line2}
        </span>
        {(currentStage === "pause" || currentStage === "typing2" || (currentStage === "done" && cursorVisible)) && (
          <span className="inline-block w-[3px] h-[0.8em] bg-accent ml-1 align-baseline animate-pulse" />
        )}
      </span>
    </h1>
  );
}
