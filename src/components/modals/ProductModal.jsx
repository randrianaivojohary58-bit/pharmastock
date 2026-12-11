import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { AlertCircle } from 'lucide-react';
import { PRODUCT_TYPES } from '../../utils/productTypes';
import { generateCode } from '../../utils/productCode';
import { roundToNearestThousand } from '../../utils/pricing';

// ⚡ "Pièce" ajouté en tête de liste
const CONDS = [
  'Pièce',
  'Chassie (carton)',
  'Boîte',
  'Flacon',
  'Tube',
  'Sachet',
  'Ampoule',
  'Pot',
  'Blister',
  'Étui'
];

// ⚡ Types ajoutés (s'ajoutent à la liste PRODUCT_TYPES sans doublon)
const EXTRA_TYPES = ['Comprimé vaginal', 'Inhalateur'];
const ALL_TYPES = [...PRODUCT_TYPES, ...EXTRA_TYPES.filter(t => !PRODUCT_TYPES.includes(t))];

// Taux de majoration en cascade depuis le prix revendeur
const RATE_SOMAVA = 0.10; // Somava        = revendeur × 1.10
const RATE_5 = 0.15;      // mahasoa vaovao = revendeur × 1.15
const RATE_10 = 0.21;     // salfa vohema   = revendeur × 1.21

const EMPTY_FORM = {
  code: '', name: '', type: PRODUCT_TYPES[0], conditionnement: 'Boîte',
  category: '', tva: 0, buyPrice: 0, price: 0, priceGrossiste: 0, priceRevendeur: 0, priceSomava: 0, priceDiscount5: 0, priceDiscount10: 0,
  rayon: '', allee: '', etagere: '', casier: '',
  baseId: '', facteur: 1
};

