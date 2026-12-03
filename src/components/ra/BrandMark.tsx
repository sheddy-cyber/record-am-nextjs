// The Record Am logo, as in the phone app: an open ledger book with ruled
// white pages and a marigold ribbon, on the petrol-teal tile.
import { useId } from "react";

export default function BrandMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  const mask = `ra-pages-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 ${className}`} role="img" aria-label="Record Am">
      <rect width="100" height="100" rx="24" fill="#005F73" />
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="white" />
          <path d="M50 35 V74" stroke="black" strokeWidth="3" />
          <path d="M28 43 H42 M28 52 H42 M28 61 H38 M58 52 H72 M58 61 H68" stroke="black" strokeWidth="4.2" strokeLinecap="round" />
        </mask>
      </defs>
      <g transform="translate(50 49) scale(1.08) translate(-50 -49)">
        <path
          d="M50 34 C42 28 31 28 21 31 V72 C31 69 42 69 50 75 C58 69 69 69 79 72 V31 C69 28 58 28 50 34 Z"
          fill="#FFFFFF"
          mask={`url(#${mask})`}
        />
        <path d="M60 22 H70 V44 L65 39.5 L60 44 Z" fill="#EE9B00" />
      </g>
    </svg>
  );
}
