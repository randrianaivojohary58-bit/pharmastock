import { useState, useMemo } from 'react';
import { Plus, Eye, Edit, Trash2, ShoppingCart, User, Calendar } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBox from '../components/common/SearchBox';
import MiniStat from '../components/common/MiniStat';
import PurchaseModal from '../components/modals/PurchaseModal';
import PurchaseDetailModal from '../components/modals/PurchaseDetailModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatMoney } from '../utils/format';
import { formatDate } from '../utils/dates';

const PERIODS = [
  { id: 'today', label: "Aujourd'hui" },
  { id: 'week', label: 'Cette semaine' },
  { id: 'month', label: 'Ce mois' },
  { id: 'custom', label: 'Personnalisé' },
  { id: 'all', label: 'Tout' }
];

const purchaseTva = (p) => {
  const n = Number(p.tvaRate);
  return p.tvaRate == null || p.tvaRate === '' || Number.isNaN(n) ? 20 : n;
};

const purchaseTotals = (p) => {
  const lines = p.products || [];
  const sub = lines.reduce((a, x) => a + (x.quantity || 0) * (x.price || 0), 0);
  const remiseRate = Number(p.remiseRate) || 0;
  const afterRemise = sub * (1 - remiseRate / 100);
  const byRate = {};
  lines.forEach(x => {
    const rate = x.tva != null && !Number.isNaN(Number(x.tva)) ? Number(x.tva) : purchaseTva(p);
    const ht = (x.quantity || 0) * (x.price || 0) * (1 - remiseRate / 100);
    byRate[rate] = (byRate[rate] || 0) + ht * rate / 100;
  });
  const tva = Object.values(byRate).reduce((a, b) => a + b, 0);
  return { sub, afterRemise, tva, totalTTC: afterRemise + tva, byRate };
};

export default function Achats() {
  const { purchases, deletePurchase } = useData();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [edit, setEdit] = useState(null);
  const [deleteId, setDeleteId] = useState(null);

  // ⚡ Nouveaux états pour le filtre de date
  const [periodFilter, setPeriodFilter] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const isDateInPeriod = (dateString) => {
    if (periodFilter === 'all') return true;
    const date = new Date(dateString);
    const now = new Date();
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const n = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (periodFilter === 'today') return d.getTime() === n.getTime();
    if (periodFilter === 'week') {
      const day = n.getDay() || 7;
      const startOfWeek = new Date(n);
      startOfWeek.setDate(n.getDate() - day + 1);
      return d >= startOfWeek && d <= n;
    }
    if (periodFilter === 'month') {
      return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
    }
    if (periodFilter === 'custom') {
      if (!customStart && !customEnd) return true;
      const start = customStart ? new Date(customStart + 'T00:00:00') : null;
      const end = customEnd ? new Date(customEnd + 'T23:59:59') : null;
      if (start && d < start) return false;
      if (end && d > end) return false;
      return true;
    }
    return true;
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return purchases.filter(p => {
      if (!isDateInPeriod(p.date)) return false;
      if (q) {
        return (p.number || '').toLowerCase().includes(q) || (p.supplier || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [purchases, search, periodFilter, customStart, customEnd]);

  const totalAll = purchases.reduce((s, p) => s + purchaseTotals(p).totalTTC, 0);

  const handleDelete = async () => {
    if (!deleteId) return;
    const number = purchases.find(p => p.id === deleteId)?.number || '';
    try {
      await deletePurchase(deleteId);
      showToast('Succès', `Achat ${number} supprimé`);
    } catch (err) {
      showToast('Erreur', friendlyDeleteError(err, 'cet achat'), 'error');
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Achats"
        subtitle="Gestion des approvisionnements"
        action={
          <button onClick={() => { setEdit(null); setModalOpen(true); }} className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700 shadow-sm transition-colors">
            <Plus className="w-4 h-4" /> Nouvel achat
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="overflow-hidden rounded-xl border-2 border-emerald-500 bg-emerald-50/60">
          <MiniStat label="Total achats" value={formatMoney(totalAll)} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-sky-500 bg-sky-50/60">
          <MiniStat label="Nombre d'achats" value={purchases.length} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-violet-500 bg-violet-50/60">
          <MiniStat label="Fournisseurs" value={new Set(purchases.map(p => p.supplier)).size} />
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <SearchBox value={search} onSearch={setSearch} placeholder="Rechercher un achat..." />
        <div className="flex gap-2">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="h-10 px-3 bg-white border border-emerald-200 rounded-lg text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          >
            {PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
      </div>

      {periodFilter === 'custom' && (
        <div className="mb-4 p-3 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span className="text-xs font-bold text-emerald-900">Période personnalisée</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-gray-600">Du</label>
            <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="h-9 px-2 border border-emerald-200 rounded-lg bg-white text-xs" />
            <label className="text-gray-600">au</label>
            <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="h-9 px-2 border border-emerald-200 rounded-lg bg-white text-xs" />
          </div>
          {(customStart || customEnd) && (
            <button type="button" onClick={() => { setCustomStart(''); setCustomEnd(''); }} className="px-2 py-1 text-[11px] font-semibold text-red-600 underline hover:text-red-700">
              Effacer
            </button>
          )}
          <span className="text-[10px] text-gray-500 ml-auto">{filtered.length} achat(s) trouvé(s)</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div>
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-20 bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white rounded-tl-2xl">N° Facture</th>
                <th className="px-4 py-3 text-left font-bold text-white">Date</th>
                <th className="px-4 py-3 text-left font-bold text-white">Fournisseur</th>
                <th className="px-4 py-3 text-left font-bold text-white">Produits</th>
                <th className="px-4 py-3 text-left font-bold text-white">Cartons</th>
                <th className="px-4 py-3 text-left font-bold text-white">Total HT</th>
                <th className="px-4 py-3 text-left font-bold text-white">TVA</th>
                <th className="px-4 py-3 text-left font-bold text-white">Total TTC</th>
                <th className="px-4 py-3 text-left font-bold text-white">Utilisateur</th>
                <th className="px-4 py-3 text-left font-bold text-white">Statut</th>
                <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-500">
                    <ShoppingCart className="w-12 h-12 mx-auto text-emerald-200 mb-2" />
                    Aucun achat trouvé pour cette période
                  </td>
                </tr>
              ) : (
                filtered.map(p => {
                  const productsList = p.products || [];
                  const { sub, totalTTC, byRate } = purchaseTotals(p);
                  const rates = Object.keys(byRate).map(Number).sort((a, b) => a - b);
                  const tvaLabel = rates.length <= 1 ? `${rates[0] ?? purchaseTva(p)}%` : 'Mixte';
                  const tvaTitle = rates.map(r => `TVA ${r}% : ${formatMoney(byRate[r])}`).join(' · ');
                  const cartons = productsList.reduce((a, x) => a + (x.quantity || 0), 0);

                  return (
                    <tr key={p.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                      <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{p.number}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(p.date)}</td>
                      <td className="px-4 py-3"><strong className="text-gray-800">{p.supplier}</strong></td>
                      <td className="px-4 py-3"><span className="rounded-full bg-sky-100 px-2 py-1 text-[10px] font-bold text-sky-700">{productsList.length} produit(s)</span></td>
                      <td className="px-4 py-3"><span className="rounded-md bg-violet-100 px-2 py-1 font-bold text-violet-700">{cartons}</span></td>
                      <td className="px-4 py-3">{formatMoney(sub)}</td>
                      <td className="px-4 py-3"><span title={tvaTitle} className="rounded-md bg-amber-100 px-2 py-1 font-semibold text-amber-800 whitespace-nowrap">{tvaLabel}</span></td>
                      <td className="px-4 py-3 font-bold text-emerald-700">{formatMoney(totalTTC)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1"><User className="w-3 h-3 text-emerald-600" /><span className="text-gray-600">{p.userName || 'Inconnu'}</span></div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${p.status === 'Reçu' ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200' : p.status === 'En attente' ? 'bg-orange-100 text-orange-700 ring-1 ring-orange-200' : 'bg-red-100 text-red-700 ring-1 ring-red-200'}`}>{p.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-center gap-1">
                          <button onClick={() => setDetail(p)} className="w-7 h-7 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 flex items-center justify-center" title="Détails"><Eye className="w-3 h-3" /></button>
                          <button onClick={() => { setEdit(p); setModalOpen(true); }} className="w-7 h-7 bg-orange-50 text-orange-600 rounded hover:bg-orange-100 flex items-center justify-center" title="Modifier"><Edit className="w-3 h-3" /></button>
                          <button onClick={() => setDeleteId(p.id)} className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center" title="Supprimer"><Trash2 className="w-3 h-3" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PurchaseModal isOpen={modalOpen} onClose={() => setModalOpen(false)} purchase={edit} />
      <PurchaseDetailModal isOpen={!!detail} onClose={() => setDetail(null)} purchase={detail} />
      
      <ConfirmModal
        isOpen={!!deleteId}
        title="Supprimer l'achat ?"
        message={`Voulez-vous vraiment supprimer l'achat ${purchases.find(p => p.id === deleteId)?.number || ''} ? Cette action est irréversible.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}