export default function ProductModal({ isOpen, onClose, product }) {
  const { products, settings, addProduct, updateProduct } = useData();
  const defaultTva = Number(settings?.tvaRate ?? 0);
  const { showToast } = useToast();
  const isEdit = !!product;

  const [form, setForm] = useState(EMPTY_FORM);
  const [codeTouched, setCodeTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const isExistingProduct = !isEdit && products.some(p => p.id === form.code);

  useEffect(() => {
    setCodeTouched(false);
    if (product) {
      setForm({
        code: product.id, name: product.name, type: product.type,
        conditionnement: product.conditionnement || 'Boîte',
        category: product.category || '', tva: product.tva,
        buyPrice: product.buyPrice, price: product.price,
        priceGrossiste: product.priceGrossiste || product.price || 0,
        priceRevendeur: product.priceRevendeur || product.price || 0,
        priceSomava: product.priceSomava || 0,
        priceDiscount5: product.priceDiscount5 || 0,
        priceDiscount10: product.priceDiscount10 || 0,
        rayon: product.rayon || '', allee: product.allee || '',
        etagere: product.etagere || '', casier: product.casier || '',
        baseId: product.baseId || '', facteur: product.facteur || 1
      });
    } else {
      setForm({ ...EMPTY_FORM, tva: defaultTva });
    }
  }, [product, isOpen]);

  const productNames = [...new Set(products.map(p => p.name))].sort();

  const isBaseOfOthers = isEdit && products.some(p => p.baseId === product.id);
  const baseOptions = products
    .filter(p => !p.baseId && p.id !== form.code)
    .sort((a, b) => a.name.localeCompare(b.name));
  const selectedBase = products.find(p => p.id === form.baseId);

  const typeOptions = !form.type || ALL_TYPES.includes(form.type)
    ? ALL_TYPES
    : [form.type, ...ALL_TYPES];

  const handleNameChange = (value) => {
    setForm(f => ({
      ...f,
      name: value,
      ...(!isEdit && !codeTouched ? { code: generateCode(value) } : {})
    }));
  };

  const handleRevendeurChange = (value) => {
    const rev = Number(value) || 0;
    setForm(f => ({
      ...f,
      priceRevendeur: rev,
      priceSomava: Math.round(rev * (1 + RATE_SOMAVA)),
      priceDiscount5: Math.round(rev * (1 + RATE_5)),
      priceDiscount10: Math.round(rev * (1 + RATE_10))
    }));
  };

  const handleSave = async () => {
    if (saving) return;
    if (!form.code.trim() || !form.name.trim()) {
      showToast('Attention', 'Code et nom requis', 'error');
      return;
    }
    if (isExistingProduct) {
      showToast('Attention', 'Ce code existe déjà. Pour ajouter du stock, utilisez la page Lots.', 'error');
      return;
    }
    if (form.baseId && (!Number.isInteger(Number(form.facteur)) || Number(form.facteur) < 1)) {
      showToast('Attention', 'Le nombre d\'unités de base doit être un entier d\'au moins 1', 'error');
      return;
    }

    const payload = { ...form, price: Number(form.price) || Number(form.priceRevendeur) || 0 };

    setSaving(true);
    try {
      if (isEdit) {
        await updateProduct(product.id, payload);
        showToast('Succès', 'Produit modifié');
      } else {
        await addProduct({ ...payload, stock: 0, expiry: '' });
        showToast('Succès', 'Produit ajouté');
      }
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const revNum = Number(form.priceRevendeur) || 0;
  const calcSom = Math.round(revNum * (1 + RATE_SOMAVA));
  const calc5 = Math.round(revNum * (1 + RATE_5));
  const calc10 = Math.round(revNum * (1 + RATE_10));

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isEdit ? 'Modifier le produit' : 'Ajouter un produit'} label="PRODUIT"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">

        {/* CODE */}
        <div>
          <label className="block text-xs font-medium mb-1.5">Code * {!isEdit && <span className="font-normal text-gray-400">(généré depuis le nom)</span>}</label>
          <input
            value={form.code}
            onChange={(e) => {
              setCodeTouched(e.target.value !== '');
              setForm({ ...form, code: e.target.value });
            }}
            disabled={isEdit}
            placeholder="Ex. PAR-SP-125-ML-NCPC"
            className={`w-full h-10 px-3 border rounded-lg text-xs disabled:bg-gray-50 ${
              isExistingProduct ? 'border-orange-400 bg-orange-50' : 'border-gray-200'
            }`}
          />
          {isExistingProduct && (
            <p className="text-[10px] text-orange-600 font-bold mt-1 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" /> Ce code existe déjà. Choisissez un autre code.
            </p>
          )}
        </div>

        {/* NOM */}
        <div>
          <label className="block text-xs font-medium mb-1.5">Nom * (choisir ou saisir)</label>
          <input
            list="product-names"
            value={form.name}
            onChange={(e) => handleNameChange(e.target.value)}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs"
            placeholder="Rechercher ou saisir un nouveau nom..."
          />
          <datalist id="product-names">
            {productNames.map(name => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5">Type *</label>
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs">
            {typeOptions.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Conditionnement *</label>
          <select value={form.conditionnement} onChange={(e) => setForm({ ...form, conditionnement: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs">
            {CONDS.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Catégorie</label>
          <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">TVA *</label>
          <select value={form.tva} onChange={(e) => setForm({ ...form, tva: Number(e.target.value) })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs">
            <option value={0}>0%</option><option value={10}>10%</option><option value={20}>20%</option>
          </select>
        </div>

        {/* PRIX */}
        <div>
          <label className="block text-xs font-medium mb-1.5">Prix achat *</label>
          <input type="number" value={form.buyPrice} onChange={(e) => setForm({ ...form, buyPrice: Number(e.target.value) })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Prix Revendeur (base de calcul) *</label>
          <input
            type="number"
            value={form.priceRevendeur}
            onChange={(e) => handleRevendeurChange(e.target.value)}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs font-bold"
          />
          <p className="text-[10px] text-emerald-700 font-semibold mt-1">
            Détail affiché : {roundToNearestThousand(revNum).toLocaleString('fr-FR')} Ar (revendeur arrondi vers le haut)
          </p>
        </div>

        {/* Somava */}
        <div>
          <label className="block text-xs font-medium mb-1.5">
            Prix Somava <span className="font-normal text-gray-400">(revendeur +10 %)</span>
          </label>
          <input
            type="number"
            value={form.priceSomava || ''}
            onChange={(e) => setForm({ ...form, priceSomava: e.target.value === '' ? 0 : Number(e.target.value) })}
            placeholder={`Calculé : ${calcSom}`}
            className="w-full h-10 px-3 border border-sky-200 bg-sky-50 rounded-lg text-xs font-bold"
          />
          <p className="text-[10px] text-sky-700 mt-1">
            = {revNum.toLocaleString('fr-FR')} × 1.10 = <strong>{calcSom.toLocaleString('fr-FR')} Ar</strong>
          </p>
        </div>

        {/* mahasoa vaovao */}
        <div>
          <label className="block text-xs font-medium mb-1.5">
            Prix mahasoa vaovao <span className="font-normal text-gray-400">(revendeur +15 %)</span>
          </label>
          <input
            type="number"
            value={form.priceDiscount5 || ''}
            onChange={(e) => setForm({ ...form, priceDiscount5: e.target.value === '' ? 0 : Number(e.target.value) })}
            placeholder={`Calculé : ${calc5}`}
            className="w-full h-10 px-3 border border-orange-200 bg-orange-50 rounded-lg text-xs font-bold"
          />
          <p className="text-[10px] text-orange-600 mt-1">
            = {revNum.toLocaleString('fr-FR')} × 1.15 = <strong>{calc5.toLocaleString('fr-FR')} Ar</strong>
          </p>
        </div>

        {/* salfa vohema */}
        <div>
          <label className="block text-xs font-medium mb-1.5">
            Prix salfa vohema <span className="font-normal text-gray-400">(revendeur +21 %)</span>
          </label>
          <input
            type="number"
            value={form.priceDiscount10 || ''}
            onChange={(e) => setForm({ ...form, priceDiscount10: e.target.value === '' ? 0 : Number(e.target.value) })}
            placeholder={`Calculé : ${calc10}`}
            className="w-full h-10 px-3 border border-orange-200 bg-orange-50 rounded-lg text-xs font-bold"
          />
          <p className="text-[10px] text-orange-600 mt-1">
            = {revNum.toLocaleString('fr-FR')} × 1.21 = <strong>{calc10.toLocaleString('fr-FR')} Ar</strong>
          </p>
        </div>

        {/* STOCK PARTAGÉ */}
        <div className="col-span-2 rounded-lg border border-sky-200 bg-sky-50/60 p-3 space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1.5">Partage le stock d'une autre fiche <span className="font-normal text-gray-400">(optionnel)</span></label>
            <select
              value={form.baseId}
              disabled={isBaseOfOthers}
              onChange={(e) => setForm({ ...form, baseId: e.target.value, facteur: e.target.value ? form.facteur : 1 })}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs bg-white disabled:bg-gray-50"
            >
              <option value="">— Produit autonome (stock propre) —</option>
              {baseOptions.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
              ))}
            </select>
            {isBaseOfOthers && (
              <p className="text-[10px] text-sky-700 mt-1">Cette fiche porte le stock d'autres fiches : elle ne peut pas être liée à une autre.</p>
            )}
          </div>

          {form.baseId && (
            <div>
              <label className="block text-xs font-medium mb-1.5">
                1 unité de cette fiche = combien d'unités de « {selectedBase?.name || 'la fiche de base'} » ?
              </label>
              <input
                type="number" min={1} step={1} value={form.facteur}
                onChange={(e) => setForm({ ...form, facteur: e.target.value === '' ? '' : Math.max(1, Math.round(Number(e.target.value))) })}
                className="w-40 h-10 px-3 border border-sky-300 bg-white rounded-lg text-xs font-bold"
              />
              {isEdit && !product.baseId && Number(product.stock) > 0 && (
                <p className="text-[11px] text-orange-700 font-semibold mt-1">
                  Cette fiche a actuellement {product.stock} en stock : à l'enregistrement, il sera transféré sur « {selectedBase?.name || 'la fiche de base'} » ({(Number(product.stock) || 0) * (Number(form.facteur) || 1)} unités), lots compris.
                </p>
              )}
              <p className="text-[10px] text-sky-800 mt-1">
                Cette fiche n'aura ni stock ni lot propres : son stock = stock de la fiche de base ÷ {form.facteur || 1}.
              </p>
            </div>
          )}
        </div>

        <div className="col-span-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-[11px] text-gray-500">
          Le stock, la date de péremption et l'<strong>emplacement</strong> se saisissent par <strong>lot</strong> : page <strong>Lots</strong>, ou directement dans un <strong>achat</strong>.
        </div>

      </div>
    </Modal>
  );
}