import { formatMoney } from '../../utils/format';
import { daysUntil } from '../../utils/dates';
import {
  saleTotal, saleMargin, isCounted, todayStr, monthOf, yearOf, SEUIL_STOCK_BAS
} from '../../utils/salesStats';

// Repli local : si `dayOf` n'est pas exporté par salesStats, on le définit ici
const dayOfLocal = (date) => {
  if (!date) return '';
  const s = String(date);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Couleur de chaque carte
const CARD_TONES = {
  emerald: { box: 'border-emerald-500 bg-emerald-50/60', label: 'text-emerald-800', value: 'text-emerald-700' },
  sky: { box: 'border-sky-500 bg-sky-50/60', label: 'text-sky-800', value: 'text-sky-700' },
  violet: { box: 'border-violet-500 bg-violet-50/60', label: 'text-violet-800', value: 'text-violet-700' },
  teal: { box: 'border-teal-500 bg-teal-50/60', label: 'text-teal-800', value: 'text-teal-700' },
  indigo: { box: 'border-indigo-500 bg-indigo-50/60', label: 'text-indigo-800', value: 'text-indigo-700' },
  orange: { box: 'border-orange-500 bg-orange-50/60', label: 'text-orange-800', value: 'text-orange-600' },
  amber: { box: 'border-amber-500 bg-amber-50/60', label: 'text-amber-800', value: 'text-amber-700' },
  red: { box: 'border-red-500 bg-red-50/60', label: 'text-red-800', value: 'text-red-600' }
};

function Card({ label, value, detail, tone = 'emerald', valueClass }) {
  const t = CARD_TONES[tone] || CARD_TONES.emerald;
  return (
    <div className={`border-2 rounded-xl p-4 ${t.box}`}>
      <span className={`block text-xs font-semibold ${t.label}`}>{label}</span>
      <strong className={`block text-xl mt-1 ${valueClass || t.value}`}>{value}</strong>
      {detail && <span className="block text-[11px] text-gray-600 mt-1">{detail}</span>}
    </div>
  );
}

export default function KpiCards({ sales, products }) {
  const today = todayStr();
  const month = monthOf(today);
  const year = yearOf(today);

  const counted = sales.filter(isCounted);
  const daySales = counted.filter(s => dayOfLocal(s.date) === today);
  const monthSales = counted.filter(s => monthOf(s.date) === month);
  const yearSales = counted.filter(s => yearOf(s.date) === year);

  const sum = (list) => list.reduce((a, s) => a + saleTotal(s), 0);

  const costById = {};
  products.forEach(p => { costById[p.id] = p.buyPrice || 0; });
  const monthMargin = monthSales.reduce((a, s) => a + saleMargin(s, costById), 0);

  const pending = sales.filter(s => s.status === 'En attente');
  const pendingTotal = sum(pending);

  const partial = sales.filter(s => s.status === 'Partielle');
  const receivable = partial.reduce(
    (a, s) => a + Math.max(saleTotal(s) - (s.paid || 0), 0),
    0
  );

  const totalCartons = products.reduce((a, p) => a + (p.stock || 0), 0);
  const stockValue = products.reduce((a, p) => a + (p.stock || 0) * (p.buyPrice || 0), 0);
  const rupture = products.filter(p => (p.stock || 0) <= 0).length;
  const low = products.filter(p => (p.stock || 0) > 0 && (p.stock || 0) < SEUIL_STOCK_BAS).length;

  let expired = 0;
  let soon = 0;
  products.forEach(p => (p.lots || []).filter(l => l.stock > 0).forEach(l => {
    const d = daysUntil(l.expiry);
    if (Number.isNaN(d)) return;
    if (d < 0) expired += 1;
    else if (d <= 30) soon += 1;
  }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card label="CA du jour" value={formatMoney(sum(daySales))} detail={`${daySales.length} vente(s) aujourd'hui`} tone="sky" />
        <Card label="CA du mois" value={formatMoney(sum(monthSales))} detail={`${monthSales.length} vente(s) ce mois`} tone="violet" />
        <Card label="CA de l'année" value={formatMoney(sum(yearSales))} detail={`${yearSales.length} vente(s) cette année`} tone="teal" />
        <Card label="Marge estimée (mois)" value={formatMoney(monthMargin)} tone="emerald" detail="Prix de vente − prix d'achat (HT)" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card label="À encaisser (proformas)" value={formatMoney(pendingTotal)} tone="orange" detail={`${pending.length} proforma(s) en attente · stock non déduit`} />
        <Card label="Créances clients" value={formatMoney(receivable)} tone={receivable > 0 ? 'red' : 'emerald'} detail={`${partial.length} vente(s) partiellement payée(s)`} />
        <Card label="Stock total" tone="indigo" value={`${totalCartons} ctn`} detail={`${products.length} produit(s) · valeur ${formatMoney(stockValue)}`} />
        <Card label="Alertes" value={`${rupture + low + expired + soon}`} tone={rupture + expired > 0 ? 'red' : low + soon > 0 ? 'amber' : 'emerald'} detail={`${rupture} rupture · ${low} stock bas · ${expired} expiré · ${soon} ≤ 30 j`} />
      </div>
    </div>
  );
}