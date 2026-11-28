import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { saleTotal } from '../../utils/salesStats';

// Couleur du bloc (vert par défaut, orange pour les proformas à encaisser)
const TONES = {
  emerald: { card: 'border-emerald-300', head: 'bg-emerald-50 border-emerald-100', title: 'text-emerald-900', th: 'bg-emerald-600', zebra: 'even:bg-emerald-50/40', link: 'text-emerald-700' },
  orange: { card: 'border-orange-300', head: 'bg-orange-50 border-orange-100', title: 'text-orange-900', th: 'bg-orange-500', zebra: 'even:bg-orange-50/40', link: 'text-orange-700' }
};

const statusClass = (status) => {
  if (status === 'Payée') return 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200';
  if (status === 'En attente') return 'bg-orange-100 text-orange-700 ring-1 ring-orange-200';
  if (status === 'Partielle') return 'bg-yellow-100 text-yellow-700 ring-1 ring-yellow-200';
  return 'bg-red-100 text-red-700 ring-1 ring-red-200';
};

// Tableau simple de ventes, réutilisé pour "Dernières ventes" et "À encaisser"
export default function SalesTable({ title, subtitle, sales, limit = 8, seeAllPath, seeAllLabel = 'Voir tout', emptyText = 'Aucune vente', tone = 'emerald' }) {
  const t = TONES[tone] || TONES.emerald;
  const navigate = useNavigate();
  const rows = [...sales]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, limit);

  return (
    <div className={`bg-white border-2 rounded-xl flex flex-col h-full overflow-hidden ${t.card}`}>
      <div className={`px-4 py-3 border-b flex justify-between items-start ${t.head}`}>
        <div>
          <h3 className={`text-sm font-bold ${t.title}`}>{title}</h3>
          {subtitle && <span className="text-xs text-gray-600">{subtitle}</span>}
        </div>
        {seeAllPath && (
          <button onClick={() => navigate(seeAllPath)} className={`text-[11px] ${t.link} font-semibold hover:underline flex items-center gap-1`}>
            {seeAllLabel} <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-8">{emptyText}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className={`${t.th} text-white`}>
              <tr>
                <th className="px-4 py-2 text-left font-semibold">N°</th>
                <th className="px-4 py-2 text-left font-semibold">Date</th>
                <th className="px-4 py-2 text-left font-semibold">Client</th>
                <th className="px-4 py-2 text-right font-semibold">Total TTC</th>
                <th className="px-4 py-2 text-left font-semibold">Statut</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(s => (
                <tr key={s.id} className={`border-t border-gray-100 ${t.zebra}`}>
                  <td className="px-4 py-2 font-mono text-emerald-700">{s.number}</td>
                  <td className="px-4 py-2 text-gray-600">{formatDate(s.date)}</td>
                  <td className="px-4 py-2 text-gray-800">{s.client}</td>
                  <td className="px-4 py-2 text-right font-semibold">{formatMoney(saleTotal(s))}</td>
                  <td className="px-4 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusClass(s.status)}`}>{s.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}