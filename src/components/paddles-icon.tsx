/** Two crossed table tennis paddles, drawn like lucide's outline icons (which have none). Decorative. */
export function PaddlesIcon({ className }: { className?: string }) {
  const paddle = (
    <>
      <path d="M8.4 9.6A4.9 4.9 0 1 1 15.6 9.6Z" />
      <path d="M12 10.5V22" strokeWidth="3" />
    </>
  );
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Scaled down a little so the blades stay inside the box. */}
      <g transform="translate(0.8 1.2) scale(0.93)">
        <g transform="rotate(-43 12 15.5)">{paddle}</g>
        <g transform="rotate(43 12 15.5)">{paddle}</g>
      </g>
    </svg>
  );
}
