import { useData } from '../context/DataContext';
import { formatMoney } from '../utils/format';
import { formatDate, TODAY } from '../utils/dates';
import PageHeader from '../components/common/PageHeader';
import MiniStat from '../components/common/MiniStat';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import InvoiceModal from '../components/modals/InvoiceModal';

export default function Creances() {
  const { sales } = useData();
  const [invoice, setInvoice] = useState(null);

  const unpaid = sales.filter(s => s.status !== 'Payée');
  let total = 0, pending = 0, late = 0;

  const rows = unpaid.map(s => {
    const montant = s.products.reduce((a, p) => a + p.quantity * p.price * (1 + p.tva / 100), 0);
    total += montant;
    const isLate = s.echeance && new Date(s.echeance) < TODAY;
    if (isLate) late += montant;
    else pending += montant;
    return { ...s, montant, isLate };
  });

  return (
    <div>
      <PageHeader title="Créances clients" subtitle="Suivi des paiements et montants dus" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="overflow-hidden rounded-xl border-2 border-emerald-500 bg-emerald-50/60">
          <MiniStat label="Total créances" value={formatMoney(total)} />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-orange-500 bg-orange-50/60">
          <MiniStat label="En attente" value={formatMoney(pending)} variant="warning" />
        </div>
        <div className="overflow-hidden rounded-xl border-2 border-red-500 bg-red-50/60">
          <MiniStat label="En retard" value={formatMoney(late)} variant="danger" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div>
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-20 bg-emerald-600">
              <tr>
                <th className="px-4 py-3 text-left font-bold text-white rounded-tl-2xl">Client</th>
                <th className="px-4 py-3 text-left font-bold text-white">Facture</th>
                <th className="px-4 py-3 text-left font-bold text-white">Montant</th>
                <th className="px-4 py-3 text-left font-bold text-white">Échéance</th>
                <th className="px-4 py-3 text-left font-bold text-white">Statut</th>
                <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-emerald-700">Aucune créance</td></tr>
              ) : rows.map(s => (
                <tr key={s.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                  <td className="px-4 py-3"><strong className="text-gray-800">{s.client}</strong></td>
                  <td className="px-4 py-3 font-mono text-emerald-700">{s.number}</td>
                  <td className={`px-4 py-3 font-bold ${s.isLate ? 'text-red-600' : 'text-orange-600'}`}>{formatMoney(s.montant)}</td>
                  <td className="px-4 py-3">{s.echeance ? formatDate(s.echeance) : '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                      s.isLate ? 'bg-red-100 text-red-700 ring-1 ring-red-200' : 'bg-orange-100 text-orange-700 ring-1 ring-orange-200'
                    }`}>{s.isLate ? 'En retard' : 'En attente'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => setInvoice(s)}
                      className="w-7 h-7 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 flex items-center justify-center mx-auto">
                      <FileText className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <InvoiceModal isOpen={!!invoice} onClose={() => setInvoice(null)} sale={invoice} />
    </div>
  );
}