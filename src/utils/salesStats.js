// ============================================================
// Fonctions utilitaires partagées (tableau de bord, ventes,
// clients, crédit, dates)
// ============================================================

// ---------- CONSTANTES ----------
export const CREDIT_DAYS = 15;           // délai de paiement clients fidèles
export const SEUIL_STOCK_BAS = 5;        // seuil "stock bas"

// ---------- MONTANTS D'UNE VENTE ----------
// Taux de remise d'une vente (0 à 100 %)
export const saleRemiseRate = (sale) =>
  Math.min(Math.max(Number(sale.remiseRate) || 0, 0), 100);

// Sous-total HT avant remise
export const saleSubtotal = (sale) =>
  (sale.products || []).reduce(
    (a, p) => a + (p.quantity || 0) * (p.price || 0),
    0
  );

// Montant de la remise (sur le HT)
export const saleRemiseAmount = (sale) =>
  (saleSubtotal(sale) * saleRemiseRate(sale)) / 100;

// Total TTC d'une vente, remise déduite (remise appliquée avant TVA)
export const saleTotal = (sale) =>
  (sale.products || []).reduce(
    (a, p) => a + (p.quantity || 0) * (p.price || 0) * (1 + (p.tva || 0) / 100),
    0
  ) * (1 - saleRemiseRate(sale) / 100);

// Reste à payer d'une vente déjà livrée (statut Partielle)
export const saleRest = (sale) =>
  sale.status === 'Partielle' ? Math.max(saleTotal(sale) - (sale.paid || 0), 0) : 0;

// Une vente compte dans le CA seulement si elle n'est plus une proforma
export const isCounted = (sale) =>
  sale.status === 'Payée' || sale.status === 'Partielle';

// Marge estimée HT d'une vente (prix de vente - prix d'achat)
export const saleMargin = (sale, costById) =>
  (sale.products || []).reduce(
    (a, p) => a + (p.quantity || 0) * ((p.price || 0) - (costById[p.productId] || 0)),
    0
  ) - saleRemiseAmount(sale);

// ---------- DATES ----------
const pad = (n) => String(n).padStart(2, '0');

// Date locale au format AAAA-MM-JJ (évite les décalages de fuseau)
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Ajoute n jours à une date AAAA-MM-JJ
export const addDaysStr = (dateStr, n) => {
  const [y, m, d] = (dateStr || todayStr()).split('-').map(Number);
  const date = new Date(y, m - 1, d + n);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Extrait "YYYY-MM" d'une date quel que soit son format
// (timestamp ISO, "YYYY-MM-DD", objet Date…)
export const monthOf = (date) => {
  if (!date) return '';
  const s = String(date);
  const m = /^(\d{4})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}`;
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

// Extrait "YYYY" d'une date quel que soit son format
export const yearOf = (date) => {
  if (!date) return '';
  const s = String(date);
  const m = /^(\d{4})/.exec(s);
  if (m) return m[1];
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return String(d.getFullYear());
};

// Extrait "YYYY-MM-DD" d'une date quel que soit son format
export const dayOf = (date) => {
  if (!date) return '';
  const s = String(date);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Vente livrée mais non soldée, dont l'échéance est dépassée
export const isOverdue = (sale) =>
  sale.status === 'Partielle' &&
  !!sale.echeance &&
  String(sale.echeance).slice(0, 10) < todayStr();