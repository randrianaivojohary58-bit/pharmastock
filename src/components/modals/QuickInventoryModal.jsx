import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Inventaire rapide d'un produit, ouvert depuis la page Produits
export default function QuickInventoryModal({ isOpen, onClose, product }) {
  const { addInventory, products } = useData();
  const { showToast } = useToast();

  const [physical, setPhysical] = useState('');
  const [date, setDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) { setPhysical(''); setDate(todayISO()); setSaving(false); }
  }, [isOpen, product?.id]);

  if (!product) return null;

  // Fiche liée : le stock appartient à la fiche de base, l'inventaire se fait là-bas
  const baseProduct = product.baseId ? products.find(p => p.id === product.baseId) : null;
  const theoretical = Number(product.stock) || 0;
  const lotsStock = (product.lots || []).reduce((s, l) => s + (l.stock || 0), 0);
  const hasCount = physical !== '' && !Number.isNaN(Number(physical));
  const counted = hasCount ? Number(physical) : 0;
  const ecart = counted - theoretical;
  const sansLotApres = counted - lotsStock;   // > 0 : reste à mettre dans un lot ; < 0 : les lots dépassent le stock compté

  const handleSave = async () => {
    if (saving) return;
    if (!hasCount || counted < 0) {
      showToast('Attention', 'Saisissez la quantité comptée (0 ou plus).', 'error');
      return;
    }
    setSaving(true);
    try {
      await addInventory({
        reference: `INV-${date.replace(/-/g, '')}-${String(Date.now()).slice(-4)}`,
        date,
        productId: product.id,
        theoretical,
        physical: counted
      });
      showToast(
        'Succès',
        ecart === 0
          ? `Inventaire enregistré — « ${product.name} » : aucun écart`
          : `Inventaire enregistré — écart de ${ecart > 0 ? '+' : ''}${ecart} ctn`
      );
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title="Inventaire du produit" label="INVENTAIRE" maxWidth="max-w-md"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button
            onClick={handleSave}
            disabled={!hasCount || saving}
            className="px-4 py-2 bg-sky-600 text-white rounded-lg text-xs font-semibold hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {saving ? 'Enregistrement...' : "Valider l'inventaire"}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {product.baseId && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sky-800">
            Ce produit partage le stock de « {baseProduct?.name || product.baseId} ». Comptez ici en <strong>unités de cette fiche</strong> :
            le stock de la fiche de base sera mis à jour (× {product.facteur}), en gardant les unités isolées.
          </div>
        )}
        <div className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2">
          <strong className="block text-sm text-gray-800">{product.name}</strong>
          <span className="font-mono text-[10px] text-sky-700">{product.id}</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white border border-gray-100 rounded-lg px-2 py-1.5">
            <div className="text-[10px] text-gray-500">Stock théorique</div>
            <strong className="text-sm text-emerald-700">{theoretical} ctn</strong>
          </div>
          <div className="bg-white border border-gray-100 rounded-lg px-2 py-1.5">
            <div className="text-[10px] text-gray-500">En lots</div>
            <strong className="text-sm text-sky-700">{lotsStock} ctn</strong>
          </div>
          <div className="bg-white border border-gray-100 rounded-lg px-2 py-1.5">
            <div className="text-[10px] text-gray-500">Sans lot</div>
            <strong className="text-sm text-orange-600">{theoretical - lotsStock} ctn</strong>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1.5">Quantité comptée *</label>
            <input
              type="number" min={0} autoFocus
              value={physical}
              onChange={(e) => setPhysical(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
              placeholder="Stock physique"
              className="w-full h-10 px-3 border border-sky-300 bg-white rounded-lg text-sm font-bold focus:ring-2 focus:ring-sky-400 outline-none"
            />
          </div>
          <div>
            <label className="block font-medium mb-1.5">Date</label>
            <input
              type="date" value={date} max={todayISO()}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs"
            />
          </div>
        </div>

        {hasCount && (
          <div className={`rounded-xl border px-3 py-2 ${
            ecart === 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : ecart > 0 ? 'bg-sky-50 border-sky-200 text-sky-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}>
            <div className="flex justify-between items-center">
              <span className="font-semibold">Écart</span>
              <strong className="text-sm">{ecart > 0 ? '+' : ''}{ecart} ctn</strong>
            </div>
            <p className="mt-1 text-[11px]">
              {ecart === 0 && 'Le stock compté correspond au stock théorique.'}
              {ecart > 0 && 'Il y a plus de stock que prévu : le stock du produit sera augmenté.'}
              {ecart < 0 && 'Il manque du stock : le stock du produit sera diminué.'}
            </p>
          </div>
        )}

        {hasCount && sansLotApres > 0 && (
          <p className="text-[11px] text-orange-700 font-semibold">
            Après l'inventaire, {sansLotApres} ctn resteront sans lot : utilisez ensuite le bouton « Ajouter un lot » du produit.
          </p>
        )}
        {hasCount && sansLotApres < 0 && (
          <p className="text-[11px] text-red-700 font-semibold">
            Attention : la somme des lots ({lotsStock} ctn) dépasse le stock compté. Corrigez la quantité d'un lot dans la page Lots.
          </p>
        )}
      </div>
    </Modal>
  );
}