const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const BranchIcon = () => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" {...base}>
    <path d="M6 3v12" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M18 9a9 9 0 0 1-9 9" />
  </svg>
);
export const CalendarIcon = () => (
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" {...base}>
    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
);
export const InfoIcon = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" {...base}>
    <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
  </svg>
);
export const CheckIcon = () => (
  <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" {...base} stroke="#fff" strokeWidth={3}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
export const PlusIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" {...base}><path d="M12 5v14M5 12h14" /></svg>
);
export const CloseIcon = () => (
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" {...base}><path d="M18 6 6 18M6 6l12 12" /></svg>
);
export const TrashIcon = () => (
  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" {...base}>
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />
  </svg>
);
export const KeyIcon = () => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" {...base}>
    <circle cx="7.5" cy="15.5" r="4.5" /><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14 9l2 2" />
  </svg>
);
