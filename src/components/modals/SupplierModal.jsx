import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';

const DEFAULT_TYPES = ['Laboratoire', 'Grossiste', 'Importateur', 'Distributeur'];

const EMPTY = {
  name: '', type: '', phone: '', country: '', email: '', nif: '', stat: ''
};

export default function SupplierModal({ isOpen, onClose, supplier }) {
  const { suppliers, addSupplier, updateSupplier } = useData();
  const { showToast } = useToast();
  const isEdit = !!supplier;

  const [form, setForm] = useState(EMPTY);

  // Types proposés : ceux par défaut + ceux déjà utilisés par vos fournisseurs
  const typeOptions = [...new Set([...DEFAULT_TYPES, ...suppliers.map(s => s.type).filter(Boolean)])];

  useEffect(() => {
    if (supplier) {
      setForm({
        name: supplier.name || '',
        type: supplier.type || '',
        phone: supplier.phone || '',
        country: supplier.country || '',
        email: supplier.email || '',
        nif: supplier.nif || '',
        stat: supplier.stat || ''
      });
    } else {
      setForm(EMPTY);
    }
  }, [supplier, isOpen]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const handleSave = async () => {
    if (!form.name.trim()) {
      showToast('Attention', 'Le nom du fournisseur est requis', 'error');
      return;
    }

    const data = { ...form, name: form.name.trim() };

    try {
      if (isEdit) {
        await updateSupplier(supplier.id, data);
        showToast('Succès', 'Fournisseur modifié');
      } else {
        await addSupplier(data);
        showToast('Succès', 'Fournisseur ajouté');
      }
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  const inputCls = 'w-full h-10 px-3 border border-gray-200 rounded-lg text-xs';

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isEdit ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}
      label="FOURNISSEUR" maxWidth="max-w-xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs hover:bg-emerald-700">Enregistrer</button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="block text-xs font-medium mb-1.5">Nom *</label>
          <input value={form.name} onChange={set('name')} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Type</label>
          <input list="supplier-types" value={form.type} onChange={set('type')} className={inputCls} placeholder="Choisir ou saisir..." />
          <datalist id="supplier-types">
            {typeOptions.map(t => <option key={t} value={t} />)}
          </datalist>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Pays</label>
          <input value={form.country} onChange={set('country')} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Téléphone</label>
          <input value={form.phone} onChange={set('phone')} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Email</label>
          <input type="email" value={form.email} onChange={set('email')} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">NIF</label>
          <input value={form.nif} onChange={set('nif')} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">STAT</label>
          <input value={form.stat} onChange={set('stat')} className={inputCls} />
        </div>
      </div>
    </Modal>
  );
}