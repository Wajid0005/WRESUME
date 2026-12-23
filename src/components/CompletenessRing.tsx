interface CompletenessRingProps {
  percentage: number;
  size?: number;
}

export function CompletenessRing({
  percentage,
  size = 108,
}: CompletenessRingProps) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percentage));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 104 104"
      role="img"
      aria-label={`Profile ${clamped} percent complete`}
      className="shrink-0"
    >
      <circle
        cx="52"
        cy="52"
        r={radius}
        fill="none"
        stroke="#E4E0D7"
        strokeWidth="4"
      />
      {clamped > 0 ? (
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="#1C1C1E"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 52 52)"
        />
      ) : null}
      <text
        x="52"
        y="59"
        textAnchor="middle"
        fontSize="22"
        fontWeight="600"
        fill="#1C1C1E"
        className="font-heading"
      >
        {clamped}%
      </text>
    </svg>
  );
}
