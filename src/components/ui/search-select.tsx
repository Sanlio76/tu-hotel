"use client";

import { useEffect, useId, useMemo, useState } from "react";

import { normalizeSearchText } from "@/lib/search-text";

import { Badge, type BadgeTone } from "./badge";

export { normalizeSearchText };

export type SearchSelectOption = {
  value: string;
  label: string;
  description?: string;
  keywords?: string;
  badge?: string | { label: string; tone?: BadgeTone };
};

export function optionMatches(option: SearchSelectOption, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystack = normalizeSearchText(
    `${option.label} ${option.description ?? ""} ${option.keywords ?? ""}`,
  );
  return haystack.includes(normalizedQuery);
}

/** Filtra opciones sin acentos ni mayúsculas (etiqueta + descripción + palabras clave). */
export function filterSearchOptions(
  options: SearchSelectOption[],
  query: string,
  limit = 50,
): SearchSelectOption[] {
  const q = normalizeSearchText(query);
  if (!q) return options.slice(0, limit);
  return options.filter((o) => optionMatches(o, q)).slice(0, limit);
}

type SearchSelectProps = {
  /** Nombre del campo oculto que viaja en el formulario (server actions sin cambios). */
  name?: string;
  id?: string;
  "aria-label"?: string;
  label?: string;
  placeholder?: string;
  options?: SearchSelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Modo remoto: búsqueda en servidor con debounce (mínimo 2 caracteres). */
  onSearch?: (query: string) => Promise<SearchSelectOption[]>;
  minChars?: number;
  debounceMs?: number;
  maxResults?: number;
  emptyLabel?: string;
  allowEmpty?: boolean;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  /** Clases del input de texto (por defecto, el estilo estándar de campos). */
  inputClassName?: string;
};

/**
 * Combobox accesible con filtro local o remoto. Mantiene un input oculto con
 * el valor elegido para que los formularios actuales sigan funcionando.
 */
export function SearchSelect({
  name,
  id,
  "aria-label": ariaLabel,
  label,
  placeholder = "Buscar…",
  options = [],
  value,
  defaultValue = "",
  onValueChange,
  onSearch,
  minChars = 2,
  debounceMs = 250,
  maxResults = 50,
  emptyLabel = "Ninguno",
  allowEmpty = false,
  required = false,
  disabled = false,
  className = "",
  inputClassName,
}: SearchSelectProps) {
  const reactId = useId().replace(/:/g, "");
  const inputId = id ?? `search-select-${reactId}`;
  const listId = `${inputId}-listbox`;

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const selectedValue = isControlled ? value : internalValue;

  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [remoteOptions, setRemoteOptions] = useState<SearchSelectOption[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const sourceOptions = useMemo(
    () =>
      onSearch
        ? normalizeSearchText(filterText).length >= minChars
          ? remoteOptions
          : []
        : options,
    [onSearch, options, remoteOptions, filterText, minChars],
  );
  const selectedOption = sourceOptions.find((o) => o.value === selectedValue);
  const normalizedFilter = normalizeSearchText(filterText);
  const filtered = useMemo(
    () => filterSearchOptions(sourceOptions, filterText, maxResults),
    [sourceOptions, filterText, maxResults],
  );
  const showEmptyOption =
    allowEmpty &&
    (normalizedFilter === "" || normalizeSearchText(emptyLabel).includes(normalizedFilter));
  const visibleOptions: SearchSelectOption[] = [
    ...(showEmptyOption
      ? [{ value: "", label: emptyLabel } satisfies SearchSelectOption]
      : []),
    ...filtered,
  ];
  const clampedActive = Math.min(activeIndex, Math.max(0, visibleOptions.length - 1));

  // Búsqueda remota con debounce.
  useEffect(() => {
    if (!open || !onSearch) return;
    if (normalizeSearchText(filterText).length < minChars) {
      return;
    }
    const timer = setTimeout(async () => {
      setRemoteLoading(true);
      try {
        const results = await onSearch(filterText.trim());
        setRemoteOptions(results.slice(0, maxResults));
      } catch {
        setRemoteOptions([]);
      } finally {
        setRemoteLoading(false);
      }
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [open, filterText, onSearch, minChars, debounceMs, maxResults]);

  function choose(option: SearchSelectOption) {
    if (!isControlled) setInternalValue(option.value);
    onValueChange?.(option.value);
    setOpen(false);
    setFilterText("");
    document.getElementById(inputId)?.focus();
  }

  function clearSelection() {
    if (!isControlled) setInternalValue("");
    onValueChange?.("");
    setFilterText("");
    document.getElementById(inputId)?.focus();
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, visibleOptions.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      const option = visibleOptions[clampedActive];
      if (open && option) {
        e.preventDefault();
        choose(option);
      }
    } else if (e.key === "Escape") {
      // Con la lista abierta, Esc solo la cierra (no cierra el panel que la contiene).
      if (open) e.preventDefault();
      setOpen(false);
    }
  }

  const shownText = open ? filterText : (selectedOption?.label ?? "");

  return (
    <div className={`relative ${className}`}>
      {label && (
        <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-stone-600">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && visibleOptions[clampedActive]
              ? `${inputId}-option-${clampedActive}`
              : undefined
          }
          aria-label={ariaLabel ?? label}
          placeholder={open ? placeholder : (selectedOption?.label ?? placeholder)}
          value={shownText}
          disabled={disabled}
          autoComplete="off"
          onFocus={() => {
            setOpen(true);
            setFilterText("");
            setActiveIndex(0);
          }}
          onChange={(e) => {
            setFilterText(e.target.value);
            setActiveIndex(0);
            setOpen(true);
            if (selectedValue && !isControlled) setInternalValue("");
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onInputKeyDown}
          className={
            inputClassName ??
            "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 pr-8 text-base text-stone-900 outline-none focus:border-stone-900 disabled:bg-stone-100 sm:text-sm"
          }
        />
        {selectedValue && allowEmpty && !disabled && (
          <button
            type="button"
            aria-label="Limpiar selección"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clearSelection}
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            ×
          </button>
        )}
      </div>

      {name && <input type="hidden" name={name} value={selectedValue} required={required} />}

      {open && !disabled && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel ?? label ?? "Opciones"}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-sm py-1 shadow-lg"
        >
          {onSearch && remoteLoading ? (
            <li className="px-3 py-2.5 text-sm text-stone-500">Buscando…</li>
          ) : visibleOptions.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-stone-500">
              {onSearch && normalizedFilter.length < minChars
                ? `Escribí al menos ${minChars} caracteres para buscar.`
                : "Sin coincidencias."}
            </li>
          ) : (
            visibleOptions.map((option, index) => {
              const active = index === clampedActive;
              const badge =
                typeof option.badge === "string"
                  ? { label: option.badge, tone: "warning" as BadgeTone }
                  : option.badge;
              return (
                <li
                  key={option.value || "__empty__"}
                  id={`${inputId}-option-${index}`}
                  role="option"
                  aria-selected={option.value === selectedValue}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(option);
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm ${
                      active ? "bg-brand-50 text-brand-900" : "text-stone-700"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{option.label}</span>
                      {option.description && (
                        <span className="block truncate text-xs text-stone-500">
                          {option.description}
                        </span>
                      )}
                    </span>
                    {badge && <Badge tone={badge.tone ?? "warning"}>{badge.label}</Badge>}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
