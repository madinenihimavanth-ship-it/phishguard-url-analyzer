export default function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16 2.5 5 6.5v8.2c0 6.6 4.5 12.3 11 14.8 6.5-2.5 11-8.2 11-14.8V6.5L16 2.5Z"
        fill="#2563eb"
      />
      <path
        d="m11 16.2 3.4 3.4L21.2 12"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
