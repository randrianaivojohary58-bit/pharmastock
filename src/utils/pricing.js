// Calcul des prix de vente à partir du prix d'achat et de la marge du fournisseur

// Marges par défaut (identiques aux anciens coefficients : x1.20 / x1.15 / x1.10)
export const DEFAULT_MARGINS = { margin: 20, marginRevendeur: 15, marginGrossiste: 10 };

// Prix de vente = prix d'achat x (1 + marge / 100), arrondi à l'ariary
export const priceFromMargin = (buyPrice, marginPct) =>
  Math.round((Number(buyPrice) || 0) * (1 + (Number(marginPct) || 0) / 100));

// Marges d'un fournisseur (valeurs par défaut si non renseignées)
export const getSupplierMargins = (supplier) => ({
  margin: supplier?.margin ?? DEFAULT_MARGINS.margin,
  marginRevendeur: supplier?.marginRevendeur ?? DEFAULT_MARGINS.marginRevendeur,
  marginGrossiste: supplier?.marginGrossiste ?? DEFAULT_MARGINS.marginGrossiste
});

// Les trois prix de vente d'un produit
export const getSellPrices = (buyPrice, margins) => ({
  price: priceFromMargin(buyPrice, margins.margin),
  priceRevendeur: priceFromMargin(buyPrice, margins.marginRevendeur),
  priceGrossiste: priceFromMargin(buyPrice, margins.marginGrossiste)
});

// Produits "d'un fournisseur" = produits dont le DERNIER achat reçu vient de ce fournisseur.
export const getProductsOfSupplier = (supplierId, purchases, products) => {
  const lastSupplierByProduct = {};
  [...(purchases || [])]
    .filter(p => p.status === 'Reçu')
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .forEach(p => {
      (p.products || []).forEach(l => {
        if (!(l.productId in lastSupplierByProduct)) lastSupplierByProduct[l.productId] = p.supplierId;
      });
    });
  return (products || []).filter(p => lastSupplierByProduct[p.id] === supplierId);
};

// ============================================================
// ARRONDI : 16500 → 17000 (arrondi au millier le plus proche, seuil 500)
//   - 16300 → 16000
//   - 16499 → 16000
//   - 16500 → 17000
//   - 16501 → 17000
// ============================================================
export const roundToNearestThousand = (value) => {
  const n = Number(value) || 0;
  if (n <= 0) return 0;
  return Math.round(n / 1000) * 1000;
};

// ============================================================
// 4 NIVEAUX DE PRIX utilisables dans une vente
// ============================================================
export const PRICE_TIERS = [
  { id: 'revendeur',  label: 'Prix revendeur', hint: 'Pharmacie / Clinique / Hôpital / Revendeur' },
  { id: 'discount5',  label: 'Remisé 5 %',     hint: 'sur le prix de vente' },
  { id: 'discount10', label: 'Remisé 10 %',    hint: 'sur le prix de vente' },
  { id: 'retail',     label: 'Prix de vente',  hint: 'détail (arrondi au millier)' }
];

// Types de clients qui utilisent le prix revendeur par défaut
export const RESELLER_CLIENT_TYPES = ['revendeur', 'pharmacie', 'clinique', 'hôpital', 'hopital'];

// Retourne le prix unitaire selon le niveau choisi
//   - baseProduct = objet produit ({ price, priceRevendeur, ... })
//   - tierId      = 'revendeur' | 'discount5' | 'discount10' | 'retail'
export const getPriceForTier = (baseProduct, tierId) => {
  if (!baseProduct) return 0;
  const retail = roundToNearestThousand(baseProduct.price || 0);
  switch (tierId) {
    case 'revendeur':
      return Number(baseProduct.priceRevendeur || retail) || retail;
    case 'discount5':
      return Math.round(retail * 0.95);
    case 'discount10':
      return Math.round(retail * 0.90);
    case 'retail':
    default:
      return retail;
  }
};

// Niveau par défaut selon le type de client
export const defaultTierForClient = (clientType) => {
  const t = String(clientType || '').trim().toLowerCase();
  if (RESELLER_CLIENT_TYPES.includes(t)) return 'revendeur';
  return 'retail';
};