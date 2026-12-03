import { useState } from 'react';
import { Plus, Eye, Edit, Trash2, ShoppingCart, User } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBar from '../components/common/SearchBar';
import MiniStat from '../components/common/MiniStat';
import PurchaseModal from '../components/modals/PurchaseModal';
import PurchaseDetailModal from '../components/modals/PurchaseDetailModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatMoney } from '../utils/format';
import { formatDate } from '../utils/dates';

// Taux de TVA d'un achat : 0 est une vraie valeur (achat sans TVA).
// On n'utilise 20 % que si le taux n'est pas renseigné.
const purchaseTva = (p) => {
  const n = Number(p.tvaRate);
  return p.tvaRate == null || p.tvaRate === '' || Number.isNaN(n) ? 20 : n;
};

// Totaux d'un achat : la TVA se calcule ligne par ligne (TVA propre à chaque produit),
// avec la TVA globale de l'achat pour les anciens achats sans TVA par ligne.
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

  const filtered = purchases.filter(p =>
    (p.number || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.supplier || '').toLowerCase().includes(search.toLowerCase())
  );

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
          <button onClick={() => { setEdit(null); setModalOpen(true); }}
            className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700 shadow-sm transition-colors">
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

      <div className="mb-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Rechercher un achat..." />
      </div>

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white">N° Facture</th>
                <th className="px-4 py-3 text-left font-bold text-white">Date</th>
                <th className="px-4 py-3 text-left font-bold text-white">Fournisseur</th>
                <th className="px-4 py-3 text-left font-bold text-white">Produits</th>
                <th className="px-4 py-3 text-left font-bold text-white">Cartons</th>
                <th className="px-4 py-3 text-left font-bold text-white">Total HT</th>
                <th className="px-4 py-3 text-left font-bold text-white">TVA</th>
                <th className="px-4 py-3 text-left font-bold text-white">Total TTC</th>
                <th className="px-4 py-3 text-left font-bold text-white">Utilisateur</th>
                <th className="px-4 py-3 text-left font-bold text-white">Statut</th>
                <th className="px-4 py-3 text-center font-bold text-white">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-500">
                    <ShoppingCart className="w-12 h-12 mx-auto text-emerald-200 mb-2" />
                    Aucun achat enregistré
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
                        <div className="flex items-center gap-1">
                          <User className="w-3 h-3 text-emerald-600" />
                          <span className="text-gray-600">{p.userName || 'Inconnu'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                          p.status === 'Reçu' ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200' :
                          p.status === 'En attente' ? 'bg-orange-100 text-orange-700 ring-1 ring-orange-200' : 'bg-red-100 text-red-700 ring-1 ring-red-200'
                        }`}>{p.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-center gap-1">
                          <button onClick={() => setDetail(p)} className="w-7 h-7 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 flex items-center justify-center" title="Détails">
                            <Eye className="w-3 h-3" />
                          </button>
                          <button onClick={() => { setEdit(p); setModalOpen(true); }} className="w-7 h-7 bg-orange-50 text-orange-600 rounded hover:bg-orange-100 flex items-center justify-center" title="Modifier">
                            <Edit className="w-3 h-3" />
                          </button>
                          <button onClick={() => setDeleteId(p.id)} className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center" title="Supprimer">
                            <Trash2 className="w-3 h-3" />
                          </button>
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

      {/* On repasse à l'appel de PurchaseModal standard */}
      <PurchaseModal 
        isOpen={modalOpen} 
        onClose={() => setModalOpen(false)} 
        purchase={edit} 
      />
      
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