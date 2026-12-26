/**
 * Iconos de línea propios del editor del sitio (Fase 1): trazo de 1,8 sobre
 * grilla de 24 × 24, puntas redondeadas y `currentColor`. Reemplazan a los
 * emojis/caracteres como iconos en todo el marco del editor. Sin librería.
 */

export type SiteIconName =
  | "select"
  | "hand"
  | "text"
  | "image"
  | "rect"
  | "ellipse"
  | "line"
  | "pen"
  | "grid"
  | "plus"
  | "layers"
  | "pages"
  | "style"
  | "sparkles"
  | "undo"
  | "redo"
  | "lock"
  | "unlock"
  | "chain"
  | "carousel"
  | "video"
  | "calendar"
  | "button"
  | "chevronDown"
  | "chevronUp"
  | "copy"
  | "eye"
  | "eyeOff"
  | "home"
  | "swapH"
  | "swapV"
  | "arrowLeft"
  | "arrowRight"
  | "arrowUp"
  | "arrowDown"
  | "arrowUpRight"
  | "close"
  | "rotate"
  | "pencil"
  | "grip"
  | "bringFront"
  | "sendBack"
  | "trash"
  | "group"
  | "ungroup";

const PATHS: Record<SiteIconName, React.ReactNode> = {
  select: <path d="M5 3l14 6.5-6 1.8L11.5 17z" />,
  hand: (
    <path d="M8 12V6.8a1.4 1.4 0 0 1 2.8 0V11m0-5.2a1.4 1.4 0 0 1 2.8 0V11m0-4.8a1.4 1.4 0 0 1 2.8 0V12m0-3.4a1.4 1.4 0 0 1 2.8 0v5.8a7 7 0 0 1-7 7h-.8a7 7 0 0 1-6.8-5L3.1 13.7a1.5 1.5 0 0 1 2.6-1.4L8 15.5" />
  ),
  text: <path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M3 17l5-4 4 3 3-2 6 4" />
    </>
  ),
  rect: <rect x="4" y="6" width="16" height="12" rx="1" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  line: <path d="M5 19L19 5" />,
  pen: (
    <>
      <path d="M12 3l4.5 7.5L12 21l-4.5-10.5z" />
      <circle cx="12" cy="11" r="1.4" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M9.3 4v16M14.6 4v16M4 9.3h16M4 14.6h16" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  layers: (
    <>
      <path d="M12 3l9 5-9 5-9-5z" />
      <path d="M3 13l9 5 9-5" />
    </>
  ),
  pages: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 12h6M9 16h6" />
    </>
  ),
  style: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
    </>
  ),
  sparkles: (
    <path d="M12 3l1.7 5.8L19.5 10.5l-5.8 1.7L12 18l-1.7-5.8L4.5 10.5l5.8-1.7z" />
  ),
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 7.7-1.3" />
    </>
  ),
  chain: (
    <>
      <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 1 0-6-6L11.5 6.5" />
      <path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 1 0 6 6l1.5-1.5" />
    </>
  ),
  carousel: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 12h18" />
      <circle cx="8" cy="15" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="15" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="16" cy="15" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M10 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="6" width="16" height="14" rx="2" />
      <path d="M4 11h16M8 3v4M16 3v4" />
    </>
  ),
  button: (
    <>
      <rect x="4" y="8" width="16" height="8" rx="4" />
      <path d="M8.5 12h7" />
    </>
  ),
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  copy: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M10.7 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17.6 17.6 0 0 1-2.5 2.9M6.6 6.9A16.9 16.9 0 0 0 2 12s3.5 6 10 6c1.5 0 2.9-.4 4.1-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M3 3l18 18" />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </>
  ),
  swapH: (
    <>
      <path d="M4 7h13M13 3l4 4-4 4M20 17H7M11 13l-4 4 4 4" />
    </>
  ),
  swapV: (
    <>
      <path d="M7 4v13M4 13l3 3 3-3M17 20V7M14 11l3-3 3 3" />
    </>
  ),
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  arrowUpRight: <path d="M7 17L17 7M8 7h9v9" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  rotate: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 3v5h-5" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  bringFront: (
    <>
      <rect x="3" y="3" width="13" height="13" rx="1" />
      <path d="M8 21h13V8" />
    </>
  ),
  sendBack: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="1" />
      <path d="M16 3H3v13" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </>
  ),
  group: (
    <>
      <rect x="3" y="3" width="11" height="11" rx="1" />
      <rect x="10" y="10" width="11" height="11" rx="1" />
    </>
  ),
  ungroup: (
    <>
      <rect x="2.5" y="2.5" width="8" height="8" rx="1" />
      <rect x="13.5" y="13.5" width="8" height="8" rx="1" />
    </>
  ),
};

export function SiteIcon({
  name,
  className = "h-5 w-5",
}: {
  name: SiteIconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
