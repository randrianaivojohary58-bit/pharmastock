import { useState } from 'react';
import { useData } from '../context/DataContext';
import PageHeader from '../components/common/PageHeader';
import SearchBar from '../components/common/SearchBar'; // <-- Ajout de l'import
import { CheckCircle, UserPlus, ShoppingCart, Package, MapPin, Calendar } from 'lucide-react';
import { formatDate } from '../utils/dates';

const iconMap = {
  Vente: ShoppingCart,
  Client: UserPlus,
  Achat: ShoppingCart,
  Produit: Package,
  Lot: Package,
  Emplacement: MapPin,
  Inventaire: CheckCircle,
  Paramètres: Calendar // Optionnel : icône pour les paramètres
};

// Couleur propre à chaque type d'opération
const TYPE_STYLES = {
  Vente: { icon: 'bg-emerald-100 text-emerald-600', badge: 'bg-emerald-100 text-emerald-700', row: 'border-l-emerald-500 bg-emerald-50/40' },
  Client: { icon: 'bg-sky-100 text-sky-600', badge: 'bg-sky-100 text-sky-700', row: 'border-l-sky-500 bg-sky-50/40' },
  Achat: { icon: 'bg-violet-100 text-violet-600', badge: 'bg-violet-100 text-violet-700', row: 'border-l-violet-500 bg-violet-50/40' },
  Produit: { icon: 'bg-amber-100 text-amber-600', badge: 'bg-amber-100 text-amber-800', row: 'border-l-amber-500 bg-amber-50/40' },
  Lot: { icon: 'bg-orange-100 text-orange-600', badge: 'bg-orange-100 text-orange-700', row: 'border-l-orange-500 bg-orange-50/40' },
  Emplacement: { icon: 'bg-pink-100 text-pink-600', badge: 'bg-pink-100 text-pink-700', row: 'border-l-pink-500 bg-pink-50/40' },
  Inventaire: { icon: 'bg-teal-100 text-teal-600', badge: 'bg-teal-100 text-teal-700', row: 'border-l-teal-500 bg-teal-50/40' },
  Paramètres: { icon: 'bg-slate-200 text-slate-600', badge: 'bg-slate-200 text-slate-700', row: 'border-l-slate-500 bg-slate-50' }
};
const DEFAULT_STYLE = TYPE_STYLES.Vente;

export default function Journal() {
  const { journal } = useData();
  const [searchTerm, setSearchTerm] = useState(''); // <-- État pour la recherche

  // Filtrer le journal selon la recherche
  const filteredJournal = journal.filter(j => {
    const search = searchTerm.toLowerCase();
    
    // On formate la date pour pouvoir la chercher (ex: "2026-11" ou "21/11")
    const dateStr = formatDate(j.date).toLowerCase();
    
    return (
      (j.title || '').toLowerCase().includes(search) ||
      (j.description || '').toLowerCase().includes(search) ||
      (j.type || '').toLowerCase().includes(search) ||
      dateStr.includes(search)
    );
  });

  return (
    <div>
      <PageHeader title="Journal" subtitle="Historique des opérations" />

      {/* BARRE DE RECHERCHE AJOUTÉE ICI */}
      <div className="mb-4">
        <SearchBar 
          value={searchTerm} 
          onChange={setSearchTerm} 
          placeholder="Rechercher une opération (date, type, description...)" 
        />
      </div>

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm p-6">
        {filteredJournal.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-xs text-gray-500">Aucune opération trouvée</p>
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')}
                className="text-xs text-emerald-600 font-semibold mt-2 hover:underline"
              >
                Effacer la recherche
              </button>
            )}
          </div>
        ) : (
          filteredJournal.map((j, i) => {
            const Icon = iconMap[j.type] || CheckCircle;
            const style = TYPE_STYLES[j.type] || DEFAULT_STYLE;
            return (
              <div key={i} className={`flex gap-4 p-3 mb-3 last:mb-0 rounded-lg border border-gray-100 border-l-4 ${style.row} hover:shadow-sm transition-shadow`}>
                <div className={`w-10 h-10 rounded-xl ${style.icon} flex items-center justify-center flex-shrink-0 mt-1`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-start">
                    <strong className="block text-sm text-gray-800">{j.title}</strong>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${style.badge}`}>
                      {j.type}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1">{j.description}</p>
                  <small className="block text-[10px] text-gray-500 mt-1">{formatDate(j.date)}</small>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}