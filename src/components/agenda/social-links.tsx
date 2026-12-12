const ICONS: Record<string, { label: string; path: React.ReactNode }> = {
  instagram: {
    label: "Instagram",
    path: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
      </>
    ),
  },
  facebook: {
    label: "Facebook",
    path: <path d="M15 4h-2.5A3.5 3.5 0 0 0 9 7.5V10H6.5v3H9v7h3.5v-7h2.6l.5-3h-3.1V7.8c0-.5.4-.8.9-.8H15z" />,
  },
  tiktok: {
    label: "TikTok",
    path: (
      <path d="M14 4v9.5a3.75 3.75 0 1 1-3-3.7M14 4c.2 2.3 1.7 3.8 4 4" />
    ),
  },
  web: {
    label: "Web",
    path: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </>
    ),
  },
  whatsapp: {
    label: "WhatsApp",
    path: (
      <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm3.3 12.3c-.2.5-1 1-1.4 1-.4.1-.9.2-3-.6-2.5-1-4.1-3.6-4.2-3.8-.1-.2-1.1-1.4-1.1-2.7 0-1.3.7-1.9.9-2.2.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.4l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.5.3.2.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.1.5.2.6.4 0 .1 0 .7-.4 1.2Z" />
    ),
  },
};

/** Íconos de redes del evento (enlaces externos seguros). */
export function SocialLinks({ links }: { links: Record<string, string> }) {
  const entries = Object.entries(links).filter(
    ([key, url]) => !key.endsWith("_label") && /^https?:\/\//i.test(url),
  );
  if (entries.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-2">
      {entries.map(([key, url]) => {
        const base = key.replace(/^other_\d+$/, "other");
        const icon = ICONS[base] ?? ICONS.web;
        const label = links[`${key}_label`] ?? icon.label;
        return (
          <li key={key}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 transition-colors hover:text-stone-900"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {icon.path}
              </svg>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
