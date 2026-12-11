import { useState, useMemo, Fragment } from 'react';
import { Plus, Edit, Trash2, Upload, FileDown, PackagePlus, ClipboardCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { useData, productLocations } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useDebounce } from '../hooks/useDebounce';
import { friendlyDeleteError } from '../utils/Errors';
import PageHeader from '../components/common/PageHeader';
import SearchBox from '../components/common/SearchBox';
import ProductModal from '../components/modals/ProductModal';
import ImportProductsModal from '../components/modals/ImportProductsModal';
import LotModal from '../components/modals/LotModal';
import QuickInventoryModal from '../components/modals/QuickInventoryModal';
import ExportCatalogueModal from '../components/modals/ExportCatalogueModal';
import ConfirmModal from '../components/common/ConfirmModal';
import { formatMoney } from '../utils/format';
import { PRODUCT_TYPES } from '../utils/productTypes';
import { typeColor, getPromoInfo } from '../utils/productDisplay';
import { PRICE_TIERS, getPriceForTier } from '../utils/pricing';

// Titres courts des 4 niveaux de prix
const TIER_LABELS = {
  revendeur: 'Revendeur',
  discount5: 'mahasoa vaovao',
  discount10: 'salfa vohemar',
  retail: 'Détail'
};

const PAGE_SIZE = 50;

