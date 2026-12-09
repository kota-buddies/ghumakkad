import React, { useMemo, useState } from 'react';
import { Check, ChevronRight, Search, X } from 'lucide-react';
import type { IndiaMapDataset } from '../types/map';
import type { MapColorTheme } from '../utils/colors';

export interface ChecklistItem {
  id: string;
  name: string;
  visited: boolean;
  /** Optional heading the item is grouped under, e.g. "States" or "Union territories". */
  group?: string;
}

type Filter = 'todo' | 'done';

interface FilterTabsProps {
  filter: Filter;
  onChange: (f: Filter) => void;
  todoCount: number;
  doneCount: number;
}

const FilterTabs: React.FC<FilterTabsProps> = ({ filter, onChange, todoCount, doneCount }) => (
  <div role="tablist" aria-label="Filter list" className="inline-flex p-0.5 rounded-xl bg-[#EEF1ED] border border-[#E1E6E0]">
    {(
      [
        ['todo', `Not yet (${todoCount})`],
        ['done', `Visited (${doneCount})`],
      ] as const
    ).map(([key, label]) => (
      <button
        key={key}
        type="button"
        role="tab"
        aria-selected={filter === key}
        onClick={() => onChange(key)}
        className={`px-3 h-8 rounded-[10px] text-xs font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap ${
          filter === key ? 'bg-white text-[#111915] shadow-xs' : 'text-[#55605A] hover:text-[#111915]'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);

interface ChipProps {
  name: string;
  visited: boolean;
  theme: MapColorTheme;
  onClick: () => void;
  hint?: string;
}

const Chip: React.FC<ChipProps> = ({ name, visited, theme, onClick, hint }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={visited}
    onClick={onClick}
    className="inline-flex items-center gap-2 min-h-9 pl-2.5 pr-3 py-1 rounded-full border text-[13px] font-semibold text-left transition-colors cursor-pointer active:scale-[0.98]"
    style={
      visited
        ? { backgroundColor: theme.softBg, borderColor: theme.softBorder, color: theme.selectedBorder }
        : { backgroundColor: '#FFFFFF', borderColor: '#DDE2DB', color: '#111915' }
    }
  >
    <span
      aria-hidden="true"
      className="w-4 h-4 rounded-[5px] border-[1.6px] inline-flex items-center justify-center shrink-0"
      style={
        visited
          ? { backgroundColor: theme.primary, borderColor: theme.primary }
          : { backgroundColor: '#FFFFFF', borderColor: '#B8C0B9' }
      }
    >
      {visited && <Check className="w-3 h-3 text-white" strokeWidth={3.2} />}
    </span>
    <span>{name}</span>
    {hint && <span className="text-[11px] font-medium text-[#7A847E] tabular-nums">{hint}</span>}
  </button>
);

interface PlaceChecklistProps {
  items: ChecklistItem[];
  theme: MapColorTheme;
  onToggle: (id: string) => void;
  /** Group headings in display order; items without a group are listed without a heading. */
  groupOrder?: string[];
  emptyVisitedText: string;
  allDoneText: string;
}

/**
 * Not yet / Visited checklist shown under a progress bar. Tapping a chip toggles the place,
 * exactly like tapping it on the map, so tiny places never need precise taps.
 */
export const PlaceChecklist: React.FC<PlaceChecklistProps> = ({
  items,
  theme,
  onToggle,
  groupOrder,
  emptyVisitedText,
  allDoneText,
}) => {
  const [filter, setFilter] = useState<Filter>('todo');

  const doneCount = useMemo(() => items.filter((i) => i.visited).length, [items]);
  const shown = useMemo(
    () =>
      items
        .filter((i) => (filter === 'done' ? i.visited : !i.visited))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [items, filter]
  );

  const groups = useMemo(() => {
    if (!groupOrder) return [{ title: null as string | null, list: shown }];
    return groupOrder
      .map((title) => ({ title: title as string | null, list: shown.filter((i) => i.group === title) }))
      .filter((g) => g.list.length > 0);
  }, [shown, groupOrder]);

  return (
    <div>
      <FilterTabs
        filter={filter}
        onChange={setFilter}
        todoCount={items.length - doneCount}
        doneCount={doneCount}
      />
      <div className="mt-3 max-h-[46vh] overflow-y-auto overscroll-contain pr-1 -mr-1">
        {shown.length === 0 ? (
          <p className="text-[13px] text-[#55605A] py-1.5">
            {filter === 'done' ? emptyVisitedText : allDoneText}
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.title ?? 'all'} className="mb-3 last:mb-0">
              {g.title && (
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A938D] mb-1.5">
                  {g.title} · {g.list.length}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {g.list.map((item) => (
                  <Chip
                    key={item.id}
                    name={item.name}
                    visited={item.visited}
                    theme={theme}
                    onClick={() => onToggle(item.id)}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

interface DistrictStatesPanelProps {
  dataset: IndiaMapDataset;
  visitedDistricts: Record<string, boolean>;
  countsByState: Record<string, { visited: number; total: number }>;
  theme: MapColorTheme;
  onOpenState: (stateId: string) => void;
  onToggleDistrict: (districtId: string, stateId: string) => void;
}

const MAX_SEARCH_RESULTS = 40;

/**
 * District mode on the India map: per-state coverage rows (tap to open that state's district map)
 * plus a search that marks any of the ~780 districts directly.
 */
export const DistrictStatesPanel: React.FC<DistrictStatesPanelProps> = ({
  dataset,
  visitedDistricts,
  countsByState,
  theme,
  onOpenState,
  onToggleDistrict,
}) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const stateRows = useMemo(
    () =>
      [...dataset.states]
        .sort((a, b) => a.properties.name.localeCompare(b.properties.name))
        .map((s) => ({
          id: s.properties.id,
          name: s.properties.name,
          ...(countsByState[s.properties.id] ?? { visited: 0, total: 0 }),
        })),
    [dataset.states, countsByState]
  );

  const results = useMemo(() => {
    if (q.length < 2) return [];
    const starts: typeof dataset.districts = [];
    const contains: typeof dataset.districts = [];
    for (const d of dataset.districts) {
      const n = d.properties.name.toLowerCase();
      if (n.startsWith(q)) starts.push(d);
      else if (n.includes(q)) contains.push(d);
    }
    return [...starts, ...contains].slice(0, MAX_SEARCH_RESULTS);
  }, [q, dataset.districts]);

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">Find a district</span>
        <Search className="w-4 h-4 text-[#7A847E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a district to mark…"
          className="w-full h-10 pl-9 pr-9 rounded-xl border border-[#DDE2DB] bg-white text-sm text-[#111915] placeholder:text-[#8A938D] outline-none focus:border-[#AEB8AF] [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#55605A] hover:bg-[#EEF1ED] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </label>

      <div className="mt-3 max-h-[46vh] overflow-y-auto overscroll-contain pr-1 -mr-1">
        {q.length >= 2 ? (
          results.length === 0 ? (
            <p className="text-[13px] text-[#55605A] py-1.5">No district matches “{query.trim()}”.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {results.map((d) => (
                <Chip
                  key={d.properties.id}
                  name={d.properties.name}
                  hint={d.properties.stateName}
                  visited={Boolean(visitedDistricts[d.properties.id])}
                  theme={theme}
                  onClick={() => onToggleDistrict(d.properties.id, d.properties.stateId)}
                />
              ))}
            </div>
          )
        ) : (
          <ul className="divide-y divide-[#EEF1ED]">
            {stateRows.map((row) => {
              const pct = row.total > 0 ? Math.round((row.visited / row.total) * 100) : 0;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onOpenState(row.id)}
                    className="w-full flex items-center gap-3 py-2 px-1 rounded-lg text-left hover:bg-[#F6F8F5] cursor-pointer"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-semibold text-[#111915] truncate">{row.name}</span>
                      <span className="mt-1 block h-1.5 rounded-full bg-[#ECEFEF] overflow-hidden">
                        <span
                          className="block h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: theme.primary }}
                        />
                      </span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#55605A] shrink-0">
                      {row.visited}/{row.total}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#9AA39C] shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
