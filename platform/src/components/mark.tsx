export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path
        fill="currentColor"
        d="M5 26V13h3.2V26H5Zm18.8 0V13H27v13h-3.2ZM4 13.2 16 5l12 8.2V16H4v-2.8Z"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        d="M12.2 26V17.2h7.6V26"
      />
    </svg>
  )
}
