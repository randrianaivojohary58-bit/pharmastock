import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney } from '../../utils/format';
import { getSupplierMargins, getSellPrices } from '../../utils/pricing';
import { PRODUCT_TYPES } from '../../utils/productTypes';

// Les types viennent de la liste du projet (utils/productTypes.js), la même que la base de données accepte
const TYPES = PRODUCT_TYPES;
const CONDS = ['Chassie (carton)', 'Boîte', 'Flacon', 'Tube', 'Sachet', 'Ampoule', 'Pot', 'Blister', 'Étui'];

// tva : TVA propre à chaque produit (reprise de la fiche produit, modifiable sur la ligne)
const newLine = () => ({ productName: '', quantity: 1, price: 0, type: TYPES[0], conditionnement: 'Boîte', tva: 20, tvaTouched: false });

export default function PurchaseModal({ isOpen, onClose, purchase }) {
  const { products, suppliers, addPurchase, addProduct, updateProductPrices, updateProductTva } = useData();
  const { showToast } = useToast();
  const isEdit = !!purchase;

  const [form, setForm] = useState({
    supplier: '', date: new Date().toISOString().split('T')[0], number: '', status: 'Reçu',
    remiseRate: 0, lines: []
  });

  const productNames = products.map(p => p.name).sort();

  // Marge du fournisseur choisi -> prix de vente calculés automatiquement
  const [applyMargin, setApplyMargin] = useState(true);
  const selectedSupplier = suppliers.find(s => s.name === form.supplier);
  const margins = getSupplierMargins(selectedSupplier);

  // Un produit est "nouveau" si son nom n'existe pas encore dans le catalogue
  const isNewProduct = (name) =>
    !!name && !!name.trim() &&
    !products.some(p => p.name.toLowerCase() === name.trim().toLowerCase());

  useEffect(() => {
    if (purchase) {
      setForm({
        supplier: purchase.supplier, date: purchase.date, number: purchase.number,
        status: purchase.status, remiseRate: purchase.remiseRate,
        lines: purchase.products.map(p => ({
          productName: p.name,
          quantity: p.quantity,
          price: p.price,
          type: TYPES[0],
          conditionnement: 'Boîte',
          // TVA de la ligne ; pour un ancien achat, on reprend sa TVA globale
          tva: p.tva ?? purchase.tvaRate ?? 20,
          tvaTouched: true
        }))
      });
    } else {
      setForm({ 
        supplier: '', 
        date: new Date().toISOString().split('T')[0], 
        number: '', 
        status: 'Reçu', 
        remiseRate: 0, 
        lines: [newLine()]
      });
    }
  }, [purchase, isOpen]);

  const addLine = () => setForm({ ...form, lines: [...form.lines, newLine()] });
  const removeLine = (i) => form.lines.length > 1 && setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) });
  
  const updateLine = (i, field, value) => {
    const newLines = [...form.lines];
    newLines[i] = { ...newLines[i], [field]: value };

    // Produit existant choisi : la TVA de la ligne part de celle de sa fiche (tant qu'on ne l'a pas changée)
    if (field === 'productName' && !newLines[i].tvaTouched) {
      const found = products.find(p => p.name.toLowerCase() === String(value || '').trim().toLowerCase());
      if (found && found.tva != null) newLines[i].tva = Number(found.tva);
    }
    // TVA modifiée à la main : elle sera aussi enregistrée dans la fiche du produit
    if (field === 'tva') {
      newLines[i].tva = Number(value);
      newLines[i].tvaTouched = true;
    }
    setForm({ ...form, lines: newLines });
  };

  // ----- Totaux : la TVA se calcule ligne par ligne (après remise) -----
  // TVA de la ligne : celle de la fiche produit au départ, modifiable ici.
  // Si on la change pour un produit existant, la fiche du produit est mise à jour à l'enregistrement.
  const productOfLine = (l) =>
    products.find(p => p.name.toLowerCase() === String(l.productName || '').trim().toLowerCase());
  const lineRate = (l) => (Number.isFinite(Number(l.tva)) ? Number(l.tva) : 20);
  const productTvaOf = (l) => {
    const found = productOfLine(l);
    return found ? (found.tva != null ? Number(found.tva) : 20) : null;
  };
  const remiseRate = Number(form.remiseRate) || 0;
  const subtotal = form.lines.reduce((s, l) => s + (l.quantity || 0) * (l.price || 0), 0);
  const remise = subtotal * (remiseRate / 100);
  const afterRemise = subtotal - remise;
  const tvaByRate = {};
  form.lines.forEach(l => {
    const ht = (l.quantity || 0) * (l.price || 0) * (1 - remiseRate / 100);
    if (ht > 0) tvaByRate[lineRate(l)] = (tvaByRate[lineRate(l)] || 0) + ht * lineRate(l) / 100;
  });
  const tva = Object.values(tvaByRate).reduce((a, b) => a + b, 0);
  const total = afterRemise + tva;
  // Taux moyen (entier) gardé sur l'achat pour la compatibilité avec l'ancien affichage
  const effectiveRate = afterRemise > 0 ? Math.round((tva / afterRemise) * 100) : 0;

  const handleSave = async () => {
    if (!form.supplier || !form.number) { showToast('Attention', 'Fournisseur et N° facture requis', 'error'); return; }
    const validLines = form.lines.filter(l => l.productName && l.quantity > 0 && l.price > 0);
    if (!validLines.length) { showToast('Attention', 'Ajoutez au moins un produit avec prix', 'error'); return; }

    const supplierObj = suppliers.find(s => s.name === form.supplier);
    if (!supplierObj) { showToast('Erreur', 'Fournisseur introuvable', 'error'); return; }

    const purchaseProducts = [];
    const existingToUpdate = [];
    const tvaChanges = [];
    
    try {
      for (const line of validLines) {
        // Chercher le produit par son nom
        let product = products.find(p => p.name.toLowerCase() === line.productName.trim().toLowerCase());
        const wasExisting = !!product;
        
        if (!product) {
          // Si le produit n'existe pas, on le crée
          const newCode = `NEW-${Date.now()}-${line.productName.trim().substring(0, 3).toUpperCase()}`;
          const sellPrices = getSellPrices(line.price, margins);
          
          // addProduct retourne maintenant l'objet créé
          const createdProduct = await addProduct({
            code: newCode,
            name: line.productName.trim(),
            type: TYPES.includes(line.type) ? line.type : TYPES[0],   // type choisi dans la ligne d'achat (toujours un type valide)
            conditionnement: line.conditionnement || 'Boîte',
            category: '',
            tva: lineRate(line),                         // TVA propre au produit
            buyPrice: line.price,
            price: sellPrices.price,                    // marge du fournisseur
            priceGrossiste: sellPrices.priceGrossiste,
            priceRevendeur: sellPrices.priceRevendeur,
            stock: 0, 
            rayon: '', allee: '', etagere: '', casier: '', expiry: ''
          });

          product = createdProduct;
        }

        // Sécurité anti-crash si product est toujours undefined
        if (!product) {
          throw new Error(`Impossible de trouver ou créer le produit: ${line.productName}`);
        }

        if (wasExisting) existingToUpdate.push({ id: product.id, price: line.price });

        // TVA changée sur la ligne : la fiche du produit prendra la nouvelle TVA
        if (wasExisting && Number(product.tva ?? 20) !== lineRate(line)) {
          tvaChanges.push({ id: product.id, tva: lineRate(line) });
        }

        purchaseProducts.push({
          productId: product.id,
          name: product.name,
          quantity: line.quantity,
          price: line.price,
          tva: lineRate(line),
          expiry: '2028-12-31'
        });
      }

      const purchaseData = {
        number: form.number, date: form.date, supplier: form.supplier,
        supplierId: supplierObj.id,
        tvaRate: effectiveRate, remiseRate: form.remiseRate, status: form.status, products: purchaseProducts
      };

      if (isEdit) {
        showToast('Info', 'Modification non implémentée');
      } else {
        await addPurchase(purchaseData);

        // Produits existants : nouveau prix d'achat + prix de vente recalculés avec la marge du fournisseur
        // (seulement si l'achat est reçu)
        if (applyMargin && form.status === 'Reçu') {
          for (const item of existingToUpdate) {
            await updateProductPrices(item.id, { buyPrice: item.price, ...getSellPrices(item.price, margins) });
          }
        }
        // TVA modifiée dans l'achat : mise à jour de la fiche des produits concernés
        if (form.status !== 'Annulé') {
          for (const item of tvaChanges) {
            await updateProductTva(item.id, item.tva);
          }
        }
        showToast(
          'Succès',
          tvaChanges.length > 0 && form.status !== 'Annulé'
            ? `Achat enregistré — TVA mise à jour sur ${tvaChanges.length} produit(s)`
            : 'Achat enregistré'
        );
      }
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Modifier l\'achat' : 'Nouvel achat'} label="ACHAT" maxWidth="max-w-6xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-sm">Annuler</button>
          <button onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm">Enregistrer</button>
        </>
      }
    >
      <div className="space-y-6">
        
        <div className="flex justify-between items-center bg-indigo-50 p-3 rounded-xl border border-indigo-100">
          <div>
            <p className="text-sm font-bold text-indigo-900">Remplissage automatique</p>
            <p className="text-xs text-indigo-600">Scannez une facture pour remplir le formulaire</p>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-12 md:col-span-5">
            <label className="block text-xs font-semibold mb-1.5">Fournisseur *</label>
            <input
              list="purchase-suppliers"
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
              placeholder="Rechercher ou sélectionner un fournisseur..."
              autoComplete="off"
              className={`w-full h-11 px-3 border rounded-lg text-sm ${
                form.supplier && !selectedSupplier ? 'border-red-300 bg-red-50' : 'border-gray-200'
              }`}
            />
            <datalist id="purchase-suppliers">
              {suppliers.map(s => <option key={s.id} value={s.name} />)}
            </datalist>
            {form.supplier && !selectedSupplier && (
              <div className="mt-1 text-xs text-red-600">Choisissez un fournisseur dans la liste.</div>
            )}
          </div>
          <div className="col-span-6 md:col-span-2">
            <label className="block text-xs font-semibold mb-1.5">Date facture *</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm" />
          </div>
          <div className="col-span-6 md:col-span-3">
            <label className="block text-xs font-semibold mb-1.5">N° Facture *</label>
            <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm" />
          </div>
          <div className="col-span-12 md:col-span-2">
            <label className="block text-xs font-semibold mb-1.5">Statut</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm">
              <option>Reçu</option><option>En attente</option><option>Annulé</option>
            </select>
          </div>
        </div>

        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-emerald-800">
              {selectedSupplier ? <>Marge de <strong>{selectedSupplier.name}</strong></> : 'Marge par défaut'} :{' '}
              détail <strong>{margins.margin} %</strong> · revendeur <strong>{margins.marginRevendeur} %</strong> · grossiste <strong>{margins.marginGrossiste} %</strong>
            </p>
            <label className="flex items-center gap-2 text-xs text-emerald-900 cursor-pointer">
              <input type="checkbox" checked={applyMargin} onChange={(e) => setApplyMargin(e.target.checked)} />
              Mettre à jour les prix de vente des produits existants
            </label>
          </div>
        </div>

        <div>
          <div className="flex justify-between items-center mb-2">
            <h4 className="text-sm font-bold">Produits</h4>
            <button onClick={addLine} className="text-sm text-emerald-600 font-semibold hover:underline">+ Ajouter ligne</button>
          </div>
          <div className="space-y-3">
            {form.lines.map((line, i) => (
              <div key={i} className="grid grid-cols-12 gap-3 items-start p-3 rounded-xl border border-gray-100 bg-gray-50/60">
                <div className="col-span-4">
                  <label className="block text-xs font-bold text-gray-700 mb-1">Produit</label>
                  <input 
                    list="product-names"
                    value={line.productName || ''} 
                    onChange={(e) => updateLine(i, 'productName', e.target.value)} 
                    placeholder="Rechercher ou saisir un nouveau produit..."
                    className="w-full h-11 px-2 border border-gray-200 rounded-lg text-sm" 
                  />
                  <datalist id="product-names">
                    {productNames.map(name => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div className="col-span-1">
                  <label className="block text-xs font-bold text-gray-700 mb-1">Quantité</label>
                  <input type="number" min={1} value={line.quantity} onChange={(e) => updateLine(i, 'quantity', Number(e.target.value))} placeholder="Ex. 10" className="w-full h-11 px-2 border border-gray-200 rounded-lg text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">Prix d'achat (Ar)</label>
                  <input type="number" min={0} value={line.price} onChange={(e) => updateLine(i, 'price', Number(e.target.value))} placeholder="Ex. 5000" className="w-full h-11 px-2 border border-gray-200 rounded-lg text-sm" />
                  {line.price > 0 && (
                    <div className="mt-1 text-xs text-emerald-700 font-semibold">
                      Vente : {formatMoney(getSellPrices(line.price, margins).price)} (+{margins.margin} %)
                    </div>
                  )}
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">TVA</label>
                  <select
                    value={lineRate(line)}
                    onChange={(e) => updateLine(i, 'tva', e.target.value)}
                    title="TVA de ce produit (modifiable : la fiche du produit sera mise à jour)"
                    className={`w-full h-11 px-2 border rounded-lg text-sm font-semibold ${
                      productTvaOf(line) !== null && productTvaOf(line) !== lineRate(line)
                        ? 'border-orange-400 bg-orange-50 text-orange-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <option value={0}>TVA 0%</option><option value={10}>TVA 10%</option><option value={20}>TVA 20%</option>
                  </select>
                  {!isEdit && productTvaOf(line) !== null && productTvaOf(line) !== lineRate(line) && (
                    <div className="mt-1 text-xs text-orange-600 font-semibold">
                      La fiche produit passera de {productTvaOf(line)}% à {lineRate(line)}%
                    </div>
                  )}
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">Total HT</label>
                  <div className="h-11 flex items-center text-sm font-bold text-emerald-700">{formatMoney((line.quantity || 0) * (line.price || 0))}</div>
                </div>
                <div className="col-span-1">
                  <label className="block text-xs mb-1 invisible">Retirer</label>
                  <button onClick={() => removeLine(i)} className="w-full h-11 bg-red-50 text-red-600 rounded-lg text-sm hover:bg-red-100" title="Supprimer la ligne">×</button>
                </div>

                {isNewProduct(line.productName) && (
                  <div className="col-span-12 flex flex-wrap items-center gap-2 bg-orange-50 border border-orange-100 rounded-lg px-3 py-2">
                    <span className="text-xs font-bold text-orange-700">Nouveau produit :</span>
                    <label className="text-xs font-semibold text-orange-700">Type</label>
                    <select
                      value={TYPES.includes(line.type) ? line.type : TYPES[0]}
                      onChange={(e) => updateLine(i, 'type', e.target.value)}
                      className="h-10 px-2 border border-orange-200 rounded-lg text-sm bg-white"
                    >
                      {TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                    <label className="text-xs font-semibold text-orange-700 ml-2">Conditionnement</label>
                    <select
                      value={line.conditionnement || 'Boîte'}
                      onChange={(e) => updateLine(i, 'conditionnement', e.target.value)}
                      className="h-10 px-2 border border-orange-200 rounded-lg text-sm bg-white"
                    >
                      {CONDS.map(c => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-end">
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 w-full">
              La <strong>TVA de chaque ligne</strong> vient de la fiche du produit. Si vous la modifiez ici, la <strong>fiche du produit est mise à jour</strong> à l'enregistrement.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Remise %</label>
            <input type="number" value={form.remiseRate} onChange={(e) => setForm({ ...form, remiseRate: Number(e.target.value) })} className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm" />
          </div>
        </div>

        <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between"><span>Total HT</span><strong>{formatMoney(subtotal)}</strong></div>
          <div className="flex justify-between text-orange-600"><span>Remise</span><strong>- {formatMoney(remise)}</strong></div>
          {Object.keys(tvaByRate).length === 0 ? (
            <div className="flex justify-between"><span>TVA</span><strong>{formatMoney(0)}</strong></div>
          ) : (
            Object.entries(tvaByRate)
              .sort((a, b) => Number(a[0]) - Number(b[0]))
              .map(([rate, amount]) => (
                <div key={rate} className="flex justify-between">
                  <span>TVA ({rate}%)</span><strong>{formatMoney(amount)}</strong>
                </div>
              ))
          )}
          <div className="flex justify-between border-t-2 border-emerald-500 pt-2 text-base"><span className="font-bold">Total TTC</span><strong className="text-emerald-700">{formatMoney(total)}</strong></div>
        </div>
      </div>
    </Modal>
  );
}