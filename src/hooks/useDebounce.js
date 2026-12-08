import { useState, useEffect } from 'react';

/**
 * Retourne une valeur "debouncée" : elle ne change qu'après `delay` ms
 * sans nouvelle valeur. Parfait pour les champs de recherche.
 */
export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}