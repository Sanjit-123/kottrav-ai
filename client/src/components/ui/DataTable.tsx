import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  searchPlaceholder = 'Search...',
  searchFilter,
  pageSize = 10,
  onRowClick,
  emptyMessage = 'No records found',
}: {
  data: T[];
  columns: Column<T>[];
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
}) {
  const { t, isTa } = useLanguage();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    if (!query.trim() || !searchFilter) return data;
    const q = query.trim().toLowerCase();
    return data.filter((row) => searchFilter(row, q));
  }, [data, query, searchFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const sliced = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div>
      {searchFilter && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#877886]" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t(searchPlaceholder)}
              className="h-8 w-full rounded-md border border-[#DED3DC] bg-white pl-8 pr-3 text-xs text-[#2A1F29] placeholder-[#877886]"
            />
          </div>
          <span className="text-[11px] font-medium text-[#746773] tabular-nums">
            {filtered.length} {isTa ? 'பதிவுகள்' : filtered.length === 1 ? 'record' : 'records'}
          </span>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-[#E6DCE4] bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-[#E6DCE4] bg-[#F7F3EF] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B5D69]">
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={`px-2.5 py-2.5 whitespace-nowrap ${col.className || ''}`}>
                  {t(col.header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE8EE]">
            {sliced.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-xs text-[#746773]">
                  {t(emptyMessage)}
                </td>
              </tr>
            ) : (
              sliced.map((row, idx) => (
                <tr
                  key={idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer hover:bg-[#FAF7F2] transition-colors'
                      : 'hover:bg-[#FDFBF7] transition-colors'
                  }
                >
                  {columns.map((col) => (
                    <td key={col.key} className={`px-2.5 py-2.5 align-middle ${col.className || ''}`}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-xs text-[#746773]">
          <span className="tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#DED3DC] bg-white p-1.5 hover:bg-[#FAF7F2] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-[#DED3DC] bg-white p-1.5 hover:bg-[#FAF7F2] disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
