import { useState } from 'react';
import { useData } from '../context/DataContext';
import PageHeader from '../components/common/PageHeader';
import SaleModal from '../components/modals/SaleModal';
import InvoiceModal from '../components/modals/InvoiceModal';
import TicketModal from '../components/modals/TicketModal';
import { Receipt, FileText, Star, Calendar, Pencil } from 'lucide-react';
import { formatMoney } from '../utils/format';
import { formatDate } from '../utils/dates';
import { saleTotal, saleRest, isOverdue, CREDIT_DAYS } from '../utils/salesStats';
import SearchBox from '../components/common/SearchBox';

const TABS = [
  { id: 'pending', label: 'À encaisser' },
  { id: 'credit', label: 'Crédits' },
  { id: 'paid', label: 'Historique' }
];

const PERIODS = [
  { id: 'today', label: "Aujourd'hui" },
  { id: 'week', label: 'Cette semaine' },
  { id: 'month', label: 'Ce mois' },
  { id: 'custom', label: 'Personnalisé' },
  { id: 'all', label: 'Tout' }
];

const TH = 'px-4 py-3 text-left font-bold text-white';
const TH_R = 'px-4 py-3 text-right font-bold text-white';

// ⚡ Paiements dont l'argent n'est PAS dans le tiroir-caisse (il est sur le compte Mobile Money)
//    -> ils ne comptent pas dans le montant « Encaissé » de la caisse.
//    Pour exclure aussi les virements/chèques : ['Mobile Money', 'Virement', 'Chèque']
const NON_CAISSE_PAYMENTS = ['Mobile Money'];
const isInCaisse = (sale) => !NON_CAISSE_PAYMENTS.includes(sale.payment);

// ⚡ Heure de la vente (HH:mm) à partir de la date/heure de création
const saleTime = (sale) => {
  if (!sale?.createdAt) return '';
  const d = new Date(sale.createdAt);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

export default function Caisse() {
  const { sales, clients } = useData();
  const [modalOpen, setModalOpen] = useState(false);
  const [editSale, setEditSale] = useState(null);
  const [startAsCredit, setStartAsCredit] = useState(false);
  const [fullEdit, setFullEdit] = useState(false);

  const [lastSale, setLastSale] = useState(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);

  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // ⚡ Récupère le délai de crédit d'un client
  const getClientCreditDays = (clientName) => {
    const client = clients.find(c => c.name === clientName);
    return Number(client?.creditDays) || CREDIT_DAYS;
  };

  const isDateInPeriod = (dateString) => {
    if (periodFilter === 'all') return true;

    const date = new Date(dateString);
    const now = new Date();
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const n = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (periodFilter === 'today') return d.getTime() === n.getTime();

    if (periodFilter === 'week') {
      const day = n.getDay() || 7;
      const startOfWeek = new Date(n);
      startOfWeek.setDate(n.getDate() - day + 1);
      return d >= startOfWeek && d <= n;
    }

    if (periodFilter === 'month') {
      return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
    }

    if (periodFilter === 'custom') {
      if (!customStart && !customEnd) return true;
      const start = customStart ? new Date(customStart + 'T00:00:00') : null;
      const end = customEnd ? new Date(customEnd + 'T23:59:59') : null;
      if (start && d < start) return false;
      if (end && d > end) return false;
      return true;
    }

    return true;
  };

  const q = search.trim().toLowerCase();
  const matches = (sale) =>
    !q ||
    (sale.number || '').toLowerCase().includes(q) ||
    (sale.client || '').toLowerCase().includes(q) ||
    (sale.userName || '').toLowerCase().includes(q);

  const isFideleSale = (sale) => !!clients.find(c => c.name === sale.client)?.fidele;
  const clientOverdueCount = (sale) => sales.filter(s => s.client === sale.client && isOverdue(s)).length;

  const pendingAll = sales.filter(s => s.status === 'En attente' && isDateInPeriod(s.date));
  const pendingSales = pendingAll
    .filter(matches)
    .sort((a, b) => (new Date(b.date) - new Date(a.date)) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));

  const creditAll = sales
    .filter(s => s.status === 'Partielle')
    .sort((a, b) => (a.echeance || '9999').localeCompare(b.echeance || '9999'));
  const creditSales = creditAll.filter(matches);
  const totalCreditRest = creditAll.reduce((a, s) => a + saleRest(s), 0);

  const paidAll = sales.filter(s => s.status === 'Payée' && isDateInPeriod(s.date));
  const paidSales = paidAll
    .filter(matches)
    .sort((a, b) => (new Date(b.date) - new Date(a.date)) || (new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));

  // Encaissé en caisse (espèces...) vs encaissé hors caisse (Mobile Money)
  const caissePaid = paidAll.filter(isInCaisse);
  const caisseTotal = caissePaid.reduce((a, s) => a + saleTotal(s), 0);
  const hors = paidAll.filter(s => !isInCaisse(s));
  const horsCaisseTotal = hors.reduce((a, s) => a + saleTotal(s), 0);

  const counts = { pending: pendingSales.length, credit: creditSales.length, paid: paidSales.length };

  const handleOpenCaisse = (sale = null, credit = false, full = false) => {
    setEditSale(sale);
    setStartAsCredit(credit);
    setFullEdit(full);
    setModalOpen(true);
  };

  // ⚡ Bouton « Modifier la vente » (édition complète, même si déjà encaissée)
  const editButton = (sale, size = 'w-8 h-8') => (
    <button
      onClick={() => handleOpenCaisse(sale, false, true)}
      className={`${size} bg-amber-50 text-amber-600 rounded-lg hover:bg-amber-100 flex items-center justify-center`}
      title="Modifier la vente"
    >
      <Pencil className="w-3.5 h-3.5" />
    </button>
  );

  const handleSaleComplete = (saleData, docType) => {
    // ⚡ La facture/ticket a besoin de l'heure : on la reprend de la vente enregistrée (ou l'heure actuelle)
    const saved = sales.find(s => s.number === saleData.number);
    setLastSale({
      ...saleData,
      createdAt: saleData.createdAt || saved?.createdAt || new Date().toISOString()
    });
    setModalOpen(false);
    if (docType === 'Ticket') setTicketOpen(true);
    else setInvoiceOpen(true);
  };

  const emptyRow = (cols, text) => (
    <tr>
      <td colSpan={cols} className="p-8 text-center text-gray-500">{text}</td>
    </tr>
  );

  const noResult = search || (tab !== 'credit' && periodFilter !== 'all') ? 'Aucun résultat pour ces critères' : null;

  return (
    <div className="w-full pb-10">
      <PageHeader title="Caisse" subtitle="Encaissement des ventes" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="bg-orange-50/60 border-2 border-orange-500 rounded-xl p-4">
          <span className="block text-xs font-semibold text-orange-800">À encaisser</span>
          <strong className="block text-xl mt-1 text-orange-600">
            {formatMoney(pendingAll.reduce((a, s) => a + saleTotal(s), 0))}
          </strong>
          <span className="block text-[11px] text-gray-500 mt-1">{pendingAll.length} vente(s) en attente</span>
        </div>
        <div className="bg-red-50/60 border-2 border-red-500 rounded-xl p-4">
          <span className="block text-xs font-semibold text-red-800">Crédits restants</span>
          <strong className={`block text-xl mt-1 ${totalCreditRest > 0 ? 'text-red-600' : 'text-gray-800'}`}>
            {formatMoney(totalCreditRest)}
          </strong>
          <span className="block text-[11px] text-gray-500 mt-1">{creditAll.length} vente(s) à solder</span>
        </div>
        <div className="bg-emerald-50/60 border-2 border-emerald-500 rounded-xl p-4">
          <span className="block text-xs font-semibold text-emerald-800">Encaissé</span>
          <strong className="block text-xl mt-1 text-emerald-700">
            {formatMoney(caisseTotal)}
          </strong>
          <span className="block text-[11px] text-gray-500 mt-1">
            {caissePaid.length} vente(s) en caisse · {PERIODS.find(p => p.id === periodFilter)?.label.toLowerCase()}
          </span>
          {horsCaisseTotal > 0 && (
            <span className="block text-[11px] text-sky-700 font-semibold mt-0.5">
              + {formatMoney(horsCaisseTotal)} en Mobile Money ({hors.length}) — hors caisse
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div className="flex gap-1 bg-emerald-50 border border-emerald-100 p-1 rounded-lg self-start">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-emerald-600 text-white shadow-sm' : 'text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              {t.label} <span className={tab === t.id ? 'text-emerald-100 font-normal' : 'text-emerald-500 font-normal'}>({counts[t.id]})</span>
            </button>
          ))}
        </div>

        <SearchBox value={search} onSearch={setSearch} placeholder="Rechercher (facture, client...)" className="" widthClass="sm:w-72">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="h-10 px-3 bg-white border border-emerald-200 rounded-lg text-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          >
            {PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </SearchBox>
      </div>

      {periodFilter === 'custom' && (
        <div className="mb-4 p-3 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span className="text-xs font-bold text-emerald-900">Période personnalisée</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-gray-600">Du</label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-9 px-2 border border-emerald-200 rounded-lg bg-white text-xs"
            />
            <label className="text-gray-600">au</label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-9 px-2 border border-emerald-200 rounded-lg bg-white text-xs"
            />
          </div>
          {(customStart || customEnd) && (
            <button
              type="button"
              onClick={() => { setCustomStart(''); setCustomEnd(''); }}
              className="px-2 py-1 text-[11px] font-semibold text-red-600 underline hover:text-red-700"
            >
              Effacer
            </button>
          )}
          <span className="text-[10px] text-gray-500 ml-auto">
            {pendingSales.length + paidSales.length} vente(s) dans cette plage
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm">
        <div>

          {/* ===== À ENCAISSER ===== */}
          {tab === 'pending' && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-20 bg-emerald-600">
                <tr>
                  <th className={`${TH} rounded-tl-2xl`}>Facture</th>
                  <th className={TH}>Date</th>
                  <th className={TH}>Client</th>
                  <th className={TH}>Magasinier</th>
                  <th className={TH_R}>Total</th>
                  <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingSales.length === 0
                  ? emptyRow(6, noResult || 'Aucune vente en attente')
                  : pendingSales.map(sale => {
                      const fidele = isFideleSale(sale);
                      const late = clientOverdueCount(sale);
                      const canCredit = fidele && late === 0;
                      // ⚡ Affiche le vrai délai du client
                      const clientCreditDays = getClientCreditDays(sale.client);
                      return (
                        <tr key={sale.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                          <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{sale.number}</td>
                          <td className="px-4 py-3">
                          {formatDate(sale.date)}
                          {saleTime(sale) && <div className="text-[10px] text-gray-500 font-semibold">{saleTime(sale)}</div>}
                        </td>
                          <td className="px-4 py-3">
                            <strong className="text-gray-800">{sale.client}</strong>
                            {fidele && <Star className="inline w-3 h-3 ml-1 text-yellow-500 fill-yellow-500" />}
                            {fidele && late > 0 && (
                              <span className="block text-[10px] font-bold text-red-600">
                                Crédit bloqué : {late} facture(s) en retard
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-600">{sale.userName || '—'}</td>
                          <td className="px-4 py-3 text-right font-bold">{formatMoney(saleTotal(sale))}</td>
                          <td className="px-4 py-3">
                            <div className="flex justify-center gap-2">
                              {editButton(sale)}
                              {fidele && (
                                <button
                                  onClick={() => handleOpenCaisse(sale, true)}
                                  disabled={!canCredit}
                                  title={canCredit ? `Livrer maintenant, paiement sous ${clientCreditDays} jours` : 'Ce client a des factures en retard'}
                                  className="px-3 py-1.5 border border-emerald-300 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  Crédit {clientCreditDays} j
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenCaisse(sale)}
                                className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
                              >
                                Encaisser
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          )}

          {/* ===== CRÉDITS ===== */}
          {tab === 'credit' && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-20 bg-emerald-600">
                <tr>
                  <th className={`${TH} rounded-tl-2xl`}>Facture</th>
                  <th className={TH}>Client</th>
                  <th className={TH_R}>Total</th>
                  <th className={TH_R}>Payé</th>
                  <th className={TH_R}>Reste à payer</th>
                  <th className={TH}>Échéance</th>
                  <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Action</th>
                </tr>
              </thead>
              <tbody>
                {creditSales.length === 0
                  ? emptyRow(7, noResult || 'Aucun crédit en cours')
                  : creditSales.map(sale => {
                      const late = isOverdue(sale);
                      return (
                        <tr key={sale.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                          <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{sale.number}</td>
                          <td className="px-4 py-3"><strong className="text-gray-800">{sale.client}</strong></td>
                          <td className="px-4 py-3 text-right">{formatMoney(saleTotal(sale))}</td>
                          <td className="px-4 py-3 text-right text-gray-600">{formatMoney(sale.paid || 0)}</td>
                          <td className={`px-4 py-3 text-right font-bold ${late ? 'text-red-600' : 'text-orange-600'}`}>
                            {formatMoney(saleRest(sale))}
                          </td>
                          <td className="px-4 py-3">
                            {sale.echeance ? (
                              <span className={late ? 'text-red-600 font-bold' : 'text-gray-600'}>
                                {formatDate(sale.echeance)}{late ? ' (retard)' : ''}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-center gap-1">
                              <button
                                onClick={() => { setLastSale(sale); setInvoiceOpen(true); }}
                                className="w-8 h-8 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 flex items-center justify-center"
                                title="Voir la facture"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              {editButton(sale)}
                              <button
                                onClick={() => handleOpenCaisse(sale)}
                                className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
                              >
                                Encaisser
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          )}

          {/* ===== HISTORIQUE ===== */}
          {tab === 'paid' && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-20 bg-emerald-600">
                <tr>
                  <th className={`${TH} rounded-tl-2xl`}>Facture</th>
                  <th className={TH}>Date</th>
                  <th className={TH}>Client</th>
                  <th className={TH}>Encaissé par</th>
                  <th className={TH_R}>Total</th>
                  <th className="px-4 py-3 text-center font-bold text-white rounded-tr-2xl">Documents</th>
                </tr>
              </thead>
              <tbody>
                {paidSales.length === 0
                  ? emptyRow(6, noResult || 'Aucune vente encaissée')
                  : paidSales.map(sale => (
                      <tr key={sale.id} className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/40 hover:bg-emerald-100/60 transition-colors">
                        <td className="px-4 py-3 font-mono text-emerald-700 font-bold">{sale.number}</td>
                        <td className="px-4 py-3">
                          {formatDate(sale.date)}
                          {saleTime(sale) && <div className="text-[10px] text-gray-500 font-semibold">{saleTime(sale)}</div>}
                        </td>
                        <td className="px-4 py-3"><strong className="text-gray-800">{sale.client}</strong></td>
                        <td className="px-4 py-3 text-gray-600">{sale.userName || 'Inconnu'}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatMoney(saleTotal(sale))}
                          {!isInCaisse(sale) && <div className="text-[10px] font-semibold text-sky-600">{sale.payment} · hors caisse</div>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-center gap-1">
                            <button
                              onClick={() => { setLastSale(sale); setInvoiceOpen(true); }}
                              className="w-7 h-7 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 flex items-center justify-center"
                              title="Facture"
                            >
                              <FileText className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => { setLastSale(sale); setTicketOpen(true); }}
                              className="w-7 h-7 bg-purple-50 text-purple-600 rounded hover:bg-purple-100 flex items-center justify-center"
                              title="Ticket de caisse"
                            >
                              <Receipt className="w-3 h-3" />
                            </button>
                            {editButton(sale, 'w-7 h-7')}
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {tab === 'credit' && (
        <p className="mt-2 text-[11px] text-gray-400">Le filtre de période ne s'applique pas aux crédits : une dette reste toujours visible.</p>
      )}

      <SaleModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        sale={editSale}
        startAsCredit={startAsCredit}
        fullEdit={fullEdit}
        onSuccess={handleSaleComplete}
      />

      <InvoiceModal
        isOpen={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
        sale={lastSale}
      />

      <TicketModal
        isOpen={ticketOpen}
        onClose={() => setTicketOpen(false)}
        sale={lastSale}
      />
    </div>
  );
}