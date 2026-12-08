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
export const GearIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" {...base}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);
export const XIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" {...base}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const SignOutIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" {...base}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  </svg>
);
export const LockIcon = ({ bold = false }: { bold?: boolean }) => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" {...base} strokeWidth={bold ? 2.4 : 1.6}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);
export const KeyboardIcon = () => (
  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" {...base}>
    <rect x="2.5" y="6" width="19" height="12" rx="2.5" /><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9" />
  </svg>
);
export const SpeakerIcon = ({ muted = false }: { muted?: boolean }) => (
  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" {...base}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19z" />
    {muted ? <path d="m16 9.5 5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />}
  </svg>
);
export const SlowIcon = () => (
  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" {...base}>
    <path d="M3 8c3 0 3 2 6 2s3-2 6-2 3 2 6 2M3 15c3 0 3 2 6 2s3-2 6-2 3 2 6 2" />
  </svg>
);
export const ExpandIcon = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" {...base}>
    <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
  </svg>
);
export const UpIcon = () => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" {...base}><path d="M12 19V5M6 11l6-6 6 6" /></svg>
);
export const DoneListIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" {...base}>
    <path d="M3 6.5l2 2 3.5-4M3 15.5l2 2 3.5-4M12 7h9M12 16h9" />
  </svg>
);
