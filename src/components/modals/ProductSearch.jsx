import { memo, useState, useEffect, useRef, useCallback, useMemo } from 'react';

const MAX_SUGGESTIONS = 50;

const normalize = (str) =>
  String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_/\\*.,;:()[\]{}'"!?+=&|<>@#$%^~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function ProductSearch({
  value,
  availableProducts,
  products,
  onSelect,
  placeholder = 'Rechercher un produit...'
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  // Sync quand le parent change le produit
  useEffect(() => {
    if (value) {
      setQuery(value.name);
    } else {
      setQuery('');
    }
  }, [value?.id]);

  // ⚡ Recherche SYNCHRONE (pas de debounce, pas de useEffect)
  // Calculée à chaque rendu via useMemo
  const filtered = useMemo(() => {
    if (!query || query.length < 1 || value) return [];
    
    const q = normalize(query);
    if (!q) return [];
    
    const tokens = q.split(' ').filter(Boolean);
    const results = [];
    
    for (const p of availableProducts) {
      if (results.length >= MAX_SUGGESTIONS) break;
      
      const nameNorm = normalize(p.name);
      const idNorm = normalize(p.id);
      const combined = `${nameNorm} ${idNorm}`;
      
      // Tous les mots doivent être présents
      if (tokens.every(t => combined.includes(t))) {
        results.push(p);
      }
    }
    
    return results;
  }, [query, availableProducts, value]);

  const handleSelect = useCallback((p) => {
    setOpen(false);
    setQuery('');
    onSelect(p);
  }, [onSelect]);

  return (
    <div className="relative">
      <input
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        placeholder={placeholder}
        autoComplete="off"
        className={`w-full h-10 px-3 border rounded-lg text-xs ${
          query && !value ? 'border-red-300 bg-red-50' : 'border-gray-200'
        }`}
      />

      {/* Suggestions — affichées dès qu'on tape */}
      {open && query && !value && filtered.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-72 overflow-y-auto">
          <div className="sticky top-0 bg-gray-50 px-3 py-1.5 text-[10px] font-bold text-gray-500 border-b border-gray-100">
            {filtered.length} résultat(s)
          </div>
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(p)}
              className="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b border-gray-100 last:border-b-0"
            >
              <div className="text-xs font-semibold text-gray-800">{p.name}</div>
              <div className="text-[10px] text-gray-500 flex gap-2 flex-wrap">
                <span>{p.id}</span>
                <span>· Stock {p.stock || 0}</span>
                {p.lots && p.lots.length > 0 && (
                  <span>· {p.lots.length} lot(s)</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {open && query && !value && filtered.length === 0 && query.length >= 1 && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-[10px] text-red-600">
          Aucun produit trouvé pour « {query} »
        </div>
      )}
    </div>
  );
}

export default memo(ProductSearch);