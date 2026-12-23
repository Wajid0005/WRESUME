interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 120, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 140"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M92 22 C132 40 132 110 78 122 C28 130 8 82 26 50 C38 28 60 18 80 20"
        fill="none"
        stroke="#1C1C1E"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <circle cx="108" cy="30" r="8" fill="#B7341F" />
    </svg>
  );
}
