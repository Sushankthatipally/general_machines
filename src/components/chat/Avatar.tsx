/** The Plotline mark (same drawing as the app icon), used as the assistant's avatar. */
export function AssistantAvatar({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="shrink-0 text-primary">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path
        d="M7 24l5-2.5 13 2.5-5 2.5z"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="1.6"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <path
        d="M12 21V12h4v-4h4v14.5"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
