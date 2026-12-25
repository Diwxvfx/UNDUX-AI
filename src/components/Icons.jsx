const stroke = {
  width: 16,
  height: 16,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "square",
  strokeLinejoin: "miter",
  "aria-hidden": "true",
  focusable: "false",
};

export function ArrowRightIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M2.5 8h10M8.5 4l4 4-4 4" />
    </svg>
  );
}

export function RefreshIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.6-3.7" />
      <path d="M13 2.5v3.2h-3.2" />
    </svg>
  );
}

export function StopIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <rect x="4" y="4" width="8" height="8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CopyIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" />
      <path d="M10.5 5.5V2.5h-8v8h3" />
    </svg>
  );
}

export function CheckIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M2.5 8.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

export function TrashIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4M9.3 7v4" />
    </svg>
  );
}

export function SearchIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2L14 14" />
    </svg>
  );
}

export function ImageIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" />
      <circle cx="5.6" cy="6.2" r="1.1" />
      <path d="M2.5 11.5l3.4-3 2.6 2.2 1.9-1.6 3.1 2.6" />
    </svg>
  );
}

export function XIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    </svg>
  );
}

export function EyeIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  );
}

export function EyeOffIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <path d="M2 2l12 12" />
      <path d="M6.4 3.8A6.8 6.8 0 0 1 8 3.5C12.1 3.5 14.5 8 14.5 8a12 12 0 0 1-2.1 2.7" />
      <path d="M9.6 12.2A6.8 6.8 0 0 1 8 12.5C3.9 12.5 1.5 8 1.5 8a12 12 0 0 1 2.2-2.8" />
    </svg>
  );
}

export function PlusIcon(props) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function GearIcon(props) {
  return (
    <svg {...stroke} {...props} aria-hidden="true">
      <circle cx="8" cy="8" r="2.3" />
      <path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1" />
    </svg>
  );
}
