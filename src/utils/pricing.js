// Calcul des prix de vente à partir du prix d'achat et de la marge du fournisseur

// Marges par défaut (identiques aux anciens coefficients : x1.20 / x1.15 / x1.10)
export const DEFAULT_MARGINS = {
  margin: 20, marginRevendeur: 15, marginGrossiste: 10
};

// Prix de vente = prix d'achat x (1 + marge / 100), arrondi à l'ariary
export const priceFromMargin = (buyPrice, marginPct) =>
  Math.round((Number(buyPrice) || 0) * (1 + (Number(marginPct) || 0) / 100));

// Marges d'un fournisseur (valeurs par défaut si non renseignées)
export const getSupplierMargins = (supplier) => ({
  margin: supplier?.margin ?? DEFAULT_MARGINS.margin,
  marginRevendeur: supplier?.marginRevendeur ?? DEFAULT_MARGINS.marginRevendeur,
  marginGrossiste: supplier?.marginGrossiste ?? DEFAULT_MARGINS.marginGrossiste
});

// ============================================================
// MAJORATIONS depuis le prix revendeur :
//   Somava         = revendeur × 1.10   (+10 %)
//   mahasoa vaovao = revendeur × 1.15   (+15 %)
//   salfa vohema   = revendeur × 1.21   (+21 %)
// ============================================================
export const SOMAVA_RATE = 0.10;      // +10 % sur le revendeur
export const DISCOUNT5_RATE = 0.15;   // +15 % sur le revendeur
export const DISCOUNT10_RATE = 0.21;  // +21 % sur le revendeur

// Les prix de vente d'un produit, calculés en cascade depuis le prix revendeur
export const getSellPrices = (buyPrice, margins) => {
  const priceRevendeur = priceFromMargin(buyPrice, margins.marginRevendeur);
  const priceSomava = Math.round(priceRevendeur * (1 + SOMAVA_RATE));
  const priceDiscount5 = Math.round(priceRevendeur * (1 + DISCOUNT5_RATE));
  const priceDiscount10 = Math.round(priceRevendeur * (1 + DISCOUNT10_RATE));
  return {
    price: priceFromMargin(buyPrice, margins.margin),
    priceRevendeur,
    priceGrossiste: priceFromMargin(buyPrice, margins.marginGrossiste),
    priceSomava,
    priceDiscount5,
    priceDiscount10
  };
};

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
// ARRONDI : toujours vers le HAUT, jamais vers le bas
//   - Prix de 1 000 Ar et plus : au millier supérieur
//       16 500 → 17 000 · 10 100 → 11 000 · 5 694 → 6 000 · 16 000 → 16 000
//   - Prix inférieur à 1 000 Ar : aux 500 Ar supérieurs
//       270 → 500 · 400 → 500 · 500 → 500 · 600 → 1 000
// ============================================================
export const roundUpToThousand = (value) => {
  const n = Number(value) || 0;
  if (n <= 0) return 0;
  if (n < 1000) return Math.ceil(n / 500) * 500;
  return Math.ceil(n / 1000) * 1000;
};

// Ancien nom conservé pour ne pas casser les imports existants
export const roundToNearestThousand = roundUpToThousand;

// ============================================================
// 5 NIVEAUX DE PRIX utilisables dans une vente
// ============================================================
export const PRICE_TIERS = [
  { id: 'revendeur',  label: 'Prix revendeur',    hint: 'Prix de base — Pharmacie / Clinique / Hôpital / Revendeur' },
  { id: 'somava',     label: 'Somava',            hint: 'prix revendeur +10 %' },
  { id: 'discount5',  label: 'mahasoa vaovao',    hint: 'prix revendeur +15 %' },
  { id: 'discount10', label: 'salfa vohema',      hint: 'prix revendeur +21 %' },
  { id: 'retail',     label: 'Prix de vente',     hint: 'détail (prix revendeur arrondi au millier supérieur)' }
];

// Types de clients qui utilisent le prix revendeur par défaut
export const RESELLER_CLIENT_TYPES = ['revendeur', 'pharmacie', 'clinique', 'hôpital', 'hopital'];

// Retourne le prix unitaire selon le niveau choisi
export const getPriceForTier = (baseProduct, tierId) => {
  if (!baseProduct) return 0;

  // Prix revendeur = base de tous les autres paliers
  const revendeur = Number(baseProduct.priceRevendeur) || Number(baseProduct.price) || 0;

  // Prix de détail = prix revendeur arrondi au millier supérieur
  const retail = roundUpToThousand(revendeur);

  switch (tierId) {
    case 'revendeur':
      return revendeur;

    // Somava : revendeur +10 %
    case 'somava': {
      const fixed = Number(baseProduct.priceSomava) || 0;
      return fixed > 0 ? fixed : Math.round(revendeur * (1 + SOMAVA_RATE));
    }

    // mahasoa vaovao : revendeur +15 %
    case 'discount5': {
      const fixed = Number(baseProduct.priceDiscount5) || 0;
      return fixed > 0 ? fixed : Math.round(revendeur * (1 + DISCOUNT5_RATE));
    }

    // salfa vohema : revendeur +21 %
    case 'discount10': {
      const fixed = Number(baseProduct.priceDiscount10) || 0;
      return fixed > 0 ? fixed : Math.round(revendeur * (1 + DISCOUNT10_RATE));
    }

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