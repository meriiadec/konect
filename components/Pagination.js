import { PAGE_SIZE } from "../lib/pagination.mjs";

export default function Pagination({ page, count, onPageChange, loading }) {
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  if (page === 1 && pages === 1) {
    return null;
  }

  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center gap-4 text-sm">
      <button type="button" disabled={loading || page === 1} onClick={() => onPageChange(page - 1)} className="rounded-full bg-zinc-800 px-4 py-2 disabled:opacity-50">
        Précédente
      </button>
      <span aria-live="polite">Page {page}{count !== null && ` / ${pages}`}</span>
      <button type="button" disabled={loading || page >= pages} onClick={() => onPageChange(page + 1)} className="rounded-full bg-zinc-800 px-4 py-2 disabled:opacity-50">
        Suivante
      </button>
    </nav>
  );
}
