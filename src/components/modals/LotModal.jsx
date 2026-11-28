import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';

export default function LotModal({ isOpen, onClose, productId, lotId }) {
  // Assure-toi d'avoir addLot et updateLot dans ton DataContext
  const { products, addLot, updateLot } = useData();
  const { showToast } = useToast();
  const isEdit = !!(productId && lotId);

  const [form, setForm] = useState({ productId: '', productLabel: '', lotNumber: '', quantity: 0, expiry: '', promoRate: 0 });

  // Libellé d'un produit : « Nom — Conditionnement » (+ code si deux produits ont le même libellé)
  const baseLabel = (p) => `${p.name} — ${p.conditionnement || '—'}`;
  const productLabelOf = (p) =>
    products.filter(x => baseLabel(x) === baseLabel(p)).length > 1 ? `${baseLabel(p)} (${p.id})` : baseLabel(p);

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

  const daysLeft = form.expiry
    ? Math.ceil((new Date(form.expiry) - new Date()) / (1000 * 60 * 60 * 24))
    : null;

  // Saisie dans le champ produit : si le texte correspond à un produit de la liste, il est sélectionné
  const handleProductText = (text) => {
    const t = text.trim().toLowerCase();
    const match = t && (
      products.find(p => productLabelOf(p).toLowerCase() === t) ||
      products.find(p => String(p.id).toLowerCase() === t)
    );
    setForm({ ...form, productId: match?.id || '', productLabel: text });
  };

  const handleSave = async () => {
    if (!form.productId || !form.lotNumber || !form.quantity || !form.expiry) {
      showToast('Attention', 'Tous les champs requis', 'error');
      return;
    }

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

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isEdit ? 'Modifier le lot' : 'Ajouter un lot'}
      label="LOT" maxWidth="max-w-xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs">Enregistrer</button>
        </>
      }
    >
      <div className="space-y-4">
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
            {products.map(p => (
              <option key={p.id} value={productLabelOf(p)} label={`${p.id} · Stock ${p.stock || 0}`} />
            ))}
          </datalist>
          {form.productLabel && !form.productId && (
            <div className="mt-1 text-[10px] text-red-600">Choisissez un produit dans la liste.</div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1.5">N° de lot *</label>
            <input value={form.lotNumber} onChange={(e) => setForm({ ...form, lotNumber: e.target.value })}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Quantité *</label>
            <input type="number" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1.5">Date expiration *</label>
            <input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
            {daysLeft !== null && (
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