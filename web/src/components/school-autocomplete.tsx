"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./onboarding-autocomplete.module.css";

export type SchoolSuggestion = {
  slug: string;
  name: string;
  level?: string;
  planningArea?: string;
  postalCode?: string;
};

function parseSchools(payload: unknown): SchoolSuggestion[] {
  if (!payload || typeof payload !== "object") return [];
  const rawSchools = (payload as { data?: unknown }).data;
  if (!Array.isArray(rawSchools)) return [];
  return rawSchools.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const school = item as Record<string, unknown>;
    if (typeof school.slug !== "string" || typeof school.name !== "string") return [];
    return [{
      slug: school.slug,
      name: school.name,
      level: typeof school.level === "string" ? school.level : undefined,
      planningArea: typeof school.planningArea === "string" ? school.planningArea : undefined,
      postalCode: typeof school.postalCode === "string" ? school.postalCode : undefined,
    }];
  }).slice(0, 8);
}

export function SchoolAutocomplete({ id, value, placeholder, onChange, onSelect, onInput, allowedLevels }: {
  id: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSelect: (school: SchoolSuggestion) => void;
  onInput?: () => void;
  allowedLevels?: readonly string[];
}) {
  const [suggestions, setSuggestions] = useState<SchoolSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const requestRef = useRef<AbortController | null>(null);
  const focusedRef = useRef(false);
  const selectedValueRef = useRef<string | null>(null);

  useEffect(() => {
    const query = value.trim();
    requestRef.current?.abort();
    if (query.length < 2 || selectedValueRef.current === value) {
      return;
    }
    const timer = setTimeout(async () => {
      const controller = new AbortController();
      requestRef.current = controller;
      try {
        const response = await fetch(`/api/schools?q=${encodeURIComponent(query)}&limit=8`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("school search failed");
        const payload: unknown = await response.json();
        if (controller.signal.aborted) return;
        const nextSchools = parseSchools(payload).filter((school) => !allowedLevels || (school.level && allowedLevels.includes(school.level)));
        setSuggestions(nextSchools);
        setActiveIndex(-1);
        setOpen(focusedRef.current && nextSchools.length > 0);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setSuggestions([]);
          setOpen(false);
        }
      }
    }, 240);
    return () => { clearTimeout(timer); requestRef.current?.abort(); };
  }, [value, allowedLevels]);

  function choose(school: SchoolSuggestion) {
    selectedValueRef.current = school.name;
    requestRef.current?.abort();
    onSelect(school);
    setOpen(false);
    setSuggestions([]);
    setActiveIndex(-1);
  }

  return <div className={styles.autocomplete}>
    <input
      id={id}
      value={value}
      placeholder={placeholder}
      autoComplete="off"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={`${id}-suggestions`}
      aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
      onFocus={() => { focusedRef.current = true; if (suggestions.length) setOpen(true); }}
      onBlur={() => { focusedRef.current = false; setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { setOpen(false); requestRef.current?.abort(); }
        if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestions.length) {
          event.preventDefault(); setOpen(true);
          setActiveIndex((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
        }
        if (event.key === "Enter" && open && activeIndex >= 0 && suggestions[activeIndex]) { event.preventDefault(); choose(suggestions[activeIndex]); }
      }}
      onChange={(event) => {
        const nextValue = event.target.value;
        selectedValueRef.current = null;
        onChange(nextValue);
        if (nextValue.trim().length < 2) {
          setSuggestions([]);
          setOpen(false);
        }
        onInput?.();
      }}
    />
    {open && <ul id={`${id}-suggestions`} className={styles.suggestionList} role="listbox">
      {suggestions.map((school, index) => <li key={school.slug}>
        <button id={`${id}-option-${index}`} type="button" role="option" aria-selected={activeIndex === index} className={styles.suggestionButton} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(school)}>
          <strong>{school.name}</strong>
          <span>{[school.level, school.planningArea, school.postalCode].filter(Boolean).join(" · ")}</span>
        </button>
      </li>)}
    </ul>}
  </div>;
}
