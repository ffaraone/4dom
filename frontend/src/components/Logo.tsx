/** The 4dom mark (a tile, as the favicon) and the name. */
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <span className="flex items-center gap-2">
      <svg
        viewBox="0 0 64 32"
        className={big ? "h-7 w-14" : "h-5 w-10"}
        aria-hidden="true"
        focusable="false"
      >
        <rect
          x="1"
          y="1"
          width="62"
          height="30"
          rx="5"
          fill="#f6f1e4"
          stroke="#8a7d66"
          strokeWidth="2"
        />
        <line x1="32" y1="4" x2="32" y2="28" stroke="#8a7d66" strokeWidth="2" />
        <circle cx="16" cy="16" r="3.5" fill="#1d1b19" />
        <circle cx="40" cy="9" r="3.5" fill="#1d1b19" />
        <circle cx="56" cy="23" r="3.5" fill="#1d1b19" />
        <circle cx="48" cy="16" r="3.5" fill="#1d1b19" />
      </svg>
      <span
        className={
          big
            ? "text-display-xs font-bold tracking-tight text-primary"
            : "text-lg font-bold tracking-tight text-primary"
        }
      >
        4dom
      </span>
    </span>
  );
}
