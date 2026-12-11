import { memo, useMemo } from 'react';
import { AlertCircle } from 'lucide-react';
import ProductSearch from './ProductSearch';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { getPriceForTier, PRICE_TIERS } from '../../utils/pricing';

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
  line, index, products, availableProducts, clientType, info, tierLabel,
  onUpdate, onRemove, canRemove, isCaisseMode, saleStockDeduit
}) {
  const product = useMemo(
    () => products.find(p => p.id === line.productId),
    [products, line.productId]
  );

  const lots = useMemo(() => {
    if (!product) return [];
    return (product.lots || [])
      .filter(l => l.stock > 0)
      .sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry));
  }, [product]);

  // ⚡ Callback stable pour ProductSearch
  const handleSelectProduct = (p) => {
    onUpdate(index, 'productId', p.id);
  };

  if (isCaisseMode) {
    const canEditPrice = !saleStockDeduit;
    const caisseRetail = product ? getPriceForTier(product, 'retail') : 0;
    const unit = Number(line.price) || 0;
    const cost = product ? (Number(product.buyPrice) || 0) : 0;
    const caisseBelowCost = cost > 0 && unit > 0 && unit < cost;
    return (
      <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
        <div className="flex justify-between items-center gap-3">
          <strong className="block text-xs text-gray-800">{product?.name || 'Produit inconnu'}</strong>
          <strong className="text-sm text-emerald-700 whitespace-nowrap">{formatMoney(info.total)}</strong>
        </div>
        {canEditPrice ? (
          <input
            type="number" min={0} step={100}
            value={line.price || ''}
            onChange={(e) => onUpdate(index, 'price', e.target.value)}
            className={`mt-2 w-32 h-9 px-2 border rounded-lg text-xs font-bold ${
              caisseBelowCost ? 'border-red-400 bg-red-50 text-red-700' : 'border-gray-200 bg-white'
            }`}
          />
        ) : (
          <strong className="block mt-2 text-xs">{formatMoney(unit)}</strong>
        )}
      </div>
    );
  }

  const retailPrice = product ? getPriceForTier(product, 'retail') : 0;
  const isCustom = line.tier === 'custom';
  const buyPrice = product ? (Number(product.buyPrice) || 0) : 0;
  const negoPrice = Number(line.price) || 0;
  const negoDiff = retailPrice - negoPrice;

  return (
    <div className="grid grid-cols-12 gap-4 items-start">
      <div className="col-span-3">
        <ProductSearch
          value={product}
          availableProducts={availableProducts}
          products={products}
          onSelect={handleSelectProduct}
        />
        {product && (
          <div className="mt-1.5 text-[10px] text-gray-500">
            Stock: <strong className="text-emerald-700">{info.stock}</strong> · Dispo: <strong className={info.available === 0 ? 'text-orange-600' : 'text-emerald-700'}>{info.available}</strong>
          </div>
        )}
      </div>

      <div className="col-span-3">
        {product && !info.hasLots ? (
          <div className="w-full h-10 px-3 border border-orange-200 bg-orange-50 rounded-lg text-[10px] text-orange-700 font-bold flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> Épuisé — vente autorisée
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
              <strong className="text-emerald-700">{selectedLot.stock} ctn</strong>
            </div>
          );
        })()}
      </div>

      <div className="col-span-1">
        <input
          type="number"
          min={1}
          value={line.quantity}
          onChange={(e) => onUpdate(index, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
          className={`w-full h-10 px-3 border rounded-lg text-xs ${
            line.quantity > info.available ? 'border-orange-400 bg-orange-50' : 'border-gray-200'
          }`}
        />
      </div>

      <div className="col-span-3">
        <select
          value={line.tier || 'retail'}
          onChange={(e) => onUpdate(index, 'tier', e.target.value)}
          className={`w-full h-10 px-2 border rounded-lg text-[11px] font-semibold ${
            isCustom ? 'border-purple-300 bg-purple-50 text-purple-800' : 'border-gray-200'
          }`}
          disabled={!product}
        >
          {PRICE_TIERS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          <option value="custom">Prix négocié (saisie libre)</option>
        </select>

        {product && isCustom && (
          <input
            type="number" min={0} step={100}
            value={line.price || ''}
            onChange={(e) => onUpdate(index, 'price', e.target.value)}
            className={`mt-1.5 w-full h-10 px-2 border rounded-lg text-xs font-bold ${
              buyPrice > 0 && negoPrice > 0 && negoPrice < buyPrice
                ? 'border-red-400 bg-red-50 text-red-700'
                : 'border-purple-300 bg-white text-purple-800'
            }`}
          />
        )}
        {product && !isCustom && (
          <p className={`mt-1.5 text-xs font-bold ${line.tier !== 'retail' ? 'text-orange-600' : 'text-gray-700'}`}>
            P.U. : {formatMoney(line.price)}
          </p>
        )}
      </div>

      <div className="col-span-1 pt-3">
        <span className="text-xs font-bold text-emerald-700">{formatMoney(info.total)}</span>
      </div>

      <button
        onClick={() => onRemove(index)}
        disabled={!canRemove}
        className="col-span-1 h-10 bg-red-50 text-red-600 rounded-lg text-xs hover:bg-red-100 disabled:opacity-40"
      >
        ×
      </button>
    </div>
  );
}

export default memo(SaleLine);