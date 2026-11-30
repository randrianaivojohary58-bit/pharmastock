import { useState } from 'react';
import { Plus, Edit, Trash2, Upload, FileDown } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBar from '../components/common/SearchBar';
import ProductModal from '../components/modals/ProductModal';
import ImportProductsModal from '../components/modals/ImportProductsModal';
import ExportCatalogueModal from '../components/modals/ExportCatalogueModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatMoney } from '../utils/format';
import { formatEmplacement } from '../utils/emplacement';
import { PRODUCT_TYPES } from '../utils/productTypes';
import { typeColor, getPromoInfo } from '../utils/productDisplay';

export default function Produits() {
  const { products, deleteProduct } = useData();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [deleteId, setDeleteId] = useState(null);

  // Liste triée par ordre alphabétique du nom
  const filtered = products
    .filter(p => {
      const matchSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.id.toLowerCase().includes(search.toLowerCase());
      return matchSearch && (!filterType || p.type === filterType);
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base', numeric: true }));

  const handleDelete = async () => {
    if (!deleteId) return;
    const name = products.find(p => p.id === deleteId)?.name || deleteId;
    try {
      await deleteProduct(deleteId);
      showToast('Succès', `Produit « ${name} » supprimé`);
    } catch (err) {
      showToast('Erreur', friendlyDeleteError(err, 'ce produit'), 'error');
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Produits"
        subtitle="Gestion du catalogue pharmaceutique"
        action={
          <div className="flex gap-2">
            <button
              onClick={() => setExportOpen(true)}
              className="h-10 px-4 bg-white border border-emerald-300 text-emerald-700 rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-50"
              title="Exporter le catalogue en PDF"
            >
              <FileDown className="w-4 h-4" /> Exporter PDF
            </button>
            <button
              onClick={() => setImportOpen(true)}
              className="h-10 px-4 bg-white border border-emerald-300 text-emerald-700 rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-50"
            >
              <Upload className="w-4 h-4" /> Importer
            </button>
            <button
              onClick={() => { setEditProduct(null); setModalOpen(true); }}
              className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700"
            >
              <Plus className="w-4 h-4" /> Nouveau produit
            </button>
          </div>
        }
      />

      <div className="flex gap-3 mb-4">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Rechercher un produit..."
        />
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="h-10 px-3 bg-white border border-emerald-200 rounded-lg text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        >
          <option value="">Tous les types</option>
          {PRODUCT_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white">Code</th>
                <th className="px-4 py-3 text-left font-bold text-white">Produit</th>
                <th className="px-4 py-3 text-left font-bold text-white">Type</th>
                <th className="px-4 py-3 text-left font-bold text-white">Cond.</th>
                <th className="px-4 py-3 text-left font-bold text-white">Prix achat</th>
                <th className="px-4 py-3 text-left font-bold text-white">Prix vente</th>
                <th className="px-4 py-3 text-left font-bold text-white">P. Grossiste</th>
                <th className="px-4 py-3 text-left font-bold text-white">P. Revendeur</th>
                <th
                  className="px-4 py-3 text-left font-bold text-emerald-800 bg-emerald-100"
                  title="Somme des quantités de tous les lots du produit"
                >
                  Stock réel (lots)
                </th>
                <th className="px-4 py-3 text-left font-bold text-orange-800 bg-orange-100" title="Modifiable depuis la page Lots">Promo</th>
                <th className="px-4 py-3 text-left font-bold text-sky-800 bg-sky-100" title="Modifiable depuis la page Lots">Emplacement</th>
                <th className="px-4 py-3 text-center font-bold text-white">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => {
                const lotsStock = (p.lots || []).reduce((s, l) => s + (l.stock || 0), 0);
                const stockProduit = p.stock || 0;
                const horsLot = stockProduit - lotsStock;

                return (
                  <tr
                    key={p.id}
                    className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{p.id}</td>
                    <td className="px-4 py-3"><strong className="text-gray-800">{p.name}</strong></td>
                    <td className={`px-4 py-3 font-semibold ${typeColor(p.type)}`}>{p.type || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-semibold border border-emerald-100">
                        {p.conditionnement || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{formatMoney(p.buyPrice)}</td>
                    <td className="px-4 py-3 font-bold text-emerald-700">{formatMoney(p.price)}</td>
                    <td className="px-4 py-3 text-gray-600">{formatMoney(p.priceGrossiste || p.price)}</td>
                    <td className="px-4 py-3 text-gray-600">{formatMoney(p.priceRevendeur || p.price)}</td>
                    <td className="px-4 py-3 bg-emerald-50">
                      <div className="flex flex-col leading-tight">
                        <strong className={lotsStock <= 0 ? 'text-red-600' : lotsStock < 5 ? 'text-orange-600' : 'text-emerald-800'}>
                          {lotsStock} ctn
                        </strong>
                        {horsLot !== 0 && (
                          <span
                            className={`text-[10px] font-semibold ${horsLot > 0 ? 'text-orange-600' : 'text-red-600'}`}
                            title={horsLot > 0
                              ? `Stock produit (${stockProduit}) supérieur à la somme des lots (${lotsStock}) : ${horsLot} ctn non couvertes par un lot`
                              : `Attention : somme des lots (${lotsStock}) supérieure au stock produit (${stockProduit}) — désynchronisation`}
                          >
                            {horsLot > 0 ? `+${horsLot} hors lot` : `${horsLot} désync`}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 bg-orange-50">
                      {(() => {
                        const promo = getPromoInfo(p);
                        if (!promo) return <span className="text-gray-400">—</span>;
                        return (
                          <span title={promo.detail} className="inline-flex items-center gap-1">
                            <span className="px-2 py-1 bg-orange-500 text-white rounded-full text-[10px] font-bold">-{promo.max}%</span>
                            {promo.count > 1 && <span className="text-[10px] text-orange-700 font-semibold">{promo.count} lots</span>}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 bg-sky-50 text-sky-800 font-medium">{formatEmplacement(p)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-1">
                        <button
                          onClick={() => { setEditProduct(p); setModalOpen(true); }}
                          className="w-7 h-7 bg-orange-50 text-orange-600 rounded hover:bg-orange-100 flex items-center justify-center"
                          title="Modifier"
                        >
                          <Edit className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => setDeleteId(p.id)}
                          className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ProductModal isOpen={modalOpen} onClose={() => setModalOpen(false)} product={editProduct} />
      <ImportProductsModal isOpen={importOpen} onClose={() => setImportOpen(false)} />
      <ExportCatalogueModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />
      <ConfirmModal
        isOpen={!!deleteId}
        title="Supprimer le produit ?"
        message={`Voulez-vous vraiment supprimer « ${products.find(p => p.id === deleteId)?.name || deleteId} » ? Cette action est irréversible.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}