// Calcul des prix de vente à partir du prix d'achat et de la marge du fournisseur

// Marges par défaut (identiques aux anciens coefficients : x1.20 / x1.15 / x1.10)
// marginDiscount5 / marginDiscount10 : marges des prix -5 % et -10 % (20 % de marge détail puis remise de 5 % / 10 % = 14 % / 8 %)
export const DEFAULT_MARGINS = {
  margin: 20, marginRevendeur: 15, marginGrossiste: 10,
  marginDiscount5: 14, marginDiscount10: 8
};

// Prix de vente = prix d'achat x (1 + marge / 100), arrondi à l'ariary
export const priceFromMargin = (buyPrice, marginPct) =>
  Math.round((Number(buyPrice) || 0) * (1 + (Number(marginPct) || 0) / 100));

// Marges d'un fournisseur (valeurs par défaut si non renseignées)
export const getSupplierMargins = (supplier) => ({
  margin: supplier?.margin ?? DEFAULT_MARGINS.margin,
  marginRevendeur: supplier?.marginRevendeur ?? DEFAULT_MARGINS.marginRevendeur,
  marginGrossiste: supplier?.marginGrossiste ?? DEFAULT_MARGINS.marginGrossiste,
  marginDiscount5: supplier?.marginDiscount5 ?? DEFAULT_MARGINS.marginDiscount5,
  marginDiscount10: supplier?.marginDiscount10 ?? DEFAULT_MARGINS.marginDiscount10
});

// Les prix de vente d'un produit (détail, revendeur, grossiste + prix remisés -5 % et -10 %)
export const getSellPrices = (buyPrice, margins) => ({
  price: priceFromMargin(buyPrice, margins.margin),
  priceRevendeur: priceFromMargin(buyPrice, margins.marginRevendeur),
  priceGrossiste: priceFromMargin(buyPrice, margins.marginGrossiste),
  priceDiscount5: priceFromMargin(buyPrice, margins.marginDiscount5 ?? DEFAULT_MARGINS.marginDiscount5),
  priceDiscount10: priceFromMargin(buyPrice, margins.marginDiscount10 ?? DEFAULT_MARGINS.marginDiscount10)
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
// 4 NIVEAUX DE PRIX utilisables dans une vente
// ============================================================
export const PRICE_TIERS = [
  { id: 'revendeur',  label: 'Prix revendeur', hint: 'Pharmacie / Clinique / Hôpital / Revendeur' },
  { id: 'discount5',  label: 'Remisé 5 %',     hint: 'sur le prix de vente' },
  { id: 'discount10', label: 'Remisé 10 %',    hint: 'sur le prix de vente' },
  { id: 'retail',     label: 'Prix de vente',  hint: 'détail (prix revendeur arrondi au millier supérieur)' }
];

// Types de clients qui utilisent le prix revendeur par défaut
export const RESELLER_CLIENT_TYPES = ['revendeur', 'pharmacie', 'clinique', 'hôpital', 'hopital'];

// Retourne le prix unitaire selon le niveau choisi
//   - baseProduct = objet produit ({ price, priceRevendeur, ... })
//   - tierId      = 'revendeur' | 'discount5' | 'discount10' | 'retail'
export const getPriceForTier = (baseProduct, tierId) => {
  if (!baseProduct) return 0;
  // Prix de détail = PRIX REVENDEUR arrondi au millier supérieur (à défaut, le prix de vente enregistré)
  //   16 500 → 17 000 · 10 100 → 11 000 · 5 694 → 6 000 · 400 → 500 · 600 → 1 000
  const retail = roundUpToThousand(baseProduct.priceRevendeur || baseProduct.price || 0);
  switch (tierId) {
    case 'revendeur':
      return Number(baseProduct.priceRevendeur || retail) || retail;
    // Prix remisés : on prend le prix enregistré (ex. venu d'Excel) ;
    // s'il n'y en a pas, on le calcule sur le prix de vente arrondi.
    case 'discount5': {
      const fixed = Number(baseProduct.priceDiscount5) || 0;
      return fixed > 0 ? fixed : Math.round(retail * 0.95);
    }
    case 'discount10': {
      const fixed = Number(baseProduct.priceDiscount10) || 0;
      return fixed > 0 ? fixed : Math.round(retail * 0.90);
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