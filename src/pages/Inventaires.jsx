import { useState } from 'react';
import { useData } from '../context/DataContext';
import PageHeader from '../components/common/PageHeader';
import ConfirmModal from '../components/common/ConfirmModal';
import { Plus, Trash2, ClipboardList } from 'lucide-react';
import { formatDate } from '../utils/dates';
import { useToast } from '../context/ToastContext';

export default function Inventaires() {
  const { products, inventories, addInventory, deleteInventory } = useData();
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState(null);

  // Formulaire de nouvel inventaire
  const EMPTY_FORM = { productId: '', productLabel: '', theoretical: 0, physical: 0 };
  const [form, setForm] = useState(EMPTY_FORM);

  // Libellé affiché dans la liste : le nom, avec le code si plusieurs produits portent le même nom
  const productLabel = (p) => {
    const sameName = products.filter(x => (x.name || '').toLowerCase() === (p.name || '').toLowerCase()).length;
    return sameName > 1 ? `${p.name} (${p.id})` : p.name;
  };

  // Saisie dans le champ produit : si le texte correspond à un produit, on met à jour le stock théorique
  const handleProductText = (text) => {
    const t = text.trim().toLowerCase();
    const match = t && (
      products.find(p => productLabel(p).toLowerCase() === t) ||
      products.find(p => String(p.id).toLowerCase() === t)
    );

    if (match) {
      // Par défaut, on suppose que le physique = théorique
      const changed = match.id !== form.productId;
      setForm({
        ...form,
        productId: match.id,
        productLabel: text,
        theoretical: changed ? match.stock || 0 : form.theoretical,
        physical: changed ? match.stock || 0 : form.physical
      });
    } else {
      setForm({ ...form, productId: '', productLabel: text, theoretical: 0, physical: 0 });
    }
  };

  const handleSave = async () => {
    if (!form.productId) {
      showToast('Attention', 'Sélectionnez un produit', 'error');
      return;
    }

    const reference = `INV-${new Date().getFullYear()}-${String(inventories.length + 1).padStart(3, '0')}`;

    await addInventory({
      reference,
      date: new Date().toISOString().split('T')[0],
      productId: form.productId,
      theoretical: form.theoretical,
      physical: form.physical
    });

    showToast('Succès', 'Inventaire enregistré');
    setModalOpen(false);
    setForm(EMPTY_FORM);
  };

  const handleDelete = async () => {
    if (deleteId) {
      await deleteInventory(deleteId);
      showToast('Succès', 'Inventaire supprimé');
      setDeleteId(null);
    }
  };

  const gap = form.physical - form.theoretical;

  return (
    <div>
      <PageHeader
        title="Inventaires"
        subtitle="Contrôle physique des stocks"
        action={
          <button onClick={() => { setForm(EMPTY_FORM); setModalOpen(true); }}
            className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700">
            <Plus className="w-4 h-4" /> Nouvel inventaire
          </button>
        }
      />

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div>
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-20 bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white rounded-tl-2xl">Référence</th>
                <th className="px-4 py-3 text-left font-bold text-white">Date</th>
                <th className="px-4 py-3 text-left font-bold text-white">Produit</th>
                <th className="px-4 py-3 text-left font-bold text-white">Théorique</th>
                <th className="px-4 py-3 text-left font-bold text-white">Physique</th>
                <th className="px-4 py-3 text-left font-bold text-white">Écart</th>
                <th className="px-4 py-3 text-left font-bold text-white">Utilisateur</th>
                <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Actions</th>
              </tr>
            </thead>
            <tbody>
              {inventories.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-gray-500">
                    <ClipboardList className="w-12 h-12 mx-auto text-emerald-200 mb-2" />
                    Aucun inventaire enregistré
                  </td>
                </tr>
              ) : (
                inventories.map(i => (
                  <tr key={i.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                    <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{i.reference}</td>
                    <td className="px-4 py-3">{formatDate(i.date_inventaire)}</td>
                    <td className="px-4 py-3"><strong className="text-gray-800">{i.produit?.nom || 'Produit supprimé'}</strong></td>
                    <td className="px-4 py-3"><span className="rounded-md bg-sky-100 px-2 py-1 font-semibold text-sky-700">{i.stock_theorique}</span></td>
                    <td className="px-4 py-3"><span className="rounded-md bg-violet-100 px-2 py-1 font-semibold text-violet-700">{i.stock_physique}</span></td>
                    <td className={`px-4 py-3 font-bold ${
                      i.ecart < 0 ? 'text-red-600' : i.ecart > 0 ? 'text-emerald-600' : 'text-slate-500'
                    }`}>{i.ecart > 0 ? '+' : ''}{i.ecart}</td>
                    <td className="px-4 py-3">{i.user_name || 'Inconnu'}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => setDeleteId(i.id)}
                        className="w-7 h-7 bg-red-50 text-red-600 rounded hover:bg-red-100 flex items-center justify-center mx-auto">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODALE NOUVEL INVENTAIRE */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border-t-4 border-emerald-500 shadow-xl">
            <h2 className="text-lg font-bold mb-4 text-emerald-800">Nouvel Inventaire</h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Produit *</label>
                <input
                  list="inventory-products"
                  value={form.productLabel}
                  onChange={(e) => handleProductText(e.target.value)}
                  placeholder="Rechercher ou sélectionner un produit..."
                  autoComplete="off"
                  className={`w-full h-10 px-3 border rounded-lg text-xs focus:outline-none focus:ring-2 ${
                    form.productLabel && !form.productId
                      ? 'border-red-300 bg-red-50 focus:ring-red-200'
                      : 'border-emerald-200 focus:border-emerald-500 focus:ring-emerald-200'
                  }`}
                />
                <datalist id="inventory-products">
                  {products.map(p => (
                    <option key={p.id} value={productLabel(p)} label={`${p.id} · Stock ${p.stock || 0}`} />
                  ))}
                </datalist>
                {form.productLabel && !form.productId && (
                  <div className="mt-1 text-[10px] text-red-600">Choisissez un produit dans la liste.</div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Stock Théorique</label>
                  <input type="number" value={form.theoretical} disabled className="w-full h-10 px-3 border border-sky-200 rounded-lg text-xs bg-sky-50 text-sky-800" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Stock Physique *</label>
                  <input type="number" value={form.physical} onChange={(e) => setForm({ ...form, physical: Number(e.target.value) })} className="w-full h-10 px-3 border border-emerald-200 rounded-lg text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200" />
                </div>
              </div>

              {form.productId && (
                <div className={`p-3 rounded-lg text-xs font-bold text-center ${
                  gap < 0 ? 'bg-red-50 text-red-700 border border-red-200' : gap > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-50 text-slate-600 border border-slate-200'
                }`}>
                  Écart : {gap > 0 ? '+' : ''}{gap} carton(s)
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setModalOpen(false)} className="px-4 py-2 border border-emerald-300 text-emerald-700 rounded-lg text-xs hover:bg-emerald-50">Annuler</button>
              <button onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs hover:bg-emerald-700">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteId}
        title="Supprimer l'inventaire ?"
        message="Voulez-vous vraiment supprimer cet inventaire ?"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}