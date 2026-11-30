import { useState, useEffect, useMemo } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';

// Date du jour au format YYYY-MM-DD (pour l'attribut min du calendrier)
const todayISO = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export default function LotModal({ isOpen, onClose, productId, lotId }) {
  const { products, addLot, updateLot } = useData();
  const { showToast } = useToast();
  const isEdit = !!(productId && lotId);

  const [form, setForm] = useState({
    productId: '', productLabel: '', lotNumber: '',
    quantity: 0, expiry: '', promoRate: 0
  });

  const baseLabel = (p) => `${p.name} — ${p.conditionnement || '—'}`;
  const productLabelOf = (p) =>
    products.filter(x => baseLabel(x) === baseLabel(p)).length > 1
      ? `${baseLabel(p)} (${p.id})`
      : baseLabel(p);

  useEffect(() => {
    if (isEdit) {
      const product = products.find(p => p.id === productId);
      const lot = product?.lots.find(l => l.id === lotId);
      if (product && lot) {
        setForm({
          productId: product.id,
          productLabel: productLabelOf(product),
          lotNumber: lot.id,
          quantity: lot.stock,
          expiry: lot.expiry,
          promoRate: lot.promoRate || 0
        });
      }
    } else {
      setForm({ productId: '', productLabel: '', lotNumber: '', quantity: 0, expiry: '', promoRate: 0 });
    }
  }, [isOpen, productId, lotId, products]);

  // Produit sélectionné
  const selectedProduct = useMemo(
    () => products.find(p => p.id === form.productId) || null,
    [products, form.productId]
  );

  // Somme des stocks de tous les lots existants du produit
  const lotsStock = useMemo(
    () => (selectedProduct?.lots || []).reduce((s, l) => s + (l.stock || 0), 0),
    [selectedProduct]
  );

  // Stock déjà couvert par un lot, en excluant le lot en cours d'édition
  // (pour ne pas "compter deux fois" le lot qu'on modifie)
  const lotsStockExcludingCurrent = useMemo(() => {
    if (!selectedProduct) return 0;
    if (!isEdit) return lotsStock;
    return (selectedProduct.lots || [])
      .filter(l => l.id !== lotId)
      .reduce((s, l) => s + (l.stock || 0), 0);
  }, [selectedProduct, lotsStock, isEdit, lotId]);

  // Reste hors lot (peut être négatif si désync, on borne à 0)
  const stockSansLot = useMemo(() => {
    if (!selectedProduct) return 0;
    const diff = (selectedProduct.stock || 0) - lotsStock;
    return diff > 0 ? diff : 0;
  }, [selectedProduct, lotsStock]);

  // ⚠️ Quantité maximale autorisée pour ce lot :
  //   - Création : stock produit - lots existants (reste hors lot)
  //   - Édition : stock actuel du lot + reste hors lot
  const maxQuantity = useMemo(() => {
    if (!selectedProduct) return 0;
    const stockProduit = selectedProduct.stock || 0;
    if (isEdit) {
      return Math.max(0, stockProduit - lotsStockExcludingCurrent);
    }
    return Math.max(0, stockProduit - lotsStock);
  }, [selectedProduct, isEdit, lotsStock, lotsStockExcludingCurrent]);

  // Le produit n'a aucun lot en cours
  const hasNoActiveLot = useMemo(
    () => !!selectedProduct && (selectedProduct.lots || []).every(l => (l.stock || 0) <= 0),
    [selectedProduct]
  );

  // Tout le stock est déjà loté (création impossible)
  const allStockAlreadyLotted =
    !!selectedProduct && !isEdit && maxQuantity <= 0 && (selectedProduct.stock || 0) > 0;

  const daysLeft = form.expiry
    ? Math.ceil((new Date(form.expiry) - new Date()) / (1000 * 60 * 60 * 24))
    : null;

  // Date minimale autorisée : aujourd'hui
  const minExpiry = todayISO();

  const handleProductText = (text) => {
    const t = text.trim().toLowerCase();
    const match = t && (
      products.find(p => productLabelOf(p).toLowerCase() === t) ||
      products.find(p => String(p.id).toLowerCase() === t)
    );
    setForm({ ...form, productId: match?.id || '', productLabel: text });
  };

  // Saisie quantité bornée à maxQuantity
  const handleQuantityChange = (raw) => {
    if (raw === '') {
      setForm(f => ({ ...f, quantity: '' }));
      return;
    }
    const n = Number(raw);
    if (Number.isNaN(n)) return;
    // On laisse l'utilisateur taper, mais on borne à maxQuantity
    const clamped = maxQuantity > 0 ? Math.min(Math.max(n, 0), maxQuantity) : n;
    setForm(f => ({ ...f, quantity: clamped }));
  };

  const handleSave = async () => {
    // 1) Champs requis
    if (!form.productId || !form.lotNumber || !form.quantity || !form.expiry) {
      showToast('Attention', 'Tous les champs requis', 'error');
      return;
    }

    // 2) Date d'expiration non passée
    if (form.expiry < minExpiry) {
      showToast('Attention', 'La date d’expiration ne peut pas être dans le passé', 'error');
      return;
    }

    // 3) Quantité dans la limite du stock disponible hors lots
    const qty = Number(form.quantity) || 0;
    if (qty <= 0) {
      showToast('Attention', 'La quantité doit être supérieure à 0', 'error');
      return;
    }
    if (qty > maxQuantity) {
      showToast(
        'Attention',
        `La quantité ne peut pas dépasser le stock disponible (${maxQuantity} ctn hors lot).`,
        'error'
      );
      return;
    }

    // 4) Promotion valide
    const promoRate = Number(form.promoRate) || 0;
    if (promoRate < 0 || promoRate > 100) {
      showToast('Attention', 'La promotion doit être comprise entre 0 et 100 %', 'error');
      return;
    }

    try {
      if (isEdit) {
        await updateLot(productId, lotId, form);
        showToast('Succès', 'Lot modifié');
      } else {
        await addLot(form);
        showToast('Succès', 'Lot ajouté');
      }
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  // Désactivation du bouton Enregistrer si conditions non remplies
  const canSave =
    !!form.productId &&
    !!form.lotNumber &&
    Number(form.quantity) > 0 &&
    Number(form.quantity) <= maxQuantity &&
    !!form.expiry &&
    form.expiry >= minExpiry;

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isEdit ? 'Modifier le lot' : 'Ajouter un lot'}
      label="LOT" maxWidth="max-w-xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className={`px-4 py-2 rounded-lg text-xs text-white ${
              canSave ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-gray-300 cursor-not-allowed'
            }`}
          >
            Enregistrer
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* CHAMP PRODUIT */}
        <div>
          <label className="block text-xs font-medium mb-1.5">Produit *</label>
          <input
            list="lot-products"
            value={form.productLabel}
            onChange={(e) => handleProductText(e.target.value)}
            placeholder="Rechercher ou sélectionner un produit..."
            autoComplete="off"
            className={`w-full h-10 px-3 border rounded-lg text-xs ${
              form.productLabel && !form.productId ? 'border-red-300 bg-red-50' : 'border-gray-200'
            }`}
          />
          <datalist id="lot-products">
            {products.map(p => {
              const pLotsStock = (p.lots || []).reduce((s, l) => s + (l.stock || 0), 0);
              const reste = (p.stock || 0) - pLotsStock;
              const suffixe = reste > 0
                ? ` · hors lot : ${reste}`
                : pLotsStock > 0 ? ' · loté' : ' · aucun lot';
              return (
                <option
                  key={p.id}
                  value={productLabelOf(p)}
                  label={`${p.id} · Stock ${p.stock || 0}${suffixe}`}
                />
              );
            })}
          </datalist>
          {form.productLabel && !form.productId && (
            <div className="mt-1 text-[10px] text-red-600">Choisissez un produit dans la liste.</div>
          )}

          {/* ENCART STOCK DU PRODUIT SÉLECTIONNÉ */}
          {selectedProduct && (
            <div className="mt-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-gray-600">
                  Stock total produit :{' '}
                  <strong className="text-emerald-700">{selectedProduct.stock || 0} ctn</strong>
                </span>
                <span className="text-gray-600">
                  Déjà en lots :{' '}
                  <strong className="text-sky-700">{lotsStock} ctn</strong>
                </span>
                {stockSansLot > 0 && (
                  <span className="text-orange-700 font-semibold">
                    ⚠ {stockSansLot} ctn sans lot
                  </span>
                )}
              </div>
              {hasNoActiveLot && (
                <p className="mt-1 text-[10px] text-amber-700 font-semibold">
                  Ce produit n'a aucun lot en cours : saisissez le lot ci-dessous pour
                  couvrir {stockSansLot > 0 ? `${stockSansLot} ctn` : 'le stock'}.
                </p>
              )}
              {allStockAlreadyLotted && (
                <p className="mt-1 text-[10px] text-red-700 font-semibold">
                  Tout le stock de ce produit est déjà couvert par des lots. Pour ajouter du stock,
                  passez par un achat ou supprimez un lot existant.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1.5">N° de lot *</label>
            <input value={form.lotNumber} onChange={(e) => setForm({ ...form, lotNumber: e.target.value })}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Quantité *{' '}
              {selectedProduct && (
                <span className="font-normal text-gray-400">
                  (max {maxQuantity} ctn)
                </span>
              )}
            </label>
            <input
              type="number"
              min={0}
              max={maxQuantity > 0 ? maxQuantity : undefined}
              value={form.quantity}
              onChange={(e) => handleQuantityChange(e.target.value)}
              className={`w-full h-10 px-3 border rounded-lg text-xs ${
                Number(form.quantity) > maxQuantity ? 'border-red-400 bg-red-50' : 'border-gray-200'
              }`}
            />
            {selectedProduct && Number(form.quantity) > maxQuantity && (
              <p className="text-[10px] mt-1 text-red-600 font-semibold">
                Maximum autorisé : {maxQuantity} ctn (reste hors lot).
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1.5">Date expiration *</label>
            <input
              type="date"
              min={minExpiry}
              value={form.expiry}
              onChange={(e) => setForm({ ...form, expiry: e.target.value })}
              className={`w-full h-10 px-3 border rounded-lg text-xs ${
                form.expiry && form.expiry < minExpiry ? 'border-red-400 bg-red-50' : 'border-gray-200'
              }`}
            />
            {form.expiry && form.expiry < minExpiry && (
              <p className="text-[10px] mt-1 text-red-600 font-semibold">
                La date ne peut pas être dans le passé.
              </p>
            )}
            {daysLeft !== null && form.expiry >= minExpiry && (
              <p className={`text-[10px] mt-1 font-semibold ${daysLeft <= 90 ? 'text-orange-600' : 'text-gray-400'}`}>
                {daysLeft < 0 ? `Expiré depuis ${Math.abs(daysLeft)} j` : `Expire dans ${daysLeft} jours`}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Promotion (%)</label>
            <input type="number" min={0} max={100} step="0.5" value={form.promoRate}
              onChange={(e) => setForm({ ...form, promoRate: e.target.value === '' ? '' : Number(e.target.value) })}
              placeholder="0"
              className="w-full h-10 px-3 border border-orange-200 bg-orange-50 rounded-lg text-xs font-bold text-orange-600" />
            <p className="text-[10px] mt-1 text-gray-400">Pour écouler ce lot avant péremption. 0 = pas de promo.</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}