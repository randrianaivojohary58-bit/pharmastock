import { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import SearchBar from './SearchBar';

// Recherche avec bouton « Rechercher » (ou touche Entrée) :
//  - value    : la recherche validée (celle qui filtre la liste)
//  - onSearch : appelée avec le texte validé ('' = on réaffiche tout)
//  - children : filtres à placer à côté du bouton (ex. un <select>)
export default function SearchBox({
  value = '',
  onSearch,
  placeholder = 'Rechercher...',
  children = null,
  className = 'mb-4',
  widthClass = 'sm:w-80'
}) {
  const [input, setInput] = useState(value);

  // Garde le champ synchronisé si la recherche est changée de l'extérieur
  useEffect(() => { setInput(value); }, [value]);

  const apply = () => onSearch(input.trim());
  const clear = () => { setInput(''); onSearch(''); };

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <div
        className={`w-full ${widthClass} min-w-0`}
        onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
      >
        <SearchBar
          value={input}
          onChange={(v) => {
            setInput(v);
            if (v === '') onSearch('');   // champ vidé : on réaffiche tout
          }}
          placeholder={placeholder}
        />
      </div>
      <button
        type="button"
        onClick={apply}
        className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700 shrink-0"
      >
        <Search className="w-4 h-4" /> Rechercher
      </button>
      {children}
      {value && (
        <button
          type="button"
          onClick={clear}
          className="h-10 px-3 border border-gray-200 bg-white rounded-lg text-xs text-gray-600 hover:bg-gray-50 shrink-0"
        >
          Effacer
        </button>
      )}
    </div>
  );
}