/** Neon wordmark (design/brand/neon-logo.svg): the "o" is an atom with a yellow electron. */
export function Logo({ label = 'Neon' }: { label?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 13 140 40"
      width="98"
      height="28"
      role="img"
      aria-label={label}
      style={{ color: 'currentColor' }}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 46V22M8 32Q8 22 18 22Q28 22 28 32V46" />
        <path transform="translate(5 0)" d="M34 34H58A12 12 0 1 0 54.5 42.5" />
        <circle cx="89" cy="34" r="12" />
        <path d="M112 46V22M112 32Q112 22 122 22Q132 22 132 32V46" />
      </g>
      <circle cx="98.3" cy="26.2" r="4.6" fill="#F6B94C" stroke="#fff" strokeWidth="1.6" />
    </svg>
  );
}
