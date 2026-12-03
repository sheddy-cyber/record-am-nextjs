// A shopkeeper at the counter recording a sale on their phone: shelves of
// goods behind, the open ledger (the Record Am mark) on the counter and the
// sale confirmed on the phone. Drawn in the app's Deep Water palette; the
// backdrop follows light/dark, the drawing keeps its own colours.
const C = {
  ink: "#001219",
  petrol: "#005F73",
  teal: "#0A9396",
  mint: "#94D2BD",
  sand: "#E9D8A6",
  marigold: "#EE9B00",
  amber: "#CA6702",
  rust: "#BB3E03",
  red: "#AE2012",
  skin: "#8D5524",
  skinDeep: "#6E3F17",
};

export default function ShopIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 480 360"
      className={`w-full h-auto ${className}`}
      role="img"
      aria-label="Illustration: a shopkeeper behind the counter records a sale on their phone, with shelves of goods behind and an open record book on the counter"
    >
      <defs>
        <clipPath id="ra-shop-frame">
          <rect width="480" height="360" rx="24" />
        </clipPath>
      </defs>
      <g clipPath="url(#ra-shop-frame)">
        <rect width="480" height="360" fill="var(--ra-paper-deep)" />

        {/* Shop sign */}
        <rect x="150" y="18" width="180" height="34" rx="11" fill={C.petrol} />
        <path d="M172 31.5c-2.4-1.8-5.6-1.8-8.6-.9V44c3-.9 6.2-.9 8.6.9 2.4-1.8 5.6-1.8 8.6-.9V30.6c-3-.9-6.2-.9-8.6.9z" fill="#fff" />
        <path d="M175.5 27.5h3v7l-1.5-1.4-1.5 1.4z" fill={C.marigold} />
        <text x="190" y="40.5" fill="#fff" fontSize="14" fontWeight="600" letterSpacing="-0.2" fontFamily="var(--font-geist-sans), system-ui, sans-serif">
          Ada&apos;s Provisions
        </text>
        <path d="M200 18V6M280 18V6" stroke="var(--ra-line-strong)" strokeWidth="2" />

        {/* Top shelf */}
        <rect x="32" y="102" width="416" height="7" rx="3.5" fill="var(--ra-line-strong)" />
        <rect x="46" y="70" width="36" height="32" rx="5" fill={C.petrol} />
        <rect x="52" y="78" width="24" height="5" rx="2.5" fill={C.mint} />
        <rect x="86" y="77" width="30" height="25" rx="5" fill={C.teal} />
        <rect x="92" y="84" width="18" height="4" rx="2" fill="#fff" opacity="0.7" />
        <rect x="124" y="74" width="20" height="28" rx="7" fill={C.marigold} />
        <rect x="123" y="69" width="22" height="7" rx="2.5" fill={C.amber} />
        <rect x="148" y="74" width="20" height="28" rx="7" fill={C.marigold} />
        <rect x="147" y="69" width="22" height="7" rx="2.5" fill={C.amber} />
        <rect x="312" y="80" width="19" height="22" rx="4" fill={C.red} />
        <rect x="312" y="87" width="19" height="5" fill="#fff" opacity="0.55" />
        <rect x="334" y="80" width="19" height="22" rx="4" fill={C.rust} />
        <rect x="334" y="87" width="19" height="5" fill="#fff" opacity="0.55" />
        <rect x="356" y="80" width="19" height="22" rx="4" fill={C.red} />
        <rect x="356" y="87" width="19" height="5" fill="#fff" opacity="0.55" />
        <Bottle x={384} color={C.teal} />
        <Bottle x={404} color={C.petrol} />
        <Bottle x={424} color={C.mint} />

        {/* Middle shelf */}
        <rect x="32" y="176" width="416" height="7" rx="3.5" fill="var(--ra-line-strong)" />
        <Bag x={44} />
        <Bag x={88} />
        <rect x="132" y="146" width="34" height="30" rx="5" fill={C.mint} />
        <rect x="132" y="156" width="34" height="5" fill={C.teal} />
        <rect x="318" y="146" width="34" height="30" rx="5" fill={C.mint} />
        <rect x="318" y="156" width="34" height="5" fill={C.teal} />
        <rect x="356" y="152" width="28" height="24" rx="5" fill={C.sand} />
        <rect x="362" y="159" width="16" height="4" rx="2" fill={C.amber} />
        <rect x="388" y="140" width="22" height="36" rx="8" fill={C.marigold} />
        <rect x="387" y="135" width="24" height="7" rx="2.5" fill={C.amber} />
        <rect x="414" y="146" width="22" height="30" rx="8" fill={C.teal} />
        <rect x="413" y="141" width="24" height="7" rx="2.5" fill={C.petrol} />

        {/* Shopkeeper */}
        <path d="M178 262c0-44 22-64 62-64s62 20 62 64z" fill={C.teal} />
        <path d="M226 199l14 18 14-18" fill={C.mint} />
        <rect x="231" y="176" width="18" height="26" rx="7" fill={C.skinDeep} />
        <circle cx="209" cy="157" r="6.5" fill={C.skin} />
        <circle cx="271" cy="157" r="6.5" fill={C.skin} />
        <circle cx="240" cy="155" r="31" fill={C.skin} />
        <path d="M207 150c0-34 66-34 66 0-10-11-56-11-66 0z" fill={C.marigold} />
        <path d="M209 148c9-6 53-6 62 0" stroke={C.amber} strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="270" cy="128" r="7" fill={C.marigold} />
        <circle cx="229" cy="158" r="2.8" fill={C.ink} />
        <circle cx="251" cy="158" r="2.8" fill={C.ink} />
        <path d="M230 169q10 8 20 0" stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        {/* Arm resting on the counter */}
        <path d="M192 218c-8 14-8 26 4 34" stroke={C.teal} strokeWidth="17" fill="none" strokeLinecap="round" />
        <circle cx="203" cy="254" r="9" fill={C.skin} />
        {/* Arm holding the phone */}
        <path d="M290 214c14 10 12 26-4 28" stroke={C.teal} strokeWidth="17" fill="none" strokeLinecap="round" />
        <g transform="rotate(-10 276 214)">
          <rect x="262" y="188" width="28" height="48" rx="6" fill={C.ink} />
          <rect x="265" y="193" width="22" height="38" rx="3.5" fill="#fff" />
          <rect x="268" y="197" width="12" height="3" rx="1.5" fill={C.petrol} />
          <rect x="268" y="203" width="16" height="6" rx="2" fill={C.ink} />
          <rect x="268" y="212" width="7" height="7" rx="2" fill={C.ink} />
          <rect x="277" y="212" width="7" height="7" rx="2" fill="var(--ra-line-strong)" />
          <rect x="268" y="222" width="16" height="3" rx="1.5" fill="var(--ra-line-strong)" />
        </g>
        <circle cx="281" cy="236" r="9" fill={C.skin} />

        {/* Sale saved, on the phone */}
        <rect x="322" y="200" width="134" height="58" rx="15" fill={C.ink} opacity="0.08" />
        <rect x="318" y="195" width="134" height="58" rx="15" fill="#fff" />
        <path d="M318 226l-12 8 15-1" fill="#fff" />
        <circle cx="340" cy="224" r="11" fill={C.teal} />
        <path d="M335 224.5l3.5 3.4 6.5-7" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <text x="358" y="219" fill={C.ink} fontSize="12.5" fontWeight="600" fontFamily="var(--font-geist-sans), system-ui, sans-serif">
          Sale saved
        </text>
        <text x="358" y="236" fill="#546b74" fontSize="11" fontFamily="var(--font-geist-sans), system-ui, sans-serif">
          ₦6,000 · Cash
        </text>
        <Spark x={312} y={176} r={6} />
        <Spark x={462} y={186} r={4.5} />

        {/* Counter */}
        <rect x="14" y="252" width="452" height="16" rx="8" fill={C.mint} />
        <rect x="26" y="266" width="428" height="110" fill={C.petrol} />
        <rect x="56" y="292" width="368" height="5" rx="2.5" fill={C.teal} opacity="0.7" />
        <rect x="56" y="312" width="368" height="5" rx="2.5" fill={C.teal} opacity="0.45" />

        {/* The open record book on the counter (the Record Am mark) */}
        <path
          d="M118 240c-13-8-31-8-46-4v18c15-4 33-4 46 4 13-8 31-8 46-4v-18c-15-4-33-4-46 4z"
          fill="#fff"
          stroke="var(--ra-line-strong)"
          strokeWidth="1.5"
        />
        <path d="M118 240v18" stroke="var(--ra-line-strong)" strokeWidth="1.5" />
        <path d="M80 243h28M80 249h22M128 249h28M128 243h22" stroke={C.mint} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M146 228h8v15l-4-3.6-4 3.6z" fill={C.marigold} />

        {/* Cash on the counter */}
        <rect x="352" y="244" width="54" height="10" rx="2.5" fill={C.mint} transform="rotate(-4 379 249)" />
        <rect x="356" y="238" width="54" height="10" rx="2.5" fill={C.sand} transform="rotate(3 383 243)" />
        <circle cx="383" cy="243" r="3" fill={C.amber} transform="rotate(3 383 243)" />
      </g>
    </svg>
  );
}

function Bottle({ x, color }: { x: number; color: string }) {
  return (
    <g>
      <rect x={x + 4} y={60} width={7} height={10} rx={2} fill={color} />
      <rect x={x} y={68} width={15} height={34} rx={6} fill={color} />
      <rect x={x + 3} y={80} width={9} height={8} rx={2} fill="#fff" opacity={0.6} />
    </g>
  );
}

function Bag({ x }: { x: number }) {
  return (
    <g>
      <path d={`M${x} 176c-2-14 0-26 6-32h28c6 6 8 18 6 32z`} fill={C.sand} />
      <path d={`M${x + 6} 144l3-6h22l3 6`} fill={C.sand} stroke={C.amber} strokeWidth="1.5" />
      <rect x={x + 6} y={156} width={28} height={6} rx={2} fill={C.amber} />
    </g>
  );
}

function Spark({ x, y, r }: { x: number; y: number; r: number }) {
  return <path d={`M${x} ${y - r}q1 ${r - 1} ${r} ${r}q${-(r - 1)} 1 ${-r} ${r}q-1 ${-(r - 1)} ${-r} ${-r}q${r - 1} -1 ${r} ${-r}z`} fill={C.marigold} />;
}
