import { useState } from 'react';
import { Plus, Edit, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBox from '../components/common/SearchBox';
import LotModal from '../components/modals/LotModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatDate, expiryStatus } from '../utils/dates';
import { formatEmplacement } from '../utils/emplacement';

export default function Lots() {
  const { products, deleteLot } = useData();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [edit, setEdit] = useState({ productId: null, lotId: null });
  const [deleteInfo, setDeleteInfo] = useState(null);

  const allLots = [];
  products.filter(p => !p.baseId).forEach(p => {
    (p.lots || []).filter(l => l.stock > 0).forEach((lot, i) => {
      allLots.push({ product: p, lot, fefoRank: i + 1 });
    });
  });
  // Les lots sans date de péremption passent en dernier
  const expiryKey = (e) => (e ? new Date(e).getTime() : 8.64e15);
  allLots.sort((a, b) => expiryKey(a.lot.expiry) - expiryKey(b.lot.expiry));

  const q = search.trim().toLowerCase();
  const matches = (...values) => !q || values.some(v => String(v || '').toLowerCase().includes(q));

  // Recherche sur le produit (nom, code, DCI, code-barres) ET sur le numéro de lot
  const filtered = allLots.filter(l =>
    matches(l.product.name, l.product.id, l.product.dci, l.product.barcode, l.lot.id)
  );

  // Produits trouvés mais sans lot en stock (sinon ils sont invisibles dans la liste)
  const productsWithoutLot = q
    ? products.filter(p =>
        !p.baseId &&
        !(p.lots || []).some(l => l.stock > 0) &&
        matches(p.name, p.id, p.dci, p.barcode)
      )
    : [];

  const handleDelete = async () => {
    if (!deleteInfo) return;
    try {
      await deleteLot(deleteInfo.productId, deleteInfo.lotId);
      showToast('Succès', `Lot « ${deleteInfo.lotId} » supprimé`);
    } catch (err) {
      showToast('Erreur', friendlyDeleteError(err, 'ce lot'), 'error');
    } finally {
      setDeleteInfo(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Lots & Péremption"
        subtitle="Suivi FEFO des lots pharmaceutiques"
        action={
          <button onClick={() => { setEdit({ productId: null, lotId: null }); setModalOpen(true); }}
            className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700">
            <Plus className="w-4 h-4" /> Nouveau lot
          </button>
        }
      />

      <SearchBox value={search} onSearch={setSearch} placeholder="Rechercher un lot..." />

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm overflow-hidden">
        <div className="overflow-auto max-h-[70vh]">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Lot</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Produit</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Emplacement</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Quantité</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Expiration</th>
                {/* 👇 NOUVELLE COLONNE JOURS RESTANTS */}
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Jours restants</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-left font-bold text-white">Statut</th>
                <th className="sticky top-0 z-10 bg-emerald-600 px-4 py-3 text-center font-bold text-white">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ product, lot }, idx) => {
                const hasExpiry = !!lot.expiry;
                const st = hasExpiry ? expiryStatus(lot.expiry) : { label: 'Sans péremption', color: 'text-gray-400' };
                // Calcul des jours restants (aucun pour un produit sans péremption)
                const daysLeft = hasExpiry ? Math.ceil((new Date(lot.expiry) - new Date()) / (1000 * 60 * 60 * 24)) : null;
                
                return (
                  <tr key={idx} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                    <td className="px-4 py-3 font-mono text-emerald-700 font-bold">
                      {lot.id}
                      {lot.promoRate > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded text-[9px] font-bold font-sans">
                          PROMO -{lot.promoRate}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3"><strong className="text-gray-800">{product.name}</strong></td>
                    <td className="px-4 py-3 font-medium text-sky-800">{formatEmplacement([lot.rayon, lot.allee, lot.etagere, lot.casier].some(Boolean) ? lot : product)}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-violet-100 px-2 py-1 font-bold text-violet-700">{lot.stock} ctn</span>
                      {products.filter(c => c.baseId === product.id).map(c => (
                        <div key={c.id} className="mt-1 text-[10px] text-gray-500">
                          = {Math.floor(lot.stock / (c.facteur || 1))} × {c.name}
                          {lot.stock % (c.facteur || 1) > 0 && ` + ${lot.stock % (c.facteur || 1)}`}
                        </div>
                      ))}
                    </td>
                    <td className={`px-4 py-3 ${st.color}`}>{hasExpiry ? formatDate(lot.expiry) : '—'}</td>
                    {/* 👇 NOUVELLE VALEUR JOURS RESTANTS */}
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                        daysLeft === null ? 'bg-gray-100 text-gray-500' :
                        daysLeft < 0 ? 'bg-red-100 text-red-700' :
                        daysLeft <= 30 ? 'bg-red-50 text-red-600' :
                        daysLeft <= 90 ? 'bg-orange-100 text-orange-700' :
                        'bg-emerald-100 text-emerald-700'
                      }`}>
                        {daysLeft === null ? '—' : daysLeft < 0 ? `Expiré (${Math.abs(daysLeft)}j)` : `${daysLeft} j`}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                        !hasExpiry ? 'bg-gray-100 text-gray-600' :
                        st.label === 'Expiré' || st.label === 'Critique' ? 'bg-red-100 text-red-700' :
                        st.label === 'Bientôt' ? 'bg-orange-100 text-orange-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>{st.label}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-1">
                        <button onClick={() => { setEdit({ productId: product.id, lotId: lot.id }); setModalOpen(true); }}
                          className="w-7 h-7 bg-orange-50 text-orange-600 rounded hover:bg-orange-100 flex items-center justify-center">
                          <Edit className="w-3 h-3" />
                        </button>
                        <button onClick={() => setDeleteInfo({ productId: product.id, lotId: lot.id })}
                          className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {productsWithoutLot.map(p => (
                <tr key={`empty-${p.id}`} className="border-t border-amber-200 bg-amber-50/70">
                  <td className="px-4 py-3 text-gray-400">—</td>
                  <td className="px-4 py-3"><strong className="text-gray-800">{p.name}</strong></td>
                  <td className="px-4 py-3 font-medium text-sky-800">{formatEmplacement(p)}</td>
                  <td colSpan={5} className="px-4 py-3 text-gray-500">
                    Aucun lot en stock pour ce produit —{' '}
                    <button
                      onClick={() => { setEdit({ productId: null, lotId: null }); setModalOpen(true); }}
                      className="text-emerald-600 font-semibold hover:underline"
                    >
                      ajouter un lot
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && productsWithoutLot.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-emerald-700">Aucun lot trouvé</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LotModal isOpen={modalOpen} onClose={() => setModalOpen(false)} productId={edit.productId} lotId={edit.lotId} />
      <ConfirmModal
        isOpen={!!deleteInfo}
        title="Supprimer le lot ?"
        message={`Supprimer le lot « ${deleteInfo?.lotId} » de ${products.find(p => p.id === deleteInfo?.productId)?.name || 'ce produit'} ? Son stock sera retiré. Cette action est irréversible.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteInfo(null)}
      />
    </div>
  );
}