// Classes communes de l'en-tête : collé en haut pendant le défilement de la page
const th = 'sticky top-0 z-20 px-4 py-3 font-bold';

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
  const [lotProductId, setLotProductId] = useState(null);
  const [inventoryProduct, setInventoryProduct] = useState(null);
  const [page, setPage] = useState(1);

  // ⚡ Debounce : la liste n'est recalculée qu'après 300 ms sans frappe
  const debouncedSearch = useDebounce(search, 300);

  // ⚡ useMemo : recalcul uniquement si products / search / filterType changent
  const filtered = useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim();
    return products
      .filter(p => {
        const matchSearch = !q ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.id || '').toLowerCase().includes(q);
        return matchSearch && (!filterType || p.type === filterType);
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base', numeric: true }));
  }, [products, debouncedSearch, filterType]);

  // ⚡ Prix mémoïsés : évite 4 appels à getPriceForTier par produit à chaque rendu
  const priceCache = useMemo(() => {
    const cache = new Map();
    for (const p of filtered) {
      cache.set(p.id, PRICE_TIERS.map(t => getPriceForTier(p, t.id)));
    }
    return cache;
  }, [filtered]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  // Réinitialise la page à 1 quand la recherche/le filtre change
  if (page !== currentPage) setPage(currentPage);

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

      <SearchBox value={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder="Rechercher un produit...">
        <select
          value={filterType}
          onChange={(e) => { setFilterType(e.target.value); setPage(1); }}
          className="h-10 px-3 bg-white border border-emerald-200 rounded-lg text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        >
          <option value="">Tous les types</option>
          {PRODUCT_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
      </SearchBox>

      {/* Compteur de résultats */}
      <div className="mb-3 text-xs text-gray-500">
        <strong>{filtered.length}</strong> produit(s) trouvé(s)
        {filtered.length > PAGE_SIZE && (
          <span> — page <strong>{currentPage}</strong> / {totalPages}</span>
        )}
      </div>

      {/* Pas d'overflow ici, sinon le sticky ne suit plus la page */}
      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div>
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className={`${th} bg-emerald-600 text-left text-white rounded-tl-2xl`}>Code</th>
                <th className={`${th} bg-emerald-600 text-left text-white`}>Produit</th>
                <th className={`${th} bg-emerald-600 text-left text-white`}>Type</th>
                <th className={`${th} bg-emerald-600 text-left text-white`}>Cond.</th>
                <th className={`${th} bg-emerald-600 text-left text-white`}>Prix achat</th>
                <th className={`${th} bg-emerald-600 text-left text-white`}>TVA</th>

                {PRICE_TIERS.map(t => {
                  const isDiscount = t.id === 'discount5' || t.id === 'discount10';
                  return (
                    <Fragment key={t.id}>
                    <th
                      title={t.hint}
                      className={`${th} text-left whitespace-nowrap ${
                        isDiscount
                          ? 'text-orange-800 bg-orange-100'
                          : t.id === 'retail'
                            ? 'text-emerald-800 bg-emerald-100'
                            : 'text-white bg-emerald-600'
                      }`}
                    >
                      {TIER_LABELS[t.id] || t.label}
                    </th>
                    {/* ⚡ Colonne Somava (revendeur +10 %), juste après Revendeur */}
                    {t.id === 'revendeur' && (
                      <th title="Revendeur +10 %" className={`${th} text-left whitespace-nowrap text-sky-800 bg-sky-100`}>
                        Somava
                      </th>
                    )}
                    </Fragment>
                  );
                })}

                <th
                  className={`${th} text-left text-emerald-800 bg-emerald-100`}
                  title="Somme des quantités de tous les lots du produit"
                >
                  Stock réel (lots)
                </th>
                <th className={`${th} text-left text-orange-800 bg-orange-100`} title="Modifiable depuis la page Lots">Promo</th>
                <th className={`${th} text-left text-sky-800 bg-sky-100`} title="Modifiable depuis la page Lots">Emplacement</th>
                <th className={`${th} bg-emerald-600 text-center text-white rounded-tr-2xl`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map(p => {
                const lotsStock = (p.lots || []).reduce((s, l) => s + (l.stock || 0), 0);
                const stockProduit = p.stock || 0;
                const horsLot = stockProduit - lotsStock;
                const prices = priceCache.get(p.id) || [];

                return (
                  <tr
                    key={p.id}
                    className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono text-emerald-700 font-bold whitespace-nowrap">{p.id}</div>
                      <div className="mt-1.5 flex gap-1">
                        <button
                          type="button"
                          onClick={() => setLotProductId(p.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded-md text-[10px] font-bold hover:bg-emerald-700 whitespace-nowrap"
                          title="Ajouter un lot à ce produit"
                        >
                          <PackagePlus className="w-3 h-3" /> Lot
                        </button>
                        <button
                          type="button"
                          onClick={() => setInventoryProduct(p)}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-sky-600 text-white rounded-md text-[10px] font-bold hover:bg-sky-700 whitespace-nowrap"
                          title="Faire l'inventaire de ce produit"
                        >
                          <ClipboardCheck className="w-3 h-3" /> Inventaire
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3"><strong className="text-gray-800">{p.name}</strong></td>
                    <td className={`px-4 py-3 font-semibold ${typeColor(p.type)}`}>{p.type || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-semibold border border-emerald-100">
                        {p.conditionnement || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{formatMoney(p.buyPrice)}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 bg-sky-50 text-sky-700 rounded-full text-[10px] font-bold border border-sky-100 whitespace-nowrap">
                        {Number(p.tva ?? 0)} %
                      </span>
                    </td>

                    {PRICE_TIERS.map((t, idx) => {
                      const isDiscount = t.id === 'discount5' || t.id === 'discount10';
                      return (
                        <Fragment key={t.id}>
                        <td
                          className={`px-4 py-3 whitespace-nowrap ${
                            t.id === 'retail'
                              ? 'font-bold text-emerald-700 bg-emerald-50'
                              : isDiscount
                                ? 'text-orange-700 bg-orange-50'
                                : 'text-gray-700'
                          }`}
                        >
                          {formatMoney(prices[idx] || 0)}
                        </td>
                        {t.id === 'revendeur' && (
                          <td className="px-4 py-3 whitespace-nowrap font-semibold text-sky-700 bg-sky-50">
                            {formatMoney(
                              Number(p.priceSomava) ||
                              Math.round((Number(p.priceRevendeur) || prices[idx] || 0) * 1.10)
                            )}
                          </td>
                        )}
                        </Fragment>
                      );
                    })}

                    <td className="px-4 py-3 bg-emerald-50">
                      <div className="flex flex-col gap-1 leading-tight">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-gray-500">En lots :</span>
                          <strong className={lotsStock <= 0 ? 'text-red-600' : lotsStock < 5 ? 'text-orange-600' : 'text-emerald-800'}>
                            {lotsStock} ctn
                          </strong>
                        </div>
                        <div
                          className={`flex items-center gap-1 pt-1 border-t ${
                            horsLot > 0 ? 'border-orange-200' : horsLot < 0 ? 'border-red-200' : 'border-emerald-100'
                          }`}
                          title={horsLot > 0
                            ? `Stock produit (${stockProduit}) supérieur à la somme des lots (${lotsStock}) : ${horsLot} ctn non couvertes par un lot`
                            : horsLot < 0
                              ? `Attention : somme des lots (${lotsStock}) supérieure au stock produit (${stockProduit}) — désynchronisation`
                              : 'Tout le stock est couvert par des lots'}
                        >
                          <span className="text-[10px] text-gray-500">Sans lot :</span>
                          <strong className={`text-[11px] ${
                            horsLot > 0 ? 'text-orange-600' : horsLot < 0 ? 'text-red-600' : 'text-gray-400'
                          }`}>
                            {horsLot} ctn{horsLot < 0 ? ' (désync)' : ''}
                          </strong>
                          {horsLot > 0 && (
                            <button
                              type="button"
                              onClick={() => setLotProductId(p.id)}
                              className="ml-1 px-1.5 py-0.5 bg-orange-500 text-white rounded text-[9px] font-bold hover:bg-orange-600"
                              title="Créer un lot pour ce reste"
                            >
                              + Lot
                            </button>
                          )}
                        </div>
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
                    <td className="px-4 py-3 bg-sky-50 text-sky-800 font-medium">{productLocations(p).join(' · ') || '—'}</td>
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

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-emerald-100">
            <span className="text-xs text-gray-500">
              Page <strong>{currentPage}</strong> / {totalPages}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="h-8 px-3 bg-white border border-gray-200 rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3 h-3" /> Précédent
              </button>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="h-8 px-3 bg-white border border-gray-200 rounded-lg text-xs font-semibold flex items-center gap-1 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Suivant <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ProductModal isOpen={modalOpen} onClose={() => setModalOpen(false)} product={editProduct} />
      <ImportProductsModal isOpen={importOpen} onClose={() => setImportOpen(false)} />
      <ExportCatalogueModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />
      <LotModal isOpen={!!lotProductId} onClose={() => setLotProductId(null)} defaultProductId={lotProductId} />
      <QuickInventoryModal
        isOpen={!!inventoryProduct}
        onClose={() => setInventoryProduct(null)}
        product={inventoryProduct ? products.find(x => x.id === inventoryProduct.id) || inventoryProduct : null}
      />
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