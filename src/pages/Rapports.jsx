import { useState } from 'react';
import { BarChart3, Boxes, ShoppingCart } from 'lucide-react';
import { useData } from '../context/DataContext';
import PageHeader from '../components/common/PageHeader';
import ReportModal from '../components/modals/ReportModal';
import { formatMoney } from '../utils/format';
import { formatDate, daysUntil } from '../utils/dates';
import { formatEmplacement } from '../utils/emplacement';
import { saleTotal, saleMargin, isCounted, todayStr, SEUIL_STOCK_BAS } from '../utils/salesStats';

// ============================================================
// PAGE
// ============================================================
// Couleurs des trois cartes de rapport
const CARD_TONES = {
  emerald: { card: 'border-emerald-500 bg-emerald-50/50', icon: 'bg-emerald-600 text-white', btn: 'bg-emerald-600 hover:bg-emerald-700' },
  sky: { card: 'border-sky-500 bg-sky-50/50', icon: 'bg-sky-600 text-white', btn: 'bg-sky-600 hover:bg-sky-700' },
  violet: { card: 'border-violet-500 bg-violet-50/50', icon: 'bg-violet-600 text-white', btn: 'bg-violet-600 hover:bg-violet-700' }
};

export default function Rapports() {
  const { sales, products, purchases } = useData();
  const [reportType, setReportType] = useState(null);

  const reports = [
    { key: 'ventes', title: 'Rapport des ventes', desc: 'Chiffre d\'affaires, marges, clients, produits, paiements et détail des ventes', icon: BarChart3, tone: 'emerald' },
    { key: 'stock', title: 'Rapport de stock', desc: 'Valeur du stock, ruptures, péremptions, promotions et détail par produit', icon: Boxes, tone: 'sky' },
    { key: 'achats', title: "Rapport d'achats", desc: 'Approvisionnements par fournisseur, produits achetés et détail des achats', icon: ShoppingCart, tone: 'violet' }
  ];

  return (
    <div>
      <PageHeader title="Rapports" subtitle="Analyse détaillée de votre activité" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        {reports.map(r => {
          const Icon = r.icon;
          const t = CARD_TONES[r.tone];
          return (
            <div key={r.key} className={`border-2 rounded-2xl p-6 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all ${t.card}`}>
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${t.icon}`}>
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold mb-1 text-gray-800">{r.title}</h3>
              <p className="text-xs text-gray-600 mb-4">{r.desc}</p>
              <button onClick={() => setReportType(r.key)}
                className={`w-full h-10 text-white rounded-lg text-xs font-semibold transition-colors ${t.btn}`}>
                Générer →
              </button>
            </div>
          );
        })}
      </div>

      <ReportModal
        isOpen={!!reportType}
        onClose={() => setReportType(null)}
        title={reports.find(r => r.key === reportType)?.title || 'Rapport'}
      >
        {reportType === 'ventes' && <SalesReport sales={sales} products={products} />}
        {reportType === 'stock' && <StockReport products={products} />}
        {reportType === 'achats' && <PurchasesReport purchases={purchases} />}
      </ReportModal>
    </div>
  );
}

// ============================================================
// OUTILS PARTAGÉS
// ============================================================
const PERIODS = [
  { value: 'all', label: 'Toute la période' },
  { value: 'today', label: "Aujourd'hui" },
  { value: '7d', label: '7 derniers jours' },
  { value: 'month', label: 'Ce mois' },
  { value: 'year', label: 'Cette année' }
];

const pad = (n) => String(n).padStart(2, '0');
const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const periodStart = (period) => {
  const today = todayStr();
  if (period === 'today') return today;
  if (period === 'month') return `${today.slice(0, 7)}-01`;
  if (period === 'year') return `${today.slice(0, 4)}-01-01`;
  if (period === '7d') {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toStr(d);
  }
  return '';
};

const inPeriod = (date, period) => {
  const start = periodStart(period);
  return !start || (date || '') >= start;
};

// Regroupe une liste : key -> { key, count, total, ... }
const group = (list, keyFn, add) => {
  const map = {};
  list.forEach(item => {
    const k = keyFn(item) || '—';
    if (!map[k]) map[k] = { key: k, count: 0, total: 0 };
    add(map[k], item);
  });
  return Object.values(map);
};

const sum = (list, fn) => list.reduce((a, x) => a + fn(x), 0);
const qtyOf = (products) => sum(products || [], p => p.quantity || 0);

const TONES = {
  emerald: { bg: 'bg-emerald-50 border border-emerald-300', text: 'text-emerald-700' },
  orange: { bg: 'bg-orange-50 border border-orange-300', text: 'text-orange-600' },
  red: { bg: 'bg-red-50 border border-red-300', text: 'text-red-600' },
  blue: { bg: 'bg-sky-50 border border-sky-300', text: 'text-sky-700' },
  gray: { bg: 'bg-slate-50 border border-slate-300', text: 'text-slate-700' }
};

function Stat({ label, value, sub, tone = 'emerald' }) {
  const t = TONES[tone] || TONES.emerald;
  return (
    <div className={`${t.bg} rounded-xl p-3 text-center`}>
      <span className="block text-[11px] text-gray-500">{label}</span>
      <strong className={`block text-base ${t.text}`}>{value}</strong>
      {sub && <span className="block text-[10px] text-gray-500 mt-0.5">{sub}</span>}
    </div>
  );
}

function StatGrid({ children }) {
  return <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-2">{children}</div>;
}

function Section({ title, hint, children }) {
  return (
    <div className="mt-6">
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="border-l-4 border-emerald-500 pl-2 text-sm font-bold text-emerald-800">{title}</h3>
        {hint && <span className="text-[10px] text-gray-400">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' };

function DataTable({ columns, rows, empty = 'Aucune donnée', maxHeight = 'max-h-72' }) {
  if (!rows.length) {
    return <p className="text-xs text-emerald-700 text-center py-4 bg-emerald-50 rounded-lg">{empty}</p>;
  }
  return (
    <div className={`overflow-auto border border-emerald-200 rounded-lg ${maxHeight}`}>
      <table className="w-full text-xs">
        <thead className="bg-emerald-600 text-white sticky top-0">
          <tr>
            {columns.map(c => (
              <th key={c.key} className={`px-3 py-2 font-semibold whitespace-nowrap ${ALIGN[c.align || 'left']}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r._key ?? i} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60">
              {columns.map(c => (
                <td key={c.key} className={`px-3 py-2 whitespace-nowrap ${ALIGN[c.align || 'left']} ${c.className || ''}`}>
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PeriodBar({ period, onChange, info }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4 p-3 bg-emerald-50 rounded-xl border border-emerald-200">
      <span className="text-xs text-emerald-800">{info}</span>
      <select
        value={period}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 px-3 border border-emerald-300 rounded-lg text-xs bg-white font-semibold text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-200"
      >
        {PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
      </select>
    </div>
  );
}

const saleStatusClass = (status) => {
  if (status === 'Payée') return 'bg-emerald-100 text-emerald-700';
  if (status === 'En attente') return 'bg-orange-100 text-orange-700';
  if (status === 'Partielle') return 'bg-yellow-100 text-yellow-700';
  return 'bg-red-100 text-red-700';
};

const purchaseStatusClass = (status) => {
  if (status === 'Reçu') return 'bg-emerald-100 text-emerald-700';
  if (status === 'En attente') return 'bg-orange-100 text-orange-700';
  return 'bg-red-100 text-red-700';
};

function Badge({ className, children }) {
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${className}`}>{children}</span>;
}

// ============================================================
// RAPPORT DES VENTES
// ============================================================
function SalesReport({ sales, products }) {
  const [period, setPeriod] = useState('month');

  const costById = {};
  const productById = {};
  products.forEach(p => { costById[p.id] = p.buyPrice || 0; productById[p.id] = p; });

  const periodSales = sales.filter(s => inPeriod(s.date, period));
  const counted = periodSales.filter(isCounted);
  const pending = periodSales.filter(s => s.status === 'En attente');

  const totalTTC = sum(counted, saleTotal);
  const margin = sum(counted, s => saleMargin(s, costById));
  const cartons = sum(counted, s => qtyOf(s.products));
  const avg = counted.length ? totalTTC / counted.length : 0;

  // Reste à payer : uniquement les ventes partiellement payées
  const restOf = (s) => (s.status === 'Partielle' ? Math.max(saleTotal(s) - (s.paid || 0), 0) : 0);
  const paidOf = (s) => (s.status === 'Payée' ? saleTotal(s) : s.status === 'Partielle' ? (s.paid || 0) : 0);
  const totalRest = sum(counted, restOf);
  const totalPaid = sum(counted, paidOf);

  const byStatus = ['Payée', 'Partielle', 'En attente'].map(st => {
    const list = periodSales.filter(s => s.status === st);
    return { key: st, count: list.length, total: sum(list, saleTotal) };
  }).filter(r => r.count > 0);

  const byPayment = group(counted, s => s.payment, (g, s) => { g.count++; g.total += saleTotal(s); })
    .sort((a, b) => b.total - a.total);

  const byClientType = group(counted, s => s.clientType, (g, s) => { g.count++; g.total += saleTotal(s); })
    .sort((a, b) => b.total - a.total);

  const byUser = group(counted, s => s.userName || 'Inconnu', (g, s) => { g.count++; g.total += saleTotal(s); })
    .sort((a, b) => b.total - a.total);

  const byClient = group(counted, s => s.client, (g, s) => {
    g.count++;
    g.total += saleTotal(s);
    g.type = s.clientType;
    g.rest = (g.rest || 0) + restOf(s);
  }).sort((a, b) => b.total - a.total).slice(0, 10);

  const byMonth = group(counted, s => (s.date || '').slice(0, 7), (g, s) => {
    g.count++;
    g.total += saleTotal(s);
    g.margin = (g.margin || 0) + saleMargin(s, costById);
  }).sort((a, b) => b.key.localeCompare(a.key));

  // Produits vendus
  const prodMap = {};
  counted.forEach(s => (s.products || []).forEach(p => {
    const id = p.productId || p.name;
    if (!prodMap[id]) {
      prodMap[id] = { key: id, name: p.name || productById[p.productId]?.name || id, qty: 0, ca: 0, margin: 0 };
    }
    const q = p.quantity || 0;
    prodMap[id].qty += q;
    prodMap[id].ca += q * (p.price || 0) * (1 + (p.tva || 0) / 100);
    prodMap[id].margin += q * ((p.price || 0) - (costById[p.productId] || 0));
  }));
  const topProducts = Object.values(prodMap).sort((a, b) => b.qty - a.qty).slice(0, 10);

  const detail = [...periodSales].sort((a, b) => new Date(b.date) - new Date(a.date));

  return (
    <div>
      <PeriodBar
        period={period}
        onChange={setPeriod}
        info={`${periodSales.length} vente(s) sur la période dont ${counted.length} encaissée(s)`}
      />

      <StatGrid>
        <Stat label="Ventes encaissées" value={counted.length} sub="Payées + partielles" />
        <Stat label="Chiffre d'affaires TTC" value={formatMoney(totalTTC)} />
        <Stat label="Panier moyen" value={formatMoney(avg)} />
        <Stat label="Marge estimée (HT)" value={formatMoney(margin)} sub="Vente − achat" />
      </StatGrid>
      <StatGrid>
        <Stat label="Cartons vendus" value={cartons} tone="blue" />
        <Stat label="Déjà encaissé" value={formatMoney(totalPaid)} tone="blue" />
        <Stat label="Reste à payer" value={formatMoney(totalRest)} tone={totalRest > 0 ? 'red' : 'gray'} sub="Ventes partielles" />
        <Stat label="Proformas en attente" value={pending.length} tone="orange" sub={formatMoney(sum(pending, saleTotal))} />
      </StatGrid>

      <Section title="Répartition par statut">
        <DataTable
          rows={byStatus}
          empty="Aucune vente sur cette période"
          columns={[
            { key: 'key', label: 'Statut', render: r => <Badge className={saleStatusClass(r.key)}>{r.key}</Badge> },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'Montant TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' }
          ]}
        />
      </Section>

      <Section title="Par mode de paiement" hint="Ventes encaissées">
        <DataTable
          rows={byPayment}
          columns={[
            { key: 'key', label: 'Paiement' },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'Montant TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' },
            { key: 'part', label: 'Part', align: 'right', render: r => `${totalTTC ? Math.round((r.total / totalTTC) * 100) : 0} %` }
          ]}
        />
      </Section>

      <Section title="Par type de client" hint="Ventes encaissées">
        <DataTable
          rows={byClientType}
          columns={[
            { key: 'key', label: 'Type de client' },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'Montant TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' },
            { key: 'part', label: 'Part', align: 'right', render: r => `${totalTTC ? Math.round((r.total / totalTTC) * 100) : 0} %` }
          ]}
        />
      </Section>

      <Section title="Par utilisateur" hint="Ventes encaissées">
        <DataTable
          rows={byUser}
          columns={[
            { key: 'key', label: 'Utilisateur' },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'Montant TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' }
          ]}
        />
      </Section>

      <Section title="Évolution par mois" hint="Ventes encaissées">
        <DataTable
          rows={byMonth}
          columns={[
            { key: 'key', label: 'Mois' },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'CA TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' },
            { key: 'margin', label: 'Marge HT', align: 'right', render: r => formatMoney(r.margin || 0), className: 'text-emerald-700' }
          ]}
        />
      </Section>

      <Section title="Top 10 clients">
        <DataTable
          rows={byClient}
          columns={[
            { key: 'key', label: 'Client', className: 'font-medium' },
            { key: 'type', label: 'Type', align: 'center' },
            { key: 'count', label: 'Nb ventes', align: 'right' },
            { key: 'total', label: 'Total TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' },
            { key: 'rest', label: 'Reste à payer', align: 'right', render: r => (r.rest > 0 ? formatMoney(r.rest) : '—'), className: 'text-orange-600' }
          ]}
        />
      </Section>

      <Section title="Top 10 produits vendus" hint="Classés par quantité">
        <DataTable
          rows={topProducts}
          columns={[
            { key: 'name', label: 'Produit', className: 'font-medium' },
            { key: 'qty', label: 'Cartons', align: 'right', className: 'font-bold' },
            { key: 'ca', label: 'CA TTC', align: 'right', render: r => formatMoney(r.ca) },
            { key: 'margin', label: 'Marge HT', align: 'right', render: r => formatMoney(r.margin), className: 'text-emerald-700' }
          ]}
        />
      </Section>

      <Section title="Détail des ventes" hint={`${detail.length} vente(s), proformas incluses`}>
        <DataTable
          rows={detail}
          maxHeight="max-h-96"
          empty="Aucune vente sur cette période"
          columns={[
            { key: 'number', label: 'N°', className: 'font-mono text-emerald-700 font-bold' },
            { key: 'date', label: 'Date', render: r => formatDate(r.date) },
            { key: 'client', label: 'Client', className: 'font-medium' },
            { key: 'clientType', label: 'Type', render: r => r.clientType || '—' },
            { key: 'cartons', label: 'Cartons', align: 'right', render: r => qtyOf(r.products) },
            { key: 'total', label: 'Total TTC', align: 'right', render: r => formatMoney(saleTotal(r)), className: 'font-bold' },
            { key: 'paid', label: 'Payé', align: 'right', render: r => formatMoney(paidOf(r)) },
            { key: 'rest', label: 'Reste', align: 'right', render: r => (restOf(r) > 0 ? formatMoney(restOf(r)) : '—'), className: 'text-orange-600' },
            { key: 'payment', label: 'Paiement', render: r => r.payment || '—' },
            { key: 'userName', label: 'Utilisateur', render: r => r.userName || 'Inconnu' },
            { key: 'status', label: 'Statut', render: r => <Badge className={saleStatusClass(r.status)}>{r.status}</Badge> }
          ]}
        />
      </Section>
    </div>
  );
}

// ============================================================
// RAPPORT DE STOCK
// ============================================================
function StockReport({ products }) {
  const [search, setSearch] = useState('');

  const stockOf = (p) => p.stock || 0;
  const totalCartons = sum(products, stockOf);
  const valueBuy = sum(products, p => stockOf(p) * (p.buyPrice || 0));
  const valueSell = sum(products, p => stockOf(p) * (p.price || 0));

  const rupture = products.filter(p => stockOf(p) <= 0);
  const low = products.filter(p => stockOf(p) > 0 && stockOf(p) < SEUIL_STOCK_BAS);

  // Lots en stock avec leur nombre de jours restants
  const lots = [];
  products.forEach(p => (p.lots || []).filter(l => l.stock > 0).forEach(l => {
    lots.push({
      product: p.name,
      productId: p.id,
      lot: l.id,
      qty: l.stock,
      expiry: l.expiry,
      daysLeft: daysUntil(l.expiry),
      promoRate: Number(l.promoRate) || 0
    });
  }));
  const expired = lots.filter(l => l.daysLeft < 0).sort((a, b) => a.daysLeft - b.daysLeft);
  const soon30 = lots.filter(l => l.daysLeft >= 0 && l.daysLeft <= 30);
  const soon90 = lots.filter(l => l.daysLeft > 30 && l.daysLeft <= 90);
  const watch = lots.filter(l => l.daysLeft >= 0 && l.daysLeft <= 90).sort((a, b) => a.daysLeft - b.daysLeft);
  const promoLots = lots.filter(l => l.promoRate > 0);
  const expiredValue = sum(expired, l => l.qty * (products.find(p => p.id === l.productId)?.buyPrice || 0));

  const byType = group(products, p => p.type, (g, p) => {
    g.count++;
    g.cartons = (g.cartons || 0) + stockOf(p);
    g.total += stockOf(p) * (p.buyPrice || 0);
    g.sell = (g.sell || 0) + stockOf(p) * (p.price || 0);
  }).sort((a, b) => b.total - a.total);

  const q = search.trim().toLowerCase();
  const detail = products
    .filter(p => !q || (p.name || '').toLowerCase().includes(q) || String(p.id || '').toLowerCase().includes(q))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base', numeric: true }));

  const expiryBadge = (d) => {
    if (d < 0) return <Badge className="bg-red-100 text-red-700">Expiré ({Math.abs(d)} j)</Badge>;
    if (d <= 30) return <Badge className="bg-red-50 text-red-600">{d} j</Badge>;
    return <Badge className="bg-orange-100 text-orange-700">{d} j</Badge>;
  };

  return (
    <div>
      <StatGrid>
        <Stat label="Produits" value={products.length} />
        <Stat label="Total cartons" value={totalCartons} />
        <Stat label="Valeur d'achat" value={formatMoney(valueBuy)} tone="blue" />
        <Stat label="Valeur de vente" value={formatMoney(valueSell)} tone="blue" />
      </StatGrid>
      <StatGrid>
        <Stat label="Marge potentielle" value={formatMoney(valueSell - valueBuy)} />
        <Stat label="Ruptures" value={rupture.length} tone={rupture.length ? 'red' : 'gray'} sub="Stock à 0" />
        <Stat label="Stock bas" value={low.length} tone={low.length ? 'orange' : 'gray'} sub={`Moins de ${SEUIL_STOCK_BAS} cartons`} />
        <Stat label="Lots en promotion" value={promoLots.length} tone="orange" />
      </StatGrid>
      <StatGrid>
        <Stat label="Lots expirés" value={expired.length} tone={expired.length ? 'red' : 'gray'} sub={`Perte estimée : ${formatMoney(expiredValue)}`} />
        <Stat label="Expirent ≤ 30 j" value={soon30.length} tone={soon30.length ? 'red' : 'gray'} />
        <Stat label="Expirent 31–90 j" value={soon90.length} tone={soon90.length ? 'orange' : 'gray'} />
        <Stat label="Lots en stock" value={lots.length} tone="gray" />
      </StatGrid>

      <Section title="Stock par type de produit">
        <DataTable
          rows={byType}
          columns={[
            { key: 'key', label: 'Type', className: 'font-medium' },
            { key: 'count', label: 'Produits', align: 'right' },
            { key: 'cartons', label: 'Cartons', align: 'right', className: 'font-bold' },
            { key: 'total', label: 'Valeur d\'achat', align: 'right', render: r => formatMoney(r.total) },
            { key: 'sell', label: 'Valeur de vente', align: 'right', render: r => formatMoney(r.sell || 0) }
          ]}
        />
      </Section>

      <Section title="Ruptures et stock bas" hint={`${rupture.length + low.length} produit(s)`}>
        <DataTable
          rows={[...rupture, ...low].sort((a, b) => stockOf(a) - stockOf(b))}
          empty="Aucun produit en rupture ni en stock bas"
          columns={[
            { key: 'id', label: 'Code', className: 'font-mono text-emerald-700 font-bold' },
            { key: 'name', label: 'Produit', className: 'font-medium' },
            { key: 'type', label: 'Type', render: r => r.type || '—' },
            { key: 'stock', label: 'Stock', align: 'right', render: r => `${stockOf(r)} ctn`, className: 'font-bold' },
            { key: 'emp', label: 'Emplacement', render: r => formatEmplacement(r) },
            {
              key: 'etat', label: 'État',
              render: r => stockOf(r) <= 0
                ? <Badge className="bg-red-100 text-red-700">Rupture</Badge>
                : <Badge className="bg-orange-100 text-orange-700">Stock bas</Badge>
            }
          ]}
        />
      </Section>

      <Section title="Lots expirés encore en stock" hint="À retirer de la vente">
        <DataTable
          rows={expired}
          empty="Aucun lot expiré en stock"
          columns={[
            { key: 'product', label: 'Produit', className: 'font-medium' },
            { key: 'lot', label: 'Lot', className: 'font-mono' },
            { key: 'qty', label: 'Quantité', align: 'right', render: r => `${r.qty} ctn`, className: 'font-bold' },
            { key: 'expiry', label: 'Expiration', render: r => formatDate(r.expiry) },
            { key: 'daysLeft', label: 'Retard', render: r => expiryBadge(r.daysLeft) }
          ]}
        />
      </Section>

      <Section title="Lots proches de la péremption" hint="90 jours ou moins">
        <DataTable
          rows={watch}
          empty="Aucun lot proche de la péremption"
          columns={[
            { key: 'product', label: 'Produit', className: 'font-medium' },
            { key: 'lot', label: 'Lot', className: 'font-mono' },
            { key: 'qty', label: 'Quantité', align: 'right', render: r => `${r.qty} ctn`, className: 'font-bold' },
            { key: 'expiry', label: 'Expiration', render: r => formatDate(r.expiry) },
            { key: 'daysLeft', label: 'Reste', render: r => expiryBadge(r.daysLeft) },
            {
              key: 'promo', label: 'Promotion',
              render: r => r.promoRate > 0
                ? <Badge className="bg-orange-500 text-white">-{r.promoRate}%</Badge>
                : <span className="text-gray-400">Aucune</span>
            }
          ]}
        />
      </Section>

      <Section title="Détail du stock par produit" hint={`${detail.length} produit(s)`}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un produit ou un code..."
          className="w-full h-9 px-3 mb-2 border border-gray-200 rounded-lg text-xs"
        />
        <DataTable
          rows={detail}
          maxHeight="max-h-96"
          empty="Aucun produit trouvé"
          columns={[
            { key: 'id', label: 'Code', className: 'font-mono text-emerald-700 font-bold' },
            { key: 'name', label: 'Produit', className: 'font-medium' },
            { key: 'type', label: 'Type', render: r => r.type || '—' },
            { key: 'cond', label: 'Cond.', render: r => r.conditionnement || '—' },
            { key: 'stock', label: 'Stock', align: 'right', render: r => `${stockOf(r)} ctn`, className: 'font-bold' },
            { key: 'buy', label: 'Prix achat', align: 'right', render: r => formatMoney(r.buyPrice || 0) },
            { key: 'price', label: 'Prix vente', align: 'right', render: r => formatMoney(r.price || 0) },
            { key: 'vbuy', label: 'Valeur achat', align: 'right', render: r => formatMoney(stockOf(r) * (r.buyPrice || 0)) },
            { key: 'vsell', label: 'Valeur vente', align: 'right', render: r => formatMoney(stockOf(r) * (r.price || 0)) },
            {
              key: 'promo', label: 'Promo', align: 'center',
              render: r => {
                const rates = (r.lots || []).filter(l => l.stock > 0 && Number(l.promoRate) > 0).map(l => Number(l.promoRate));
                return rates.length
                  ? <Badge className="bg-orange-500 text-white">-{Math.max(...rates)}%</Badge>
                  : <span className="text-gray-400">—</span>;
              }
            },
            { key: 'emp', label: 'Emplacement', render: r => formatEmplacement(r) }
          ]}
        />
      </Section>
    </div>
  );
}

// ============================================================
// RAPPORT D'ACHATS
// ============================================================
function PurchasesReport({ purchases }) {
  const [period, setPeriod] = useState('year');

  // Montants d'un achat (même calcul que la page Achats)
  const calc = (p) => {
    const list = p.products || [];
    const sub = sum(list, x => (x.quantity || 0) * (x.price || 0));
    const afterRemise = sub * (1 - (p.remiseRate || 0) / 100);
    const tvaRate = p.tvaRate ?? 20;
    const tva = afterRemise * (tvaRate / 100);
    return { sub, remise: sub - afterRemise, ht: afterRemise, tva, ttc: afterRemise + tva, cartons: qtyOf(list) };
  };

  const periodPurchases = purchases.filter(p => inPeriod(p.date, period));
  const active = periodPurchases.filter(p => p.status !== 'Annulé');
  const cancelled = periodPurchases.filter(p => p.status === 'Annulé');
  const waiting = periodPurchases.filter(p => p.status === 'En attente');

  const totalHT = sum(active, p => calc(p).ht);
  const totalTVA = sum(active, p => calc(p).tva);
  const totalTTC = sum(active, p => calc(p).ttc);
  const totalRemise = sum(active, p => calc(p).remise);
  const cartons = sum(active, p => calc(p).cartons);
  const suppliersCount = new Set(active.map(p => p.supplier)).size;

  const byStatus = ['Reçu', 'En attente', 'Annulé'].map(st => {
    const list = periodPurchases.filter(p => p.status === st);
    return { key: st, count: list.length, total: sum(list, p => calc(p).ttc) };
  }).filter(r => r.count > 0);

  const bySupplier = group(active, p => p.supplier, (g, p) => {
    const c = calc(p);
    g.count++;
    g.total += c.ttc;
    g.cartons = (g.cartons || 0) + c.cartons;
    g.ht = (g.ht || 0) + c.ht;
    g.last = !g.last || (p.date || '') > g.last ? (p.date || '') : g.last;
  }).sort((a, b) => b.total - a.total);

  const byMonth = group(active, p => (p.date || '').slice(0, 7), (g, p) => {
    const c = calc(p);
    g.count++;
    g.total += c.ttc;
    g.cartons = (g.cartons || 0) + c.cartons;
  }).sort((a, b) => b.key.localeCompare(a.key));

  // Produits achetés
  const prodMap = {};
  active.forEach(p => (p.products || []).forEach(x => {
    const id = x.productId || x.name;
    if (!prodMap[id]) prodMap[id] = { key: id, name: x.name || id, qty: 0, amount: 0 };
    prodMap[id].qty += x.quantity || 0;
    prodMap[id].amount += (x.quantity || 0) * (x.price || 0);
  }));
  const topProducts = Object.values(prodMap).sort((a, b) => b.qty - a.qty).slice(0, 10);

  const detail = [...periodPurchases].sort((a, b) => new Date(b.date) - new Date(a.date));

  return (
    <div>
      <PeriodBar
        period={period}
        onChange={setPeriod}
        info={`${periodPurchases.length} achat(s) sur la période dont ${cancelled.length} annulé(s)`}
      />

      <StatGrid>
        <Stat label="Achats (hors annulés)" value={active.length} />
        <Stat label="Total HT (après remise)" value={formatMoney(totalHT)} />
        <Stat label="TVA" value={formatMoney(totalTVA)} tone="blue" />
        <Stat label="Total TTC" value={formatMoney(totalTTC)} />
      </StatGrid>
      <StatGrid>
        <Stat label="Cartons achetés" value={cartons} tone="blue" />
        <Stat label="Fournisseurs" value={suppliersCount} tone="blue" />
        <Stat label="Remises obtenues" value={formatMoney(totalRemise)} tone="orange" />
        <Stat label="En attente" value={waiting.length} tone="orange" sub={formatMoney(sum(waiting, p => calc(p).ttc))} />
      </StatGrid>

      <Section title="Répartition par statut">
        <DataTable
          rows={byStatus}
          empty="Aucun achat sur cette période"
          columns={[
            { key: 'key', label: 'Statut', render: r => <Badge className={purchaseStatusClass(r.key)}>{r.key}</Badge> },
            { key: 'count', label: 'Nb achats', align: 'right' },
            { key: 'total', label: 'Montant TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' }
          ]}
        />
      </Section>

      <Section title="Par fournisseur" hint="Hors achats annulés">
        <DataTable
          rows={bySupplier}
          columns={[
            { key: 'key', label: 'Fournisseur', className: 'font-medium' },
            { key: 'count', label: 'Nb achats', align: 'right' },
            { key: 'cartons', label: 'Cartons', align: 'right' },
            { key: 'ht', label: 'Total HT', align: 'right', render: r => formatMoney(r.ht || 0) },
            { key: 'total', label: 'Total TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' },
            { key: 'last', label: 'Dernier achat', render: r => formatDate(r.last) }
          ]}
        />
      </Section>

      <Section title="Évolution par mois" hint="Hors achats annulés">
        <DataTable
          rows={byMonth}
          columns={[
            { key: 'key', label: 'Mois' },
            { key: 'count', label: 'Nb achats', align: 'right' },
            { key: 'cartons', label: 'Cartons', align: 'right' },
            { key: 'total', label: 'Total TTC', align: 'right', render: r => formatMoney(r.total), className: 'font-bold' }
          ]}
        />
      </Section>

      <Section title="Top 10 produits achetés" hint="Classés par quantité">
        <DataTable
          rows={topProducts}
          columns={[
            { key: 'name', label: 'Produit', className: 'font-medium' },
            { key: 'qty', label: 'Cartons', align: 'right', className: 'font-bold' },
            { key: 'amount', label: 'Montant HT', align: 'right', render: r => formatMoney(r.amount) },
            { key: 'avg', label: 'Prix moyen', align: 'right', render: r => formatMoney(r.qty ? r.amount / r.qty : 0) }
          ]}
        />
      </Section>

      <Section title="Détail des achats" hint={`${detail.length} achat(s)`}>
        <DataTable
          rows={detail}
          maxHeight="max-h-96"
          empty="Aucun achat sur cette période"
          columns={[
            { key: 'number', label: 'N° facture', className: 'font-mono text-emerald-700 font-bold' },
            { key: 'date', label: 'Date', render: r => formatDate(r.date) },
            { key: 'supplier', label: 'Fournisseur', className: 'font-medium' },
            { key: 'nb', label: 'Produits', align: 'right', render: r => (r.products || []).length },
            { key: 'cartons', label: 'Cartons', align: 'right', render: r => calc(r).cartons },
            { key: 'sub', label: 'Total brut', align: 'right', render: r => formatMoney(calc(r).sub) },
            { key: 'remise', label: 'Remise', align: 'right', render: r => (calc(r).remise > 0 ? `- ${formatMoney(calc(r).remise)}` : '—'), className: 'text-orange-600' },
            { key: 'tva', label: 'TVA', align: 'right', render: r => formatMoney(calc(r).tva) },
            { key: 'ttc', label: 'Total TTC', align: 'right', render: r => formatMoney(calc(r).ttc), className: 'font-bold' },
            { key: 'user', label: 'Utilisateur', render: r => r.userName || 'Inconnu' },
            { key: 'status', label: 'Statut', render: r => <Badge className={purchaseStatusClass(r.status)}>{r.status}</Badge> }
          ]}
        />
      </Section>
    </div>
  );
}