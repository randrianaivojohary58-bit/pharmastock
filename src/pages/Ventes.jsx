import { useState, useMemo } from 'react';
import { Plus, FileText, Edit, Trash2, DollarSign, User, Receipt, Calendar } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useDebounce } from '../hooks/useDebounce';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBox from '../components/common/SearchBox';
import MiniStat from '../components/common/MiniStat';
import SaleModal from '../components/modals/SaleModal';
import InvoiceModal from '../components/modals/InvoiceModal';
import TicketModal from '../components/modals/TicketModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatMoney } from '../utils/format';
import { formatDate } from '../utils/dates';
import {
  saleTotal, saleRest, isCounted, isOverdue, todayStr, monthOf
} from '../utils/salesStats';

const PERIODS = [
  { id: 'today', label: "Aujourd'hui" },
  { id: 'week', label: 'Cette semaine' },
  { id: 'month', label: 'Ce mois' },
  { id: 'custom', label: 'Personnalisé' },
  { id: 'all', label: 'Tout' }
];

export default function Ventes() {
  const { sales, deleteSale } = useData();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [invoice, setInvoice] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [edit, setEdit] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  
  // ⚡ Nouveaux états pour le filtre de date
  const [periodFilter, setPeriodFilter] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const debouncedSearch = useDebounce(search, 300);

  // ⚡ Fonction de filtrage par date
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
    const q = debouncedSearch.toLowerCase().trim();
    return sales.filter(s => {
      if (!isDateInPeriod(s.date)) return false;
      if (q) {
        return (s.number || '').toLowerCase().includes(q) || (s.client || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [sales, debouncedSearch, periodFilter, customStart, customEnd]);

  const stats = useMemo(() => {
    const month = monthOf(todayStr());
    const monthSales = sales.filter(s => isCounted(s) && monthOf(s.date) === month);
    const totalMonth = monthSales.reduce((a, s) => a + saleTotal(s), 0);
    const cartons = monthSales.reduce((a, s) => a + (s.products || []).reduce((b, p) => b + (p.quantity || 0), 0), 0);
    const totalRest = sales.reduce((a, s) => a + saleRest(s), 0);
    return { monthSales, totalMonth, cartons, totalRest };
  }, [sales]);

  const handleDelete = async () => {
    if (!deleteId) return;
    const target = sales.find(s => s.id === deleteId);
    try {
      await deleteSale(deleteId);
      showToast('Succès', target?.stockDeduit
        ? `Vente ${target.number} supprimée — stock restitué`
        : `Vente ${target?.number || ''} supprimée`);
    } catch (err) {
      showToast('Erreur', friendlyDeleteError(err, 'cette vente'), 'error');
    } finally {
      setDeleteId(null);
    }
  };

  const handleSaleComplete = (saleData, docType) => {
    if (docType === 'Proforma') setInvoice({ ...saleData, isProforma: true });
    else if (docType === 'Ticket') setTicket(saleData);
    else setInvoice(saleData);
  };

  const getStatusClass = (status) => {
    if (status === 'Payée') return 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200';
    if (status === 'En attente') return 'bg-orange-100 text-orange-700 ring-1 ring-orange-200';
    if (status === 'Partielle') return 'bg-yellow-100 text-yellow-700 ring-1 ring-yellow-200';
    return 'bg-red-100 text-red-700 ring-1 ring-red-200';
  };

  return (
    <div>
      <PageHeader
        title="Ventes"
        subtitle="Historique des ventes réalisées"
        action={
          <button onClick={() => { setEdit(null); setModalOpen(true); }} className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700">
            <Plus className="w-4 h-4" /> Nouvelle vente
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-5">
        <div className="overflow-hidden rounded-xl border-2 border-emerald-500 bg-emerald-50/60">
          <MiniStat label="Ventes du mois" value={formatMoney(stats.totalMonth)} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-sky-500 bg-sky-50/60">
          <MiniStat label="Nombre de ventes (mois)" value={stats.monthSales.length} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-violet-500 bg-violet-50/60">
          <MiniStat label="Cartons vendus (mois)" value={stats.cartons} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-orange-500 bg-orange-50/60">
          <MiniStat label="Reste à payer (crédits)" value={formatMoney(stats.totalRest)} />
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <SearchBox value={search} onSearch={setSearch} placeholder="Rechercher une vente..." />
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
          <span className="text-[10px] text-gray-500 ml-auto">{filtered.length} vente(s) trouvée(s)</span>
        </div>
      )}

      <div className="mb-3 text-xs text-gray-500">
        <strong>{filtered.length}</strong> vente(s) affichée(s)
      </div>

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-20 bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white rounded-tl-2xl">Facture</th>
                <th className="px-4 py-3 text-left font-bold text-white">Date</th>
                <th className="px-4 py-3 text-left font-bold text-white">Client</th>
                <th className="px-4 py-3 text-left font-bold text-white">Type</th>
                <th className="px-4 py-3 text-left font-bold text-white">Produits</th>
                <th className="px-4 py-3 text-left font-bold text-white">Cartons</th>
                <th className="px-4 py-3 text-left font-bold text-white">Total</th>
                <th className="px-4 py-3 text-left font-bold text-white">Reste à payer</th>
                <th className="px-4 py-3 text-left font-bold text-white">Paiement</th>
                <th className="px-4 py-3 text-left font-bold text-white">Échéance</th>
                <th className="px-4 py-3 text-left font-bold text-white">Utilisateur</th>
                <th className="px-4 py-3 text-left font-bold text-white">Statut</th>
                <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="p-8 text-center text-gray-500">
                    <DollarSign className="w-12 h-12 mx-auto text-emerald-200 mb-2" />
                    Aucune vente trouvée pour cette période
                  </td>
                </tr>
              ) : (
                filtered.map(sale => {
                  const productsList = sale.products || [];
                  const total = saleTotal(sale);
                  const rest = saleRest(sale);
                  const overdue = isOverdue(sale);
                  const isPending = sale.status === 'En attente';
                  const cartonsCount = productsList.reduce((a, p) => a + (p.quantity || 0), 0);

                  return (
                    <tr key={sale.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                      <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{sale.number}</td>
                      <td className="px-4 py-3">{formatDate(sale.date)}</td>
                      <td className="px-4 py-3"><strong className="text-gray-800">{sale.client}</strong></td>
                      <td className="px-4 py-3"><span className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-[10px] font-bold">{sale.clientType || '—'}</span></td>
                      <td className="px-4 py-3"><span className="rounded-full bg-sky-100 px-2 py-1 text-[10px] font-bold text-sky-700">{productsList.length} produit(s)</span></td>
                      <td className="px-4 py-3"><span className="rounded-md bg-violet-100 px-2 py-1 font-bold text-violet-700">{cartonsCount}</span></td>
                      <td className="px-4 py-3 font-bold text-emerald-700">{formatMoney(total)}</td>
                      <td className={`px-4 py-3 font-bold ${rest > 0 ? 'text-orange-600' : 'text-gray-400'}`}>{rest > 0 ? formatMoney(rest) : '—'}</td>
                      <td className="px-4 py-3 text-gray-600">{sale.payment || '—'}</td>
                      <td className="px-4 py-3">
                        {sale.echeance && sale.status !== 'Payée' ? (
                          <span className={overdue ? 'text-red-600 font-bold' : 'text-gray-600'}>{formatDate(sale.echeance)}{overdue ? ' (retard)' : ''}</span>
                        ) : (<span className="text-gray-400">—</span>)}
                      </td>
                      <td className="px-4 py-3"><div className="flex items-center gap-1"><User className="w-3 h-3 text-emerald-600" /><span className="text-gray-600">{sale.userName || 'Inconnu'}</span></div></td>
                      <td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold ${getStatusClass(sale.status)}`}>{sale.status}</span></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-center gap-1">
                          <button onClick={() => setTicket(sale)} className="w-7 h-7 bg-purple-50 text-purple-600 rounded hover:bg-purple-100 flex items-center justify-center" title="Ticket de caisse"><Receipt className="w-3 h-3" /></button>
                          <button onClick={() => setInvoice(isPending ? { ...sale, isProforma: true } : sale)} className="w-7 h-7 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 flex items-center justify-center" title={isPending ? 'Facture proforma' : 'Facture'}><FileText className="w-3 h-3" /></button>
                          <button onClick={() => { setEdit(sale); setModalOpen(true); }} className="w-7 h-7 bg-orange-50 text-orange-600 rounded hover:bg-orange-100 flex items-center justify-center" title="Modifier"><Edit className="w-3 h-3" /></button>
                          <button onClick={() => setDeleteId(sale.id)} className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center" title="Supprimer"><Trash2 className="w-3 h-3" /></button>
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

      <SaleModal isOpen={modalOpen} onClose={() => setModalOpen(false)} sale={edit} onSuccess={handleSaleComplete} />
      <InvoiceModal isOpen={!!invoice} onClose={() => setInvoice(null)} sale={invoice} />
      <TicketModal isOpen={!!ticket} onClose={() => setTicket(null)} sale={ticket} />

      <ConfirmModal isOpen={!!deleteId} title="Supprimer la vente ?" message={`Supprimer la vente ${sales.find(s => s.id === deleteId)?.number || ''} ? Le stock sera restitué s'il a déjà été déduit. Cette action est irréversible.`} onConfirm={handleDelete} onCancel={() => setDeleteId(null)} />
    </div>
  );
}