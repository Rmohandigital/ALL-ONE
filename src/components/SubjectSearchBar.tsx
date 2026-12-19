import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Search, X } from 'lucide-react';
import { highlightSearchParts, searchSubjectsInstant } from '../utils/subjectSearch';
import type { Branch, ProgrammeId, Subject } from '../types/academic';

interface SubjectSearchBarProps {
  id?: string;
  subjects: Subject[];
  branches: Branch[];
  activeProgramme: ProgrammeId;
  value: string;
  onChange: (value: string) => void;
  onSelectSubject: (subject: Subject) => void;
  placeholder?: string;
  size?: 'compact' | 'large';
  enableSlashShortcut?: boolean;
  className?: string;
  showSuggestionsOnFocus?: boolean;
  onPressEnterNoMatch?: () => void;
}

export function SubjectSearchBar({
  id = 'subject-search-bar',
  subjects,
  branches,
  activeProgramme,
  value,
  onChange,
  onSelectSubject,
  placeholder = 'Type a subject name or code (e.g., Data Structures, OS, DBMS, M1)...',
  size = 'compact',
  enableSlashShortcut = false,
  className = '',
  showSuggestionsOnFocus = true,
  onPressEnterNoMatch,
}: SubjectSearchBarProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const results = useMemo(
    () =>
      searchSubjectsInstant(subjects, branches, value, {
        activeProgramme,
        limit: value.trim() ? 12 : 8,
        includeOtherProgramme: true,
      }),
    [subjects, branches, value, activeProgramme]
  );

  const activeProgMatches = useMemo(
    () => results.filter((r) => r.inActiveProgramme),
    [results]
  );
  const otherProgMatches = useMemo(
    () => results.filter((r) => !r.inActiveProgramme),
    [results]
  );
  const orderedResults = useMemo(
    () => [...activeProgMatches, ...otherProgMatches],
    [activeProgMatches, otherProgMatches]
  );

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!enableSlashShortcut) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [enableSlashShortcut]);

  useEffect(() => {
    setActiveIndex(value.trim() && orderedResults.length > 0 ? 0 : -1);
  }, [value, orderedResults.length]);

  const handleSelect = (subject: Subject) => {
    onSelectSubject(subject);
    setOpen(false);
    setActiveIndex(-1);
  };

  const renderHighlighted = (text: string) => {
    const parts = highlightSearchParts(text, value);
    return parts.map((p, idx) =>
      p.match ? (
        <mark
          key={idx}
          className="bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 rounded-sm px-0.5 font-semibold"
        >
          {p.text}
        </mark>
      ) : (
        <span key={idx}>{p.text}</span>
      )
    );
  };

  const showDropdown =
    open && (value.trim().length > 0 || (showSuggestionsOnFocus && orderedResults.length > 0));
  const isLarge = size === 'large';

  const renderRow = (item: (typeof orderedResults)[number], idx: number) => {
    const isHighlighted = idx === activeIndex;
    const progLabel = item.subject.programmeId === 'btech' ? 'B.Tech' : 'Degree';
    return (
      <li key={`${item.subject.programmeId}-${item.subject.subjectId}`} role="option" aria-selected={isHighlighted}>
        <button
          type="button"
          onMouseEnter={() => setActiveIndex(idx)}
          onClick={() => handleSelect(item.subject)}
          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
            isHighlighted
              ? 'bg-blue-50 dark:bg-slate-700/80'
              : 'hover:bg-slate-50 dark:hover:bg-slate-700/40'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <BookOpen
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isHighlighted ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {renderHighlighted(item.subject.name)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                {renderHighlighted(item.subject.code)} · {progLabel} · {item.branchCode} · Sem {item.subject.semester}
              </p>
            </div>
          </div>
          <ArrowRight
            className={`w-4 h-4 shrink-0 transition-transform ${
              isHighlighted ? 'text-blue-600 dark:text-blue-400 translate-x-0.5' : 'text-slate-300 dark:text-slate-500'
            }`}
          />
        </button>
      </li>
    );
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        Search subjects by name, code, or abbreviation
      </label>
      <div className="relative">
        <Search
          className={`${isLarge ? 'w-5 h-5 left-3.5' : 'w-4 h-4 left-3'} text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none`}
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((prev) =>
                orderedResults.length === 0 ? -1 : (prev + 1) % orderedResults.length
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              setActiveIndex((prev) =>
                orderedResults.length === 0
                  ? -1
                  : (prev - 1 + orderedResults.length) % orderedResults.length
              );
            } else if (e.key === 'Enter') {
              if (open && activeIndex >= 0 && orderedResults[activeIndex]) {
                e.preventDefault();
                handleSelect(orderedResults[activeIndex].subject);
              } else if (orderedResults.length > 0 && value.trim()) {
                e.preventDefault();
                handleSelect(orderedResults[0].subject);
              } else if (onPressEnterNoMatch) {
                setOpen(false);
                onPressEnterNoMatch();
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder={placeholder}
          className={`w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 transition-colors ${
            isLarge
              ? 'pl-11 pr-11 py-3 text-sm sm:text-base shadow-sm'
              : 'pl-9 pr-14 py-2 text-sm'
          }`}
        />

        {value ? (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
              setOpen(true);
            }}
            aria-label="Clear subject search"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
          >
            <X className="w-4 h-4" />
          </button>
        ) : enableSlashShortcut ? (
          <kbd
            aria-hidden="true"
            className="hidden md:inline-flex items-center justify-center w-5 h-5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          >
            /
          </kbd>
        ) : null}
      </div>

      {showDropdown && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 overflow-hidden"
        >
          {orderedResults.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                No subjects found for “{value.trim()}”
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try a subject name (e.g., Data Structures, Physics), short form (OS, DBMS, CN, M1), or code.
              </p>
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/70">
              {activeProgMatches.length > 0 && (
                <div>
                  <p className="px-3.5 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {value.trim()
                      ? `${activeProgramme === 'btech' ? 'B.Tech' : 'Degree'} matches (${activeProgMatches.length})`
                      : `Quick jump · ${activeProgramme === 'btech' ? 'B.Tech' : 'Degree'}`}
                  </p>
                  <ul className="py-1">
                    {activeProgMatches.map((item, idx) => renderRow(item, idx))}
                  </ul>
                </div>
              )}

              {otherProgMatches.length > 0 && (
                <div>
                  <p className="px-3.5 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Other programme ({activeProgramme === 'btech' ? 'Degree' : 'B.Tech'})
                  </p>
                  <ul className="py-1">
                    {otherProgMatches.map((item, idx) =>
                      renderRow(item, activeProgMatches.length + idx)
                    )}
                  </ul>
                </div>
              )}

              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Click or press Enter to open units & AI Tutor</span>
                <span className="hidden sm:inline">↑↓ to navigate · Esc to close</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
