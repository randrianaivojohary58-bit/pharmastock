import { memo, useMemo, useState, useEffect, useRef, useCallback } from 'react';

const MAX_SUGGESTIONS = 15;
const SEARCH_LIMIT = 800;   // scan max de produits par frappe
const DEBOUNCE_MS = 150;    // délai avant de filtrer

const expiryKey = (e) => (e ? new Date(e).getTime() : 8.64e15);
const daysLeftOf = (expiry) => {
  if (!expiry) return null;
  return Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24));
};

function ProductSearch({
  value,                       // produit sélectionné (objet) ou null
  availableProducts,           // liste filtrée passée par le parent (mémoïsée)
  products,                    // catalogue complet (pour labels uniques)
  onSelect,                    // callback appelé UNIQUEMENT à la sélection
  placeholder = 'Rechercher un produit...'
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const debounceRef = useRef(null);
  const inputRef = useRef(null);

  // Sync : si le parent change le produit, met à jour le texte affiché
  useEffect(() => {
    if (value) {
      const sameName = products.filter(x => (x.name || '').toLowerCase() === (value.name || '').toLowerCase()).length;
      setQuery(sameName > 1 ? `${value.name} (${value.id})` : value.name);
    } else {
      setQuery('');
    }
  }, [value?.id, products]);

  // ⚡ Filtrer APRÈS debounce — pas pendant la frappe
  const [filtered, setFiltered] = useState([]);
  useEffect(() => {
    if (!query || query.length < 1 || value) {
      setFiltered([]);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const q = query.toLowerCase().trim();
      if (!q) { setFiltered([]); return; }

      const pool = availableProducts.length > SEARCH_LIMIT
        ? availableProducts.slice(0, SEARCH_LIMIT)
        : availableProducts;

      const results = [];
      for (let i = 0; i < pool.length && results.length < MAX_SUGGESTIONS; i++) {
        const p = pool[i];
        if ((p.name || '').toLowerCase().includes(q) || (p.id || '').toLowerCase().includes(q)) {
          results.push(p);
        }
      }
      setFiltered(results);
      setHighlighted(0);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, availableProducts, value]);

  const handleSelect = useCallback((p) => {
    setOpen(false);
    setQuery('');
    onSelect(p);
  }, [onSelect]);

  const handleKeyDown = (e) => {
    if (!open || filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted(h => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted(h => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[highlighted]) handleSelect(filtered[highlighted]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        className={`w-full h-10 px-3 border rounded-lg text-xs ${
          query && !value ? 'border-red-300 bg-red-50' : 'border-gray-200'
        }`}
      />

      {open && query && !value && filtered.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-64 overflow-y-auto">
          {filtered.map((p, idx) => {
            const fefo = (p.lots || []).filter(l => l.stock > 0)
              .sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry))[0];
            const d = fefo ? daysLeftOf(fefo.expiry) : null;
            const sameName = products.filter(x => (x.name || '').toLowerCase() === (p.name || '').toLowerCase()).length;
            const label = sameName > 1 ? `${p.name} (${p.id})` : p.name;
            return (
              <button
                key={p.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(p)}
                onMouseEnter={() => setHighlighted(idx)}
                className={`w-full text-left px-3 py-2 border-b border-gray-100 last:border-b-0 ${
                  idx === highlighted ? 'bg-emerald-50' : 'hover:bg-emerald-50'
                }`}
              >
                <div className="text-xs font-semibold text-gray-800">{label}</div>
                <div className="text-[10px] text-gray-500 flex gap-2 flex-wrap">
                  <span>{p.id}</span>
                  <span>· Stock {p.stock || 0}</span>
                  {fefo && <span>· FEFO {fefo.id}{d !== null && ` (${d < 0 ? 'expiré' : d + 'j'})`}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {open && query && !value && filtered.length === 0 && query.length >= 2 && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-[10px] text-red-600">
          Aucun produit trouvé
        </div>
      )}
    </div>
  );
}

export default memo(ProductSearch);