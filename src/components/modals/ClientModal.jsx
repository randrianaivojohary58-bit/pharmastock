import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { CREDIT_DAYS } from '../../utils/salesStats';

const TYPES = ['Pharmacie', 'Clinique', 'Hôpital', 'Revendeur', 'Grossiste', 'Particulier'];
const CREDIT_PRESETS = [15, 30, 45, 60];

export default function ClientModal({ isOpen, onClose, client }) {
  const { addClient, updateClient } = useData();
  const { showToast } = useToast();
  const isEdit = !!client;

  const [form, setForm] = useState({
    name: '', type: 'Revendeur', phone: '', address: '', email: '', nif: '', stat: '',
    fidele: false,
    creditDays: CREDIT_DAYS
  });

  useEffect(() => {
    if (client) {
      setForm({
        name: client.name,
        type: client.type,
        phone: client.phone || '',
        address: client.address || '',
        email: client.email || '',
        nif: client.nif || '',
        stat: client.stat || '',
        fidele: !!client.fidele,
        creditDays: Number(client.creditDays) || CREDIT_DAYS
      });
    } else {
      setForm({
        name: '', type: 'Revendeur', phone: '', address: '', email: '', nif: '', stat: '',
        fidele: false,
        creditDays: CREDIT_DAYS
      });
    }
  }, [client, isOpen]);

  const handleCreditDaysChange = (value) => {
    const n = Number(value);
    if (Number.isNaN(n)) return;
    const days = Math.max(1, Math.min(365, Math.round(n)));
    setForm(f => ({ ...f, creditDays: days }));
  };

  const handleSave = async () => {
    if (!form.name) { showToast('Attention', 'Nom requis', 'error'); return; }

    const payload = {
      ...form,
      creditDays: form.fidele ? Number(form.creditDays) || CREDIT_DAYS : CREDIT_DAYS
    };

    try {
      if (isEdit) {
        await updateClient(client.id, payload);
        showToast('Succès', 'Client modifié');
      } else {
        await addClient(payload);
        showToast('Succès', 'Client ajouté');
      }
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isEdit ? 'Modifier le client' : 'Ajouter un client'}
      label="CLIENT" maxWidth="max-w-xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button onClick={handleSave} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs">Enregistrer</button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="block text-xs font-medium mb-1.5">Nom *</label>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Type</label>
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs">
            {TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Téléphone</label>
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div className="col-span-2">
          <label className="block text-xs font-medium mb-1.5">Adresse</label>
          <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div className="col-span-2">
          <label className="block text-xs font-medium mb-1.5">Email</label>
          <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">NIF</label>
          <input value={form.nif} onChange={(e) => setForm({ ...form, nif: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">STAT</label>
          <input value={form.stat} onChange={(e) => setForm({ ...form, stat: e.target.value })}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs" />
        </div>

        <div className="col-span-2 rounded-lg border border-yellow-200 bg-yellow-50/60 p-3 space-y-2">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              id="fidele"
              checked={form.fidele}
              onChange={(e) => setForm({ ...form, fidele: e.target.checked })}
              className="w-4 h-4 accent-yellow-600"
            />
            <span className="font-semibold text-yellow-900">Client fidèle</span>
            <span className="text-yellow-700">— peut payer à crédit</span>
          </label>

          {form.fidele && (
            <div className="pt-2 border-t border-yellow-200 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-medium text-yellow-900">Délai de crédit par défaut</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={form.creditDays}
                    onChange={(e) => handleCreditDaysChange(e.target.value)}
                    className="w-20 h-8 px-2 border border-yellow-300 rounded-lg text-xs text-center font-bold bg-white"
                  />
                  <span className="text-xs text-yellow-800">jours</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CREDIT_PRESETS.map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, creditDays: d }))}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                      Number(form.creditDays) === d
                        ? 'bg-yellow-600 text-white border-yellow-600'
                        : 'bg-white text-yellow-800 border-yellow-300 hover:bg-yellow-100'
                    }`}
                  >
                    {d} j
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-yellow-700">
                Ce délai sera proposé par défaut dans la vente. Il reste modifiable au moment de chaque vente.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}