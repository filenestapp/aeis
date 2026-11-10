"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./onboarding-autocomplete.module.css";

export type OneMapSuggestion = {
  address: string;
  postal?: string;
  latitude?: number;
  longitude?: number;
};

function parseSuggestions(payload: unknown): OneMapSuggestion[] {
  if (!payload || typeof payload !== "object") return [];
  const value = payload as { results?: unknown; data?: { results?: unknown } };
  const rawResults = Array.isArray(value.results) ? value.results : value.data && Array.isArray(value.data.results) ? value.data.results : [];
  return rawResults.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const result = item as Record<string, unknown>;
    const address = String(result.ADDRESS || result.SEARCHVAL || "").trim();
    if (!address) return [];
    const postal = String(result.POSTAL || "").trim();
    const latitude = Number(result.LATITUDE);
    const longitude = Number(result.LONGITUDE);
    return [{ address, postal: /^[0-9]{6}$/.test(postal) ? postal : undefined, latitude: Number.isFinite(latitude) ? latitude : undefined, longitude: Number.isFinite(longitude) ? longitude : undefined }];
  }).slice(0, 8);
}

export function OneMapAutocomplete({
  id,
  value,
  placeholder,
  onChange,
  onSelect,
  onInput,
}: {
  id: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSelect: (suggestion: OneMapSuggestion) => void;
  onInput?: () => void;
}) {
  const [suggestions, setSuggestions] = useState<OneMapSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const query = value.trim();
    if (requestRef.current) requestRef.current.abort();
    if (query.length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      const controller = new AbortController();
      requestRef.current = controller;
      try {
        const response = await fetch(`/api/maps/search?searchVal=${encodeURIComponent(query)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("map search failed");
        const payload: unknown = await response.json();
        const nextSuggestions = parseSuggestions(payload);
        setSuggestions(nextSuggestions);
        setOpen(nextSuggestions.length > 0);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setSuggestions([]);
          setOpen(false);
        }
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [value]);

  function choose(suggestion: OneMapSuggestion) {
    onSelect(suggestion);
    setOpen(false);
    setSuggestions([]);
  }

  function handleChange(nextValue: string) {
    onChange(nextValue);
    if (nextValue.trim().length < 2) {
      setSuggestions([]);
      setOpen(false);
    }
    onInput?.();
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
      onFocus={() => { if (suggestions.length) setOpen(true); }}
      onBlur={() => {
        blurTimerRef.current = setTimeout(() => setOpen(false), 120);
      }}
      onChange={(event) => handleChange(event.target.value)}
    />
    {open && <ul id={`${id}-suggestions`} className={styles.suggestionList} role="listbox">
      {suggestions.map((suggestion) => <li key={`${suggestion.address}-${suggestion.postal ?? ""}`}>
        <button type="button" role="option" aria-selected="false" className={styles.suggestionButton} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(suggestion)}>
          <strong>{suggestion.address}</strong>
          {suggestion.postal && <span>邮编 {suggestion.postal}</span>}
        </button>
      </li>)}
    </ul>}
  </div>;
}
