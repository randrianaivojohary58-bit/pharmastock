import { memo, useMemo } from 'react';
import { AlertCircle } from 'lucide-react';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { getPriceForTier, PRICE_TIERS } from '../../utils/pricing';

const MAX_SUGGESTIONS = 20;

const expiryKey = (e) => (e ? new Date(e).getTime() : 8.64e15);

const daysLeftOf = (expiry) => {
  if (!expiry) return null;
  return Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24));
};

const daysBadgeClass = (d) => {
  if (d === null) return 'bg-gray-100 text-gray-500';
  if (d < 0) return 'bg-red-100 text-red-700';
  if (d <= 30) return 'bg-red-50 text-red-600';
  if (d <= 90) return 'bg-orange-100 text-orange-700';
  return 'bg-emerald-100 text-emerald-700';
};

function SaleLine({
  line,
  index,
  products,
  availableProducts,
  clientType,
  info,
  tierLabel,
  onUpdate,
  onRemove,
  canRemove,
  isCaisseMode,
  saleStockDeduit
}) {
  const product = products.find(p => p.id === line.productId);

  const typedText = line.productText ?? (() => {
    if (!product) return '';
    const sameName = products.filter(x => (x.name || '').toLowerCase() === (product.name || '').toLowerCase()).length;
    return sameName > 1 ? `${product.name} (${product.id})` : product.name;
  })();

  // ⚡ Suggestions limitées à 20 max
  const suggestions = useMemo(() => {
    const q = typedText.toLowerCase().trim();
    if (!q) return [];
    return availableProducts
      .filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.id || '').toLowerCase().includes(q)
      )
      .slice(0, MAX_SUGGESTIONS);
  }, [typedText, availableProducts]);

  const lots = useMemo(() => {
    if (!product) return [];
    return (product.lots || [])
      .filter(l => l.stock > 0)
      .sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry));
  }, [product]);

  // ---------- MODE CAISSE ----------
  if (isCaisseMode) {
    const canEditPrice = !saleStockDeduit;
    const caisseRetail = product ? getPriceForTier(product, 'retail') : 0;
    const unit = Number(line.price) || 0;
    const cDiff = caisseRetail - unit;
    const cPct = caisseRetail > 0 ? (cDiff / caisseRetail) * 100 : 0;
    const cost = product ? (Number(product.buyPrice) || 0) : 0;
    const caisseBelowCost = cost > 0 && unit > 0 && unit < cost;

    return (
      <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
        <div className="flex justify-between items-center gap-3">
          <div className="min-w-0">
            <strong className="block text-xs text-gray-800">{product?.name || 'Produit inconnu'}</strong>
            <span className="text-[10px] text-gray-500">
              Lot: {line.lot || '—'} — Qté: {line.quantity} — {tierLabel(line.tier)}
            </span>
          </div>
          <strong className="text-sm text-emerald-700 whitespace-nowrap">{formatMoney(info.total)}</strong>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-[10px] text-gray-500">Prix unitaire</span>
          {canEditPrice ? (
            <input
              type="number" min={0} step={100}
              value={line.price === 0 || line.price === '' ? '' : line.price}
              onChange={(e) => onUpdate(index, 'price', e.target.value)}
              className={`w-32 h-9 px-2 border rounded-lg text-xs font-bold ${
                caisseBelowCost ? 'border-red-400 bg-red-50 text-red-700'
                  : line.tier === 'custom' ? 'border-purple-300 bg-purple-50 text-purple-800'
                  : 'border-gray-200 bg-white text-gray-800'
              }`}
            />
          ) : (
            <strong className="text-xs text-gray-800">{formatMoney(unit)}</strong>
          )}
        </div>
      </div>
    );
  }

  // ---------- MODE NORMAL ----------
  const retailPrice = product ? getPriceForTier(product, 'retail') : 0;
  const isCustom = line.tier === 'custom';
  const buyPrice = product ? (Number(product.buyPrice) || 0) : 0;
  const negoPrice = Number(line.price) || 0;
  const negoDiff = retailPrice - negoPrice;
  const negoPct = retailPrice > 0 ? (negoDiff / retailPrice) * 100 : 0;
  const belowCost = isCustom && buyPrice > 0 && negoPrice > 0 && negoPrice < buyPrice;

  return (
    <div className="grid grid-cols-12 gap-4 items-start">
      {/* Produit + suggestions */}
      <div className="col-span-3 relative">
        <input
          value={typedText}
          onChange={(e) => onUpdate(index, 'productText', e.target.value)}
          placeholder="Rechercher un produit..."
          autoComplete="off"
          className={`w-full h-10 px-3 border rounded-lg text-xs ${
            typedText && !product ? 'border-red-300 bg-red-50' : 'border-gray-200'
          }`}
        />

        {/* Suggestions (20 max) */}
        {typedText && !product && suggestions.length > 0 && (
          <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
            {suggestions.map(p => {
              const fefo = (p.lots || []).filter(l => l.stock > 0)
                .sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry))[0];
              const d = fefo ? daysLeftOf(fefo.expiry) : null;
              const sameName = products.filter(x => (x.name || '').toLowerCase() === (p.name || '').toLowerCase()).length;
              const label = sameName > 1 ? `${p.name} (${p.id})` : p.name;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdate(index, 'productId', p.id)}
                  className="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b border-gray-100 last:border-b-0"
                >
                  <div className="text-xs font-semibold text-gray-800">{label}</div>
                  <div className="text-[10px] text-gray-500 flex gap-2 flex-wrap">
                    <span>{p.id}</span>
                    <span>· Stock {p.stock || 0}</span>
                    {fefo && <span>· FEFO {fefo.id}{d !== null && ` (${d < 0 ? 'expiré' : d + 'j'})`}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {typedText && !product && suggestions.length === 0 && (
          <div className="mt-1 text-[10px] text-red-600">Aucun produit trouvé</div>
        )}

        {product && (
          <div className="mt-1.5 text-[10px] text-gray-500">
            Stock: <strong className="text-emerald-700">{info.stock}</strong> · Dispo: <strong className={info.available === 0 ? 'text-red-600' : 'text-emerald-700'}>{info.available}</strong>
          </div>
        )}
      </div>

      {/* Lot FEFO */}
      <div className="col-span-3">
        {product && !info.hasLots ? (
          <div className="w-full h-10 px-3 border border-red-200 bg-red-50 rounded-lg text-[10px] text-red-600 font-bold flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> Épuisé
          </div>
        ) : (
          <select
            value={line.lot || ''}
            onChange={(e) => onUpdate(index, 'lot', e.target.value)}
            className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs"
            disabled={!product}
          >
            <option value="">Lot FEFO (auto)</option>
            {lots.map(l => {
              const d = daysLeftOf(l.expiry);
              const daysTxt = d === null ? '' : d < 0 ? ` · expiré (${Math.abs(d)}j)` : ` · ${d}j`;
              const promo = l.promoRate > 0 ? ` · PROMO -${l.promoRate}%` : '';
              return (
                <option key={l.id} value={l.id}>
                  {`${l.id} (${l.expiry ? formatDate(l.expiry) : 'sans péremption'})${daysTxt} · ${l.stock} ctn${promo}`}
                </option>
              );
            })}
          </select>
        )}

        {product && line.lot && (() => {
          const selectedLot = product.lots?.find(l => l.id === line.lot);
          if (!selectedLot) return null;
          const d = daysLeftOf(selectedLot.expiry);
          return (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px]">
              <span className={`px-2 py-1 rounded-md font-bold ${daysBadgeClass(d)}`}>
                {d === null ? 'Pas de date' : d < 0 ? `Expiré depuis ${Math.abs(d)} j` : d === 0 ? "Expire aujourd'hui" : `Expire dans ${d} j`}
              </span>
              <span className="text-gray-500">
                Lot : <strong className="text-emerald-700">{selectedLot.stock} ctn</strong>
              </span>
              {selectedLot.promoRate > 0 && (
                <span className="px-2 py-1 rounded-md bg-orange-100 text-orange-700 font-bold">PROMO -{selectedLot.promoRate}%</span>
              )}
            </div>
          );
        })()}
      </div>

      {/* Quantité */}
      <div className="col-span-1">
        <input
          type="number"
          min={1}
          max={info.available || undefined}
          value={line.quantity}
          onChange={(e) => onUpdate(index, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
          className={`w-full h-10 px-3 border rounded-lg text-xs ${
            line.quantity > info.available ? 'border-red-500 bg-red-50' : 'border-gray-200'
          }`}
        />
      </div>

      {/* Tier + prix */}
      <div className="col-span-3">
        <select
          value={line.tier || 'retail'}
          onChange={(e) => onUpdate(index, 'tier', e.target.value)}
          className={`w-full h-10 px-2 border rounded-lg text-[11px] font-semibold ${
            isCustom ? 'border-purple-300 bg-purple-50 text-purple-800' : 'border-gray-200'
          }`}
          disabled={!product}
        >
          {PRICE_TIERS.map(t => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
          <option value="custom">Prix négocié (saisie libre)</option>
        </select>

        {product && isCustom && (
          <div className="mt-1.5">
            <input
              type="number" min={0} step={100}
              value={line.price === 0 || line.price === '' ? '' : line.price}
              onChange={(e) => onUpdate(index, 'price', e.target.value)}
              placeholder="Prix négocié (Ar)"
              className={`w-full h-10 px-2 border rounded-lg text-xs font-bold ${
                belowCost ? 'border-red-400 bg-red-50 text-red-700' : 'border-purple-300 bg-white text-purple-800'
              }`}
            />
            {negoPrice > 0 && retailPrice > 0 && negoDiff > 0 && (
              <p className="mt-1 text-[10px] text-orange-600 font-semibold">
                Remise : {formatMoney(negoDiff)} ({negoPct.toFixed(1)} %) vs détail ({formatMoney(retailPrice)})
              </p>
            )}
            {belowCost && (
              <p className="mt-1 text-[10px] text-red-600 font-bold">
                ⚠ Inférieur au prix d'achat ({formatMoney(buyPrice)})
              </p>
            )}
          </div>
        )}

        {product && !isCustom && (
          <p className={`mt-1.5 text-xs font-bold ${
            line.tier && line.tier !== 'retail' ? 'text-orange-600' : 'text-gray-700'
          }`}>
            P.U. : {formatMoney(line.price)}
          </p>
        )}
      </div>

      {/* Total */}
      <div className="col-span-1 pt-3">
        <span className="text-xs font-bold text-emerald-700">{formatMoney(info.total)}</span>
      </div>

      {/* Supprimer */}
      <button
        onClick={() => onRemove(index)}
        disabled={!canRemove}
        className="col-span-1 h-10 bg-red-50 text-red-600 rounded-lg text-xs hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        ×
      </button>
    </div>
  );
}

export default memo(SaleLine);