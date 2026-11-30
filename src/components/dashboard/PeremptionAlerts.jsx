import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, AlertTriangle, Percent, Ban, AlertCircle } from 'lucide-react';
import { formatDate } from '../../utils/dates';
import LotModal from '../modals/LotModal';

// Calcule le nombre de jours restants de manière défensive.
// Retourne un nombre fini ou null si la date est invalide.
const safeDaysUntil = (expiry) => {
  if (!expiry) return null;
  const d = new Date(expiry);
  if (isNaN(d.getTime())) return null;
  return Math.ceil((d - new Date()) / (1000 * 60 * 60 * 24));
};

export default function PeremptionAlerts({ products }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState('soon'); // 'soon' | 'mid' | 'expired'
  const [modalOpen, setModalOpen] = useState(false);
  const [edit, setEdit] = useState({ productId: null, lotId: null });

  // ===== Collecte des lots en stock =====
  const all = [];
  const invalid = []; // lots sans date exploitable
  products.forEach(p => {
    (p.lots || []).filter(l => l.stock > 0).forEach(lot => {
      const daysLeft = safeDaysUntil(lot.expiry);
      const base = {
        productId: p.id,
        product: p.name,
        lot: lot.id,
        qty: lot.stock,
        expiry: lot.expiry,
        daysLeft,
        promoRate: Number(lot.promoRate) || 0
      };
      if (daysLeft === null) {
        invalid.push(base);
      } else if (daysLeft <= 180) {
        all.push(base);
      }
    });
  });

  const expired = all.filter(a => a.daysLeft < 0).sort((a, b) => a.daysLeft - b.daysLeft);

  const soon = all
    .filter(a => a.daysLeft >= 0 && a.daysLeft <= 90)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const mid = all
    .filter(a => a.daysLeft > 90 && a.daysLeft <= 180)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const d30 = soon.filter(a => a.daysLeft <= 30).length;
  const d31to90 = soon.filter(a => a.daysLeft > 30).length;
  const expiredQty = expired.reduce((s, a) => s + a.qty, 0);

  const toPromote = soon.filter(a => !a.promoRate);

  // Auto-switch : placer sur l'onglet le plus pertinent
  useEffect(() => {
    if (expired.length > 0) setTab('expired');
    else if (soon.length > 0) setTab('soon');
    else if (mid.length > 0) setTab('mid');
    else setTab('soon');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired.length, soon.length, mid.length]);

  const rows =
    tab === 'expired' ? expired
    : tab === 'mid' ? mid
    : soon;

  const fallbackTab =
    tab === 'soon' && mid.length > 0 ? { key: 'mid', label: `Voir les lots de 3–6 mois (${mid.length})` }
    : tab === 'mid' && soon.length > 0 ? { key: 'soon', label: `Voir les lots ≤ 90 j (${soon.length})` }
    : tab === 'soon' && expired.length > 0 ? { key: 'expired', label: `Voir les lots expirés (${expired.length})` }
    : tab === 'mid' && expired.length > 0 ? { key: 'expired', label: `Voir les lots expirés (${expired.length})` }
    : tab === 'expired' && soon.length > 0 ? { key: 'soon', label: `Voir les lots ≤ 90 j (${soon.length})` }
    : tab === 'expired' && mid.length > 0 ? { key: 'mid', label: `Voir les lots de 3–6 mois (${mid.length})` }
    : null;

  const openPromo = (a) => {
    setEdit({ productId: a.productId, lotId: a.lot });
    setModalOpen(true);
  };

  const badge = (d) => {
    if (d < 0) return { cls: 'bg-red-100 text-red-700', label: `Expiré depuis ${Math.abs(d)} j` };
    if (d <= 30) return { cls: 'bg-red-50 text-red-600', label: `${d} j` };
    if (d <= 90) return { cls: 'bg-orange-100 text-orange-700', label: `${d} j` };
    return { cls: 'bg-amber-100 text-amber-700', label: `${d} j` };
  };

  return (
    <div className="bg-white border-2 border-red-300 rounded-xl flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-red-100 bg-red-50 flex justify-between items-start">
        <div>
          <h3 className="text-sm font-bold text-red-900">Péremption des lots</h3>
          <span className="text-xs text-red-700">
            {expired.length} expiré(s) · {d30} ≤ 30 j · {d31to90} entre 31 et 90 j · {mid.length} entre 3 et 6 mois
          </span>
        </div>
        <button onClick={() => navigate('/lots')} className="text-[11px] text-red-700 font-semibold hover:underline flex items-center gap-1">
          Voir les lots <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Alerte lots invalides (sans date exploitable) */}
      {invalid.length > 0 && (
        <div className="px-4 pt-3">
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2 text-[11px]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <strong>{invalid.length} lot(s) sans date de péremption valide.</strong>{' '}
              À vérifier dans la page Lots (date manquante ou mal formée).
            </div>
          </div>
        </div>
      )}

      {/* Alertes */}
      {(toPromote.length > 0 || expired.length > 0) && (
        <div className="px-4 pt-3 space-y-2">
          {toPromote.length > 0 && (
            <div className="flex items-start gap-2 bg-orange-50 border border-orange-200 text-orange-800 rounded-lg px-3 py-2 text-[11px]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-orange-500" />
              <div>
                <strong>{toPromote.length} lot(s) proche(s) de la péremption sans promotion.</strong>{' '}
                Ajoutez une promotion pour les écouler avant la date limite.
              </div>
            </div>
          )}
          {expired.length > 0 && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-[11px]">
              <Ban className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <div>
                <strong>{expired.length} lot(s) expiré(s) encore en stock ({expiredQty} ctn).</strong>{' '}
                À retirer de la vente.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Onglets */}
      <div className="px-4 pt-3 flex flex-wrap gap-2">
        <button
          onClick={() => setTab('soon')}
          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
            tab === 'soon' ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          ≤ 90 j ({soon.length})
        </button>
        <button
          onClick={() => setTab('mid')}
          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
            tab === 'mid' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          3 – 6 mois ({mid.length})
        </button>
        <button
          onClick={() => setTab('expired')}
          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
            tab === 'expired' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Expirés ({expired.length})
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="text-center py-8 px-4">
          <p className="text-xs text-emerald-700 mb-2">
            {tab === 'expired'
              ? 'Aucun lot expiré en stock'
              : tab === 'mid'
                ? 'Aucun lot entre 3 et 6 mois'
                : 'Aucun lot proche de la péremption (≤ 90 j)'}
          </p>
          {fallbackTab && (
            <button
              onClick={() => setTab(fallbackTab.key)}
              className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 underline"
            >
              {fallbackTab.label} →
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto max-h-80 overflow-y-auto mt-3">
          <table className="w-full text-xs">
            <thead className="bg-red-500 text-white sticky top-0">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">Produit</th>
                <th className="px-4 py-2 text-left font-semibold">Lot</th>
                <th className="px-4 py-2 text-right font-semibold">Qté</th>
                <th className="px-4 py-2 text-left font-semibold">Expiration</th>
                <th className="px-4 py-2 text-left font-semibold">Reste</th>
                {tab !== 'expired' && <th className="px-4 py-2 text-left font-semibold">Promotion</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((a, i) => {
                const b = badge(a.daysLeft);
                return (
                  <tr key={`${a.productId}-${a.lot}-${i}`} className="border-t border-gray-100 even:bg-red-50/40">
                    <td className="px-4 py-2 text-gray-800 font-medium">{a.product}</td>
                    <td className="px-4 py-2 font-mono text-gray-600">{a.lot}</td>
                    <td className="px-4 py-2 text-right font-semibold">{a.qty} ctn</td>
                    <td className="px-4 py-2 text-gray-600">{formatDate(a.expiry)}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.cls}`}>{b.label}</span>
                    </td>
                    {tab !== 'expired' && (
                      <td className="px-4 py-2">
                        {a.promoRate > 0 ? (
                          <button
                            onClick={() => openPromo(a)}
                            title="Modifier la promotion"
                            className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-[10px] font-bold hover:bg-emerald-200"
                          >
                            -{a.promoRate}%
                          </button>
                        ) : (
                          <button
                            onClick={() => openPromo(a)}
                            className="px-2 py-1 bg-orange-500 text-white rounded-lg text-[10px] font-bold hover:bg-orange-600 flex items-center gap-1"
                          >
                            <Percent className="w-3 h-3" /> Ajouter
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <LotModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        productId={edit.productId}
        lotId={edit.lotId}
      />
    </div>
  );
}