import { useState, useEffect, useCallback, useMemo } from 'react';
import Modal from './Modal';
import SaleLine from './SaleLine';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { getLotPromo, applyPromo } from '../../utils/promotions';
import { todayStr, addDaysStr, isOverdue, CREDIT_DAYS } from '../../utils/salesStats';
import { getPriceForTier, defaultTierForClient, PRICE_TIERS } from '../../utils/pricing';
import { getInternetDate } from '../../utils/dateInternet';
import { FileText, Receipt, Lock, AlertCircle, Clock, Star, Plus, X, Wifi, Loader2 } from 'lucide-react';

// ==================== HELPERS ====================
const getPriceForClient = (product, clientType, lotId, tierId) => {
  if (!product) return 0;
  const tier = tierId || defaultTierForClient(clientType);
  return applyPromo(getPriceForTier(product, tier), getLotPromo(product, lotId));
};

const expiryKey = (e) => (e ? new Date(e).getTime() : 8.64e15);

const computeFefoPlan = (product, selectedLotId, quantity) => {
  if (!product) return { plan: [], missing: quantity, available: 0 };
  const lotsWithStock = (product.lots || [])
    .filter(l => l.stock > 0)
    .sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry));
  const selected = lotsWithStock.find(l => l.id === selectedLotId);
  const ordered = selected
    ? [selected, ...lotsWithStock.filter(l => l.id !== selectedLotId)]
    : lotsWithStock;
  const plan = [];
  let remaining = quantity;
  for (const lot of ordered) {
    if (remaining <= 0) break;
    const take = Math.min(lot.stock, remaining);
    plan.push({ lotId: lot.id, expiry: lot.expiry, stock: lot.stock, qty: take, full: take === lot.stock });
    remaining -= take;
  }
  const available = lotsWithStock.reduce((s, l) => s + l.stock, 0);
  return { plan, missing: Math.max(remaining, 0), available };
};

// ⚡ Stock pas encore fiable : on AUTORISE la vente d'un produit épuisé ou en stock insuffisant.
// Un simple avertissement s'affiche. Remettre à false pour bloquer à nouveau ces ventes.
const ALLOW_OUT_OF_STOCK_SALE = true;

const CLIENT_TYPES = ['Pharmacie', 'Clinique', 'Hôpital', 'Revendeur', 'Grossiste', 'Particulier'];
const CREDIT_PRESETS = [15, 30, 45, 60];

const newLine = () => ({ productId: '', lot: '', quantity: 1, tier: 'retail', price: 0 });

// ==================== WRAPPER MÉMOÏSÉ ====================
function SaleLineMemo({
  line, index, products, clientType, info, tierLabel,
  onUpdate, onRemove, canRemove, isCaisseMode, saleStockDeduit
}) {
  return (
    <SaleLine
      line={line}
      index={index}
      products={products}
      availableProducts={products}
      clientType={clientType}
      info={info}
      tierLabel={tierLabel}
      onUpdate={onUpdate}
      onRemove={onRemove}
      canRemove={canRemove}
      isCaisseMode={isCaisseMode}
      saleStockDeduit={saleStockDeduit}
    />
  );
}

// ==================== MODAL ====================
export default function SaleModal({ isOpen, onClose, sale, onSuccess, startAsCredit = false, fullEdit = false }) {
  const { products, clients, sales, addSale, updateSale, addClient } = useData();
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isEdit = !!sale;

  const isMagasinier = profile?.roleKey === 'magasinier';
  const isCaissier = profile?.roleKey === 'caissier';

  // ⚡ Quantités déjà sorties du stock par CETTE vente (si déjà encaissée)
  const originalQty = useMemo(() => {
    const m = {};
    if (sale?.stockDeduit) {
      (sale.products || []).forEach(p => {
        m[p.productId] = (m[p.productId] || 0) + (Number(p.quantity) || 0);
      });
    }
    return m;
  }, [sale]);

  const [docType, setDocType] = useState('Facture');
  const [received, setReceived] = useState('');
  // ⚡ Un seul état pour gérer le chargement de TOUS les boutons
  const [savingAction, setSavingAction] = useState(null); // null | 'proforma' | 'save'
  
  useEffect(() => { setReceived(''); }, [sale, isOpen]);

  const [showNewClient, setShowNewClient] = useState(false);
  const [newClient, setNewClient] = useState({
    name: '', type: 'Revendeur', phone: '', fidele: false,
    creditDays: CREDIT_DAYS
  });
  const [creatingClient, setCreatingClient] = useState(false);

  const [isInternetDate, setIsInternetDate] = useState(false);
  const [loadingDate, setLoadingDate] = useState(false);

  const [form, setForm] = useState({
    client: '', date: todayStr(),
    payment: 'Espèces', paid: 0, remise: 0,
    creditDays: CREDIT_DAYS,
    echeance: '',
    lines: []
  });

  const clientOptions = useMemo(
    () => clients.map(c => `${c.name} (${c.type})`),
    [clients]
  );
  const selectedClientName = form.client.split(' (')[0];
  const selectedClient = useMemo(
    () => clients.find(c => c.name === selectedClientName),
    [clients, selectedClientName]
  );
  const clientType = selectedClient?.type || '';

  const isFidele = !!selectedClient?.fidele;
  const isCredit = form.payment === 'Crédit';

  const overdueSales = useMemo(
    () => sales.filter(s => s.client === selectedClientName && isOverdue(s) && s.id !== sale?.id),
    [sales, selectedClientName, sale?.id]
  );

  const creditProblem = !isCredit ? '' :
    !form.client ? 'Sélectionnez d\'abord un client.' :
    !isFidele ? 'Le paiement à crédit est réservé aux clients fidèles.' :
    overdueSales.length > 0 ? `Ce client a ${overdueSales.length} facture(s) en retard de paiement.` : '';

  const productsReady = products.length > 0;

  // ===== INITIALISATION =====
  useEffect(() => {
    if (sale) {
      let savedCreditDays = sale.creditDays;
      if (savedCreditDays == null && sale.echeance && sale.date) {
        const diff = Math.round((new Date(sale.echeance) - new Date(sale.date)) / (1000 * 60 * 60 * 24));
        if (diff > 0) savedCreditDays = diff;
      }
      if (savedCreditDays == null) savedCreditDays = CREDIT_DAYS;

      setForm({
        client: `${sale.client} (${sale.clientType})`,
        date: sale.date,
        payment: startAsCredit && sale.status === 'En attente'
          ? 'Crédit'
          : (sale.payment === 'En attente' ? 'Espèces' : sale.payment),
        paid: sale.paid,
        remise: sale.remiseRate || 0,
        creditDays: savedCreditDays,
        echeance: startAsCredit && sale.status === 'En attente'
          ? addDaysStr(todayStr(), savedCreditDays)
          : (sale.echeance || ''),
        lines: sale.products.map(p => {
          const product = products.find(prod => prod.id === p.productId);
          const lotObj = product?.lots.find(lo => lo._db_id === p.lot || lo.id === p.lot);
          const lotId = lotObj ? lotObj.id : (p.lot || '');
          const storedPrice = Number(p.price) || 0;
          const defTier = defaultTierForClient(sale.clientType);
          let tier = p.tier || defTier;
          if (product && storedPrice > 0) {
            const candidates = [p.tier, defTier, ...PRICE_TIERS.map(t => t.id)].filter(Boolean);
            const found = candidates.find(id =>
              id !== 'custom' && getPriceForClient(product, sale.clientType, lotId, id) === storedPrice
            );
            tier = found || 'custom';
          }
          return {
            productId: p.productId,
            lot: lotId,
            quantity: p.quantity,
            tier,
            price: storedPrice > 0 ? storedPrice : getPriceForClient(product, sale.clientType, lotId, tier)
          };
        })
      });
      setIsInternetDate(false);
    } else {
      setLoadingDate(true);
      getInternetDate().then(date => {
        setForm(prev => ({
          ...prev,
          client: '',
          date: date,
          payment: isMagasinier ? 'En attente' : 'Espèces',
          paid: 0,
          remise: 0,
          creditDays: CREDIT_DAYS,
          echeance: '',
          lines: [newLine()]
        }));
        setIsInternetDate(true);
        setLoadingDate(false);
      });
    }
    setShowNewClient(false);
    setNewClient({ name: '', type: 'Revendeur', phone: '', fidele: false, creditDays: CREDIT_DAYS });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale, isOpen, productsReady, isMagasinier, startAsCredit]);

  // ===== RECALCUL PRIX QUAND CLIENT CHANGE =====
  useEffect(() => {
    if (!clientType) return;
    const defaultTier = defaultTierForClient(clientType);
    setForm(prev => {
      let hasChanged = false;
      const newLines = prev.lines.map(line => {
        if (!line.productId) return line;
        if (line.tier === 'custom') return line;
        const product = products.find(p => p.id === line.productId);
        if (!product) return line;
        const tier = line.tier || defaultTier;
        const newPrice = getPriceForClient(product, clientType, line.lot, tier);
        if (newPrice !== line.price || tier !== line.tier) {
          hasChanged = true;
          return { ...line, tier, price: newPrice };
        }
        return line;
      });
      return hasChanged ? { ...prev, lines: newLines } : prev;
    });
  }, [clientType, products]);

  // ===== ACTIONS LIGNES =====
  const addLine = useCallback(() => {
    setForm(prev => ({ ...prev, lines: [...prev.lines, newLine()] }));
  }, []);

  const removeLine = useCallback((i) => {
    setForm(prev => prev.lines.length > 1
      ? { ...prev, lines: prev.lines.filter((_, idx) => idx !== i) }
      : prev
    );
  }, []);

  const updateLine = useCallback((i, field, value) => {
    setForm(prev => {
      const newLines = [...prev.lines];
      newLines[i] = { ...newLines[i], [field]: value };

      if (field === 'productId') {
        const product = products.find(p => p.id === value);
        const lots = product?.lots.filter(l => l.stock > 0).sort((a, b) => expiryKey(a.expiry) - expiryKey(b.expiry)) || [];
        newLines[i].lot = lots[0]?.id || '';
        const tier = (newLines[i].tier && newLines[i].tier !== 'custom') ? newLines[i].tier : defaultTierForClient(clientType);
        newLines[i].tier = tier;
        if (product) newLines[i].price = getPriceForClient(product, clientType, newLines[i].lot, tier);
      }

      if (field === 'lot' || field === 'tier') {
        const product = products.find(p => p.id === newLines[i].productId);
        const tier = field === 'tier' ? value : (newLines[i].tier || defaultTierForClient(clientType));
        if (tier !== 'custom' && product) {
          newLines[i].price = getPriceForClient(product, clientType, newLines[i].lot, tier);
        }
      }

      if (field === 'price') {
        newLines[i].tier = 'custom';
        newLines[i].price = value === '' ? '' : Math.max(0, Number(value) || 0);
      }

      if (field === 'quantity') {
        const product = products.find(p => p.id === newLines[i].productId);
        const totalStock = (product?.lots || []).reduce((s, l) => s + (l.stock || 0), 0)
          + (originalQty[newLines[i].productId] || 0);
        const n = Number(value);
        if (!Number.isNaN(n)) newLines[i].quantity = ALLOW_OUT_OF_STOCK_SALE
          ? Math.max(n, 0)
          : Math.min(Math.max(n, 0), totalStock);
      }

      return { ...prev, lines: newLines };
    });
  }, [products, clientType, originalQty]);

  // ===== INFOS LIGNES =====
  const lineInfos = useMemo(() => {
    return form.lines.map(line => {
      const product = products.find(p => p.id === line.productId);
      if (!product) return {
        price: 0, tva: 0, total: 0, stock: 0, remaining: 0,
        lotStock: 0, lotRemaining: 0, hasLots: false,
        reserved: 0, available: 0, fefoPlan: [], fefoMissing: 0, lotsTotal: 0, lotCount: 0
      };
      const price = line.price || 0;
      const total = line.quantity * price;
      const stock = (product.stock || 0) + (originalQty[product.id] || 0);
      const selectedLot = product.lots?.find(l => l.id === line.lot);
      const lotStock = selectedLot?.stock || 0;
      const availableLots = product.lots?.filter(l => l.stock > 0) || [];
      const hasLots = availableLots.length > 0 || (originalQty[product.id] || 0) > 0;
      const { plan: fefoPlan, missing: fefoMissing, available: lotsTotal } =
        computeFefoPlan(product, line.lot, line.quantity);
      return {
        price, tva: product.tva, total, stock,
        remaining: Math.max(stock - line.quantity, 0),
        lotStock, lotRemaining: Math.max(lotStock - line.quantity, 0),
        hasLots, reserved: 0, available: stock,
        fefoPlan, fefoMissing, lotsTotal, lotCount: fefoPlan.length
      };
    });
  }, [form.lines, products, originalQty]);

  // ===== TOTAUX =====
  const subtotalHT = lineInfos.reduce((s, i) => s + i.total, 0);
  const remiseRate = Math.min(Math.max(Number(form.remise) || 0, 0), 100);
  const remiseAmount = subtotalHT * remiseRate / 100;
  const totalTVA = lineInfos.reduce((s, i) => s + i.total * (i.tva / 100), 0) * (1 - remiseRate / 100);
  const totalTTC = subtotalHT - remiseAmount + totalTVA;
  const rest = Math.max(totalTTC - form.paid, 0);

  const alreadyPaid = isEdit ? (Number(sale?.paid) || 0) : 0;
  const dueNow = Math.max(totalTTC - alreadyPaid, 0);
  const receivedNum = Number(received) || 0;
  const portionPaid = Math.max((Number(form.paid) || 0) - alreadyPaid, 0);
  const changeDue = form.payment === 'Espèces' && receivedNum > 0
    ? Math.max(receivedNum - portionPaid, 0)
    : 0;

  useEffect(() => {
    if (form.payment !== 'Espèces' || receivedNum <= 0) return;
    const target = Math.min(alreadyPaid + receivedNum, totalTTC);
    setForm(prev => (Math.abs((Number(prev.paid) || 0) - target) < 0.01 ? prev : { ...prev, paid: target }));
  }, [receivedNum, totalTTC, form.payment, alreadyPaid]);

  // ⚡ fullEdit = bouton « Modifier la vente » : édition complète, pas le mode encaissement
  const isCaisseMode = isEdit && isCaissier && !fullEdit;
  const canPrintProforma = !isCaisseMode && (!isEdit || sale?.status === 'En attente');

  const validLinesCount = form.lines.filter(l => l.productId && Number(l.quantity) > 0).length;
  const hasNoProduct = validLinesCount === 0;
  const hasZeroQtyLine = form.lines.some(l => l.productId && !(Number(l.quantity) > 0));
  // stockShortage = au moins une ligne dépasse le stock (avertissement)
  // hasLotOverflow = blocage réel (désactivé quand ALLOW_OUT_OF_STOCK_SALE = true)
  const stockShortage = form.lines.some((l, idx) => l.productId && l.quantity > (lineInfos[idx]?.available || 0));
  const hasLotOverflow = !ALLOW_OUT_OF_STOCK_SALE && stockShortage;

  const computeStatus = (paid, total) => {
    if (total > 0 && paid + 0.5 >= total) return 'Payée';
    if (paid > 0) return 'Partielle';
    if (isCredit && isFidele) return 'Partielle';
    return 'En attente';
  };

  const validateCredit = (total) => {
    const needsCredit = isCredit && form.paid + 0.5 < total && sale?.status !== 'Partielle';
    if (!needsCredit) return true;
    if (creditProblem) { showToast('Crédit refusé', creditProblem, 'error'); return false; }
    if (!form.creditDays || Number(form.creditDays) <= 0) {
      showToast('Attention', 'Le délai de crédit doit être supérieur à 0 jour', 'error');
      return false;
    }
    if (!form.echeance) { showToast('Attention', "Indiquez la date d'échéance", 'error'); return false; }
    if (form.echeance < form.date) { showToast('Attention', "L'échéance doit être après la date de vente", 'error'); return false; }
    return true;
  };

  const recomputeEcheance = (days, base) => {
    const d = Number(days) || 0;
    if (d <= 0) return '';
    return addDaysStr(base || form.date, d);
  };

  useEffect(() => {
    if (!selectedClient) return;
    if (isEdit && sale) return;
    
    const days = Number(selectedClient.creditDays) || CREDIT_DAYS;
    
    setForm(prev => ({
      ...prev,
      creditDays: days,
      echeance: prev.payment === 'Crédit'
        ? recomputeEcheance(days, isCaisseMode ? todayStr() : prev.date)
        : prev.echeance
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClient?.id]);

  const handlePaymentChange = (value) => {
    setForm(prev => {
      const nextCreditDays = prev.creditDays || CREDIT_DAYS;
      const base = isCaisseMode ? todayStr() : prev.date;
      return {
        ...prev,
        payment: value,
        echeance:
          value === 'Crédit'
            ? (prev.echeance || recomputeEcheance(nextCreditDays, base))
            : (prev.payment === 'Crédit' ? '' : prev.echeance)
      };
    });
  };

  const handleCreditDaysChange = (value) => {
    const n = Number(value);
    if (Number.isNaN(n)) return;
    const days = Math.max(0, Math.min(365, Math.round(n)));
    setForm(prev => ({
      ...prev,
      creditDays: days,
      echeance: recomputeEcheance(days, isCaisseMode ? todayStr() : prev.date)
    }));
  };

  const handleCreateClient = async () => {
    const name = newClient.name.trim();
    if (!name) { showToast('Attention', 'Le nom du client est requis', 'error'); return; }
    if (clients.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('Attention', 'Un client avec ce nom existe déjà', 'error');
      return;
    }
    setCreatingClient(true);
    try {
      const created = await addClient({
        name, type: newClient.type,
        phone: newClient.phone.trim(),
        address: '', email: '', nif: '',
        fidele: newClient.fidele,
        creditDays: newClient.fidele ? Number(newClient.creditDays) || CREDIT_DAYS : CREDIT_DAYS
      });
      setForm(prev => ({ ...prev, client: `${created?.name || name} (${created?.type || newClient.type})` }));
      setShowNewClient(false);
      setNewClient({ name: '', type: 'Revendeur', phone: '', fidele: false, creditDays: CREDIT_DAYS });
      showToast('Succès', `Client « ${name} » créé et sélectionné`);
    } catch (err) {
      showToast('Erreur', err?.message || 'Création du client impossible', 'error');
    } finally {
      setCreatingClient(false);
    }
  };

  const buildSaleData = (asProforma = false) => {
    if (hasNoProduct) {
      showToast('Attention', 'Une vente doit contenir au moins un produit. Ajoutez un produit avec une quantité supérieure à 0.', 'error');
      return null;
    }
    if (!selectedClient) { showToast('Attention', 'Sélectionnez un client dans la liste', 'error'); return null; }

    for (let idx = 0; idx < form.lines.length; idx++) {
      const line = form.lines[idx];
      if (!line.productId) continue;
      if (!(Number(line.quantity) > 0)) {
        showToast('Attention', `Saisissez une quantité pour « ${products.find(p => p.id === line.productId)?.name || 'le produit'} » ou supprimez la ligne.`, 'error');
        return null;
      }
      const info = lineInfos[idx];
      if (!ALLOW_OUT_OF_STOCK_SALE && !info.hasLots) {
        showToast('Attention', `Le produit "${products.find(p => p.id === line.productId)?.name}" n'a plus de stock.`, 'error');
        return null;
      }
      if (line.tier === 'custom' && !(Number(line.price) > 0)) {
        showToast('Attention', `Saisissez le prix négocié de « ${products.find(p => p.id === line.productId)?.name} ».`, 'error');
        return null;
      }
      if (!ALLOW_OUT_OF_STOCK_SALE && line.quantity > info.available) {
        showToast('Stock insuffisant', `« ${products.find(p => p.id === line.productId)?.name} » : demandé ${line.quantity}, disponible ${info.available} ctn. Modifiez la quantité ou supprimez la ligne.`, 'error');
        return null;
      }
    }

    const validLines = form.lines.filter(l => l.productId && l.quantity > 0);
    if (!validLines.length) { showToast('Attention', 'Ajoutez un produit', 'error'); return null; }

    const clientObj = clients.find(c => c.name === selectedClientName);
    if (!clientObj) { showToast('Erreur', 'Client introuvable', 'error'); return null; }

    const forcePending = asProforma || isMagasinier;
    if (!forcePending && !validateCredit(totalTTC)) return null;

    const saleProducts = validLines.map(l => {
      const product = products.find(p => p.id === l.productId);
      const lotObj = product?.lots.find(lo => lo.id === l.lot);
      return {
        productId: l.productId,
        name: product?.name || 'Produit inconnu',
        lot: lotObj?._db_id || null,
        lotLabel: l.lot,
        quantity: l.quantity,
        price: l.price || 0,
        tva: product?.tva || 0,
        tier: l.tier || 'retail'
      };
    });

    const status = forcePending ? 'En attente' : computeStatus(form.paid, totalTTC);
    const paidAmount = forcePending ? 0 : form.paid;

    return {
      number: sale ? sale.number : `VTE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 10000)).padStart(5, '0')}`,
      date: isEdit ? form.date : form.date,
      client: selectedClientName,
      clientType: clientObj.type,
      clientId: clientObj.id,
      products: saleProducts,
      remiseRate,
      payment: forcePending ? 'En attente' : form.payment,
      status,
      paid: paidAmount,
      amountReceived: forcePending || form.payment !== 'Espèces' ? 0 : receivedNum,
      changeGiven: forcePending || form.payment !== 'Espèces' ? 0 : changeDue,
      creditDays: isCredit && !forcePending ? form.creditDays : null,
      echeance: forcePending ? null : (form.echeance || null),
      // ⚡ vente déjà encaissée : le contexte doit restituer l'ancien stock puis déduire le nouveau
      rewriteLines: !!sale?.stockDeduit
    };
  };

  const persistSale = async (saleData, successMsg) => {
    if (isEdit) {
      await updateSale(sale.id, saleData);
      showToast('Succès', 'Vente mise à jour');
    } else {
      await addSale(saleData);
      showToast('Succès', successMsg);
    }
  };

  const handleProforma = async () => {
    if (savingAction) return;
    if (hasLotOverflow) { showToast('Stock insuffisant', 'Corrigez les quantités avant d\'enregistrer.', 'error'); return; }
    const saleData = buildSaleData(true);
    if (!saleData) return;
    
    setSavingAction('proforma');
    try {
      await persistSale(saleData, `Proforma ${saleData.number} créée`);
      if (onSuccess) onSuccess(saleData, 'Proforma');
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    } finally {
      setSavingAction(null);
    }
  };

  const handleSave = async () => {
    if (savingAction) return;
    if (hasLotOverflow) { showToast('Stock insuffisant', 'Corrigez les quantités.', 'error'); return; }
    if (!isCaisseMode && !selectedClient) { showToast('Attention', 'Sélectionnez un client dans la liste', 'error'); return; }

    setSavingAction('save');

    try {
      if (isCaisseMode) {
        if (!sale) { showToast('Erreur', 'Action non autorisée', 'error'); return; }
        if (!(sale.products || []).some(p => Number(p.quantity) > 0)) {
          showToast('Attention', 'Cette vente ne contient aucun produit : impossible de l\'encaisser.', 'error');
          return;
        }
        if (!validateCredit(totalTTC)) return;

        const canEditPrices = !sale.stockDeduit;
        if (canEditPrices) {
          const bad = form.lines.find(l => l.productId && !(Number(l.price) > 0));
          if (bad) {
            showToast('Attention', `Le prix de « ${products.find(p => p.id === bad.productId)?.name || 'un produit'} » doit être supérieur à 0.`, 'error');
            return;
          }
        }

        let finalPaid = Number(form.paid) || 0;
        // ⚡ Si paiement à crédit : on NE met PAS le total payé automatiquement (sinon la vente passe en « Payée »)
        if (!isCredit && finalPaid === 0 && totalTTC > 0) {
          finalPaid = totalTTC;
        }

        const saleData = {
          number: sale.number,
          date: sale.date,
          client: sale.client,
          clientType: sale.clientType,
          clientId: sale.clientId,
          products: sale.products.map(p => {
            const l = canEditPrices ? form.lines.find(x => x.productId === p.productId) : null;
            return {
              productId: p.productId, name: p.name, lot: p.lot,
              quantity: p.quantity,
              price: l ? (Number(l.price) || p.price) : p.price,
              tva: p.tva,
              tier: l?.tier || p.tier || 'retail'
            };
          }),
          payment: form.payment,
          status: computeStatus(finalPaid, totalTTC),
          paid: finalPaid,
          amountReceived: form.payment === 'Espèces' ? (receivedNum || finalPaid) : 0,
          changeGiven: form.payment === 'Espèces' ? changeDue : 0,
          remiseRate,
          creditDays: isCredit ? form.creditDays : null,
          echeance: form.echeance || null
        };
        
        await updateSale(sale.id, saleData);
        showToast('Succès', saleData.status === 'Partielle' && isCredit ? 'Vente à crédit enregistrée' : 'Paiement enregistré');
        if (onSuccess) onSuccess(saleData, docType);
        onClose();
        return;
      }

      const saleData = buildSaleData(false);
      if (!saleData) return;

      await persistSale(saleData, saleData.status === 'En attente' ? `Proforma ${saleData.number} créée` : `Vente ${saleData.number} enregistrée`);
      if (onSuccess) onSuccess(saleData, docType);
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    } finally {
      setSavingAction(null);
    }
  };

  const tierLabel = (id) => {
    if (id === 'custom') return 'Prix négocié';
    const t = PRICE_TIERS.find(x => x.id === id);
    return t ? t.label : 'Prix de vente';
  };

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isCaisseMode ? 'Encaissement' : (isEdit ? 'Modifier la vente' : 'Nouvelle proforma')}
      label="VENTE" maxWidth="max-w-7xl"
      footer={
        <>
          <button onClick={onClose} disabled={!!savingAction} className="px-4 py-2 border border-gray-200 rounded-lg text-xs disabled:opacity-50 disabled:cursor-not-allowed">Annuler</button>

          {canPrintProforma && (
            <button
              onClick={handleProforma}
              disabled={hasLotOverflow || hasNoProduct || !!savingAction}
              className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                hasLotOverflow || hasNoProduct || savingAction
                  ? 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed'
                  : 'bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100'
              }`}
            >
              {savingAction === 'proforma' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Création...
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5" /> Facture proforma
                </>
              )}
            </button>
          )}

          <button
            onClick={handleSave}
            disabled={hasLotOverflow || hasNoProduct || !!savingAction}
            title={hasNoProduct ? 'Ajoutez au moins un produit' : undefined}
            className={`px-4 py-2 rounded-lg text-xs font-semibold shadow-sm flex items-center gap-2 ${
              hasLotOverflow || hasNoProduct || savingAction
                ? 'bg-gray-300 text-white cursor-not-allowed'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {savingAction === 'save' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> 
                Traitement...
              </>
            ) : isCaisseMode ? (
              'Valider le paiement'
            ) : isMagasinier ? (
              'Envoyer à la caisse'
            ) : (
              'Enregistrer la vente'
            )}
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {/* ⚡ OVERLAY DE CHARGEMENT */}
        {savingAction && (
          <div className="fixed inset-0 bg-white/50 backdrop-blur-sm z-50 flex items-center justify-center pointer-events-none">
            <div className="bg-white p-6 rounded-2xl shadow-2xl flex flex-col items-center gap-4 pointer-events-auto">
              <Loader2 className="w-10 h-10 text-emerald-600 animate-spin" />
              <p className="text-sm font-bold text-gray-800">Enregistrement en cours...</p>
              <p className="text-xs text-gray-500">Veuillez patienter quelques secondes.</p>
            </div>
          </div>
        )}

        {isMagasinier && !isEdit && (
          <div className="bg-orange-50 border border-orange-200 text-orange-800 text-xs p-3 rounded-xl flex gap-2">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Proforma — en attente de paiement.</strong><br />
              En tant que magasinier, vous préparez la marchandise. Le stock n'est ni déduit ni réservé tant que le caissier n'aura pas validé : un autre client peut encore acheter ces produits.
            </div>
          </div>
        )}

        {isCaisseMode && (
          <div className="bg-blue-50 border border-blue-200 text-blue-800 text-xs p-3 rounded-xl flex gap-2 items-center">
            <Lock className="w-4 h-4 shrink-0" />
            <div>
              <strong>Encaissement.</strong> Saisissez le <strong>total déjà payé</strong> par le client. Le stock est déduit à la première validation.
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-x-5 gap-y-5">
          {isCaisseMode ? (
            <div>
              <label className="block text-xs font-medium mb-2">Client</label>
              <div className="w-full h-10 px-3 bg-gray-50 border border-gray-200 rounded-lg text-xs flex items-center font-semibold text-gray-700">
                {form.client}
              </div>
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium mb-2">Date vente *</label>
            <div className="relative">
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({...form, date: e.target.value})}
                disabled={true}
                className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs bg-gray-50 text-gray-500 cursor-not-allowed pr-10"
              />
              {loadingDate && (
                <span className="absolute right-3 top-3 text-gray-400">
                  <Clock className="w-4 h-4 animate-spin" />
                </span>
              )}
              {!loadingDate && isInternetDate && (
                <span className="absolute right-3 top-3 text-emerald-500" title="Date synchronisée via Internet">
                  <Wifi className="w-4 h-4" />
                </span>
              )}
            </div>
            <p className="text-[10px] text-emerald-600 mt-1 flex items-center gap-1">
              {loadingDate ? <>Synchronisation de la date...</> : isInternetDate ? <>⚡ Date synchronisée via Internet</> : <>⚡ Date locale de l'appareil</>}
            </p>
          </div>

          {isFidele && (
            <div className="col-span-2 flex items-center gap-2 text-[11px] bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-lg px-3 py-2">
              <Star className="w-3.5 h-3.5 fill-yellow-500 text-yellow-500 shrink-0" />
              <span>
                <strong>Client fidèle</strong> : peut payer à crédit ({selectedClient?.creditDays || CREDIT_DAYS} j par défaut, modifiable ci-dessous).
                {overdueSales.length > 0 && <strong className="text-red-600"> {overdueSales.length} facture(s) en retard.</strong>}
              </span>
            </div>
          )}

          {!isMagasinier && (
            <>
              <div className="col-span-2 bg-emerald-50 p-3 rounded-xl border border-emerald-100 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800">Document à imprimer :</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setDocType('Facture')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${docType === 'Facture' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200'}`}
                  >
                    <FileText className="w-4 h-4" /> Facture
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocType('Ticket')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${docType === 'Ticket' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-gray-600 border border-gray-200'}`}
                  >
                    <Receipt className="w-4 h-4" /> Ticket
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-2">Paiement</label>
                <select value={form.payment} onChange={(e) => handlePaymentChange(e.target.value)} className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs">
                  <option>Espèces</option><option>Virement</option><option>Chèque</option><option>Mobile Money</option><option>Crédit</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-2">{isCredit ? 'Acompte payé (facultatif)' : 'Montant payé'}</label>
                <input
                  type="number"
                  value={form.paid}
                  onChange={(e) => setForm({ ...form, paid: Number(e.target.value) })}
                  className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs font-bold text-emerald-700 focus:ring-2 focus:ring-emerald-500 outline-none"
                  autoFocus
                />

                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-bold ${rest > 0.5 ? 'text-orange-600' : 'text-emerald-700'}`}>
                    {rest > 0.5 ? `Reste à payer : ${formatMoney(rest)}` : 'Entièrement payé'}
                  </span>
                  {rest > 0.5 && (
                    <button
                      type="button"
                      onClick={() => { setReceived(''); setForm(f => ({ ...f, paid: totalTTC })); }}
                      className="px-2 py-1 bg-emerald-600 text-white rounded-md text-[10px] font-bold hover:bg-emerald-700 whitespace-nowrap"
                      title="Mettre le montant payé au total de la facture"
                    >
                      Payer le reste
                    </button>
                  )}
                </div>
                {alreadyPaid > 0 && (
                  <p className="mt-1 text-[10px] text-gray-500">
                    Déjà payé avant : <strong>{formatMoney(alreadyPaid)}</strong> — ce champ est le <strong>total cumulé</strong> payé par le client.
                  </p>
                )}
              </div>

              {form.payment === 'Espèces' && (
                <>
                  <div>
                    <label className="block text-xs font-medium mb-2">Argent reçu du client</label>
                    <input
                      type="number" min={0}
                      value={received}
                      onChange={(e) => setReceived(e.target.value)}
                      placeholder={dueNow > 0 ? `ex. ${Math.ceil(dueNow)}` : '0'}
                      className="w-full h-10 px-3 border border-blue-200 bg-blue-50 rounded-lg text-xs font-bold text-blue-800 focus:ring-2 focus:ring-blue-400 outline-none"
                    />
                  </div>
                  <div className="flex items-end">
                    <div className={`w-full h-10 px-3 rounded-lg border text-xs flex items-center justify-between ${
                      changeDue > 0 ? 'bg-blue-50 border-blue-300 text-blue-800' : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}>
                      <span>Monnaie à rendre</span>
                      <strong>{formatMoney(changeDue)}</strong>
                    </div>
                  </div>
                  {receivedNum > 0 && receivedNum + 0.5 < dueNow && (
                    <p className="col-span-2 text-[11px] text-orange-600 font-semibold -mt-2">
                      Montant reçu inférieur au reste à payer ({formatMoney(dueNow)}) : paiement partiel.
                    </p>
                  )}
                </>
              )}

              {isCredit && (
                <div className={`col-span-2 rounded-xl border p-3 space-y-3 ${
                  creditProblem ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'
                }`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className={`text-xs font-bold ${creditProblem ? 'text-red-700' : 'text-emerald-800'}`}>Paiement à crédit</p>
                      <p className={`text-[11px] ${creditProblem ? 'text-red-600' : 'text-emerald-700'}`}>
                        {creditProblem || `La marchandise est livrée maintenant. Reste à payer : ${formatMoney(rest)}.`}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-xs font-medium">Délai de crédit</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={form.creditDays}
                        onChange={(e) => handleCreditDaysChange(e.target.value)}
                        className="w-20 h-9 px-2 border border-gray-200 rounded-lg text-xs text-center font-bold bg-white"
                      />
                      <span className="text-xs text-gray-600">jours</span>
                    </div>
                    <div className="flex gap-1">
                      {CREDIT_PRESETS.map(d => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleCreditDaysChange(d)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                            Number(form.creditDays) === d
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                          }`}
                        >
                          {d} j
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-medium">Échéance</label>
                    <input
                      type="date"
                      value={form.echeance}
                      min={form.date}
                      onChange={(e) => setForm({ ...form, echeance: e.target.value })}
                      className="h-9 px-2 border border-gray-200 rounded-lg text-xs bg-white"
                    />
                    <span className="text-[10px] text-gray-500">
                      Calculée automatiquement ({form.creditDays} j après la date de vente)
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-3">
            <h4 className="text-xs font-bold">Produits</h4>
            {!isCaisseMode && (
              <button
                onClick={addLine}
                className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 flex items-center gap-1 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Ajouter ligne
              </button>
            )}
          </div>

          <div className="grid grid-cols-12 gap-4 px-0.5 pb-2 mb-3 border-b border-gray-200 text-[10px] font-bold uppercase tracking-wide text-gray-500">
            <div className="col-span-3">Produit</div>
            <div className="col-span-3">Lot (FEFO)</div>
            <div className="col-span-1">Quantité</div>
            <div className="col-span-3">Prix de vente (Ar)</div>
            <div className="col-span-1">Total HT</div>
            <div className="col-span-1" />
          </div>

          <div className="space-y-3">
            {form.lines.map((line, i) => (
              <SaleLineMemo
                key={i}
                line={line}
                index={i}
                products={products}
                clientType={clientType}
                info={lineInfos[i]}
                tierLabel={tierLabel}
                onUpdate={updateLine}
                onRemove={removeLine}
                canRemove={form.lines.length > 1}
                isCaisseMode={isCaisseMode}
                saleStockDeduit={sale?.stockDeduit}
              />
            ))}
          </div>

          {!isCaisseMode && (
            <div className="mt-3 flex justify-center">
              <button
                onClick={addLine}
                className="px-4 py-2 border-2 border-dashed border-emerald-300 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-50 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Ajouter un autre produit
              </button>
            </div>
          )}
        </div>

        {hasNoProduct && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-xl flex gap-2 items-center">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Une vente doit contenir au moins un produit. Choisissez un produit et une quantité supérieure à 0 pour pouvoir enregistrer.</span>
          </div>
        )}
        {!hasNoProduct && hasZeroQtyLine && (
          <div className="bg-orange-50 border border-orange-200 text-orange-700 text-xs p-3 rounded-xl flex gap-2 items-center">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Une ligne a une quantité à 0 : saisissez la quantité ou supprimez la ligne avant d'enregistrer.</span>
          </div>
        )}

        {stockShortage && (
          <div className={`${hasLotOverflow ? 'bg-red-50 border-red-200 text-red-700' : 'bg-orange-50 border-orange-200 text-orange-700'} border text-xs p-3 rounded-xl flex gap-2 items-center`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            <div>
              <strong>Stock insuffisant.</strong> {hasLotOverflow ? 'Le stock a changé (une autre vente a peut-être pris ce produit) :' : 'Attention, le stock enregistré est inférieur à la quantité vendue :'}
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {form.lines.map((l, k) => {
                  if (!l.productId || l.quantity <= (lineInfos[k]?.available || 0)) return null;
                  return (
                    <li key={k}>
                      {products.find(p => p.id === l.productId)?.name} : demandé <strong>{l.quantity}</strong>,
                      {' '}{lineInfos[k].available <= 0 ? <strong>épuisé</strong> : <>disponible <strong>{lineInfos[k].available}</strong></>}
                    </li>
                  );
                })}
              </ul>
              <span className="block mt-1">{hasLotOverflow ? "Modifiez la quantité ou supprimez la ligne avant d'enregistrer." : 'La vente reste autorisée. Pensez à corriger le stock (inventaire ou entrée de lot).'}</span>
            </div>
          </div>
        )}

        {!isCaisseMode && (
          <div className="max-w-3xl">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium">Client *</label>
                  <button
                    type="button"
                    onClick={() => setShowNewClient(v => !v)}
                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
                  >
                    {showNewClient ? <><X className="w-3 h-3" /> Annuler</> : <><Plus className="w-3 h-3" /> Nouveau client</>}
                  </button>
                </div>
                <input
                  list="sale-clients"
                  value={form.client}
                  onChange={(e) => setForm({ ...form, client: e.target.value })}
                  placeholder="Rechercher ou sélectionner un client..."
                  autoComplete="off"
                  className={`w-full h-10 px-3 border rounded-lg text-xs ${
                    form.client && !selectedClient ? 'border-red-300 bg-red-50' : 'border-gray-200'
                  }`}
                />
                <datalist id="sale-clients">
                  {clientOptions.map(name => <option key={name} value={name} />)}
                </datalist>
                {form.client && !selectedClient && (
                  <div className="mt-1 text-[10px] text-red-600">Choisissez un client dans la liste.</div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-2">Remise (%)</label>
                <input
                  type="number" min={0} max={100} step="0.5"
                  value={form.remise}
                  onChange={(e) => setForm({ ...form, remise: e.target.value === '' ? '' : Number(e.target.value) })}
                  className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs font-bold text-orange-600 focus:ring-2 focus:ring-orange-400 outline-none"
                />
                <div className={`mt-1.5 text-[11px] flex items-center justify-between ${
                  remiseAmount > 0 ? 'text-orange-700' : 'text-gray-400'
                }`}>
                  <span>Remise accordée (HT)</span>
                  <strong>- {formatMoney(remiseAmount)}</strong>
                </div>
              </div>
            </div>

            {showNewClient && (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-emerald-800">Créer un nouveau client</p>
                <input
                  value={newClient.name}
                  onChange={(e) => setNewClient(n => ({ ...n, name: e.target.value }))}
                  placeholder="Nom du client *"
                  className="w-full h-9 px-3 border border-emerald-200 rounded-lg text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newClient.type}
                    onChange={(e) => setNewClient(n => ({ ...n, type: e.target.value }))}
                    className="h-9 px-2 border border-emerald-200 rounded-lg text-xs"
                  >
                    {CLIENT_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                  <input
                    value={newClient.phone}
                    onChange={(e) => setNewClient(n => ({ ...n, phone: e.target.value }))}
                    placeholder="Téléphone"
                    className="h-9 px-3 border border-emerald-200 rounded-lg text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-gray-700">
                  <input
                    type="checkbox"
                    checked={newClient.fidele}
                    onChange={(e) => setNewClient(n => ({ ...n, fidele: e.target.checked }))}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Client fidèle
                </label>
                {newClient.fidele && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <label className="text-gray-700">Délai de crédit</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={newClient.creditDays ?? CREDIT_DAYS}
                      onChange={(e) => setNewClient(n => ({ ...n, creditDays: Number(e.target.value) || CREDIT_DAYS }))}
                      className="w-20 h-8 px-2 border border-emerald-200 rounded-lg text-xs text-center font-bold bg-white"
                    />
                    <span className="text-gray-600">jours</span>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewClient(false);
                      setNewClient({ name: '', type: 'Revendeur', phone: '', fidele: false, creditDays: CREDIT_DAYS });
                    }}
                    className="px-3 py-1.5 border border-gray-200 rounded-lg text-[11px]"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateClient}
                    disabled={creatingClient || !newClient.name.trim()}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white ${
                      creatingClient || !newClient.name.trim()
                        ? 'bg-gray-300 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {creatingClient ? 'Création…' : 'Créer et sélectionner'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="bg-gray-50 rounded-xl p-5 space-y-3 text-xs">
          <div className="flex justify-between"><span>Sous-total HT</span><strong>{formatMoney(subtotalHT)}</strong></div>
          {remiseRate > 0 && (
            <div className="flex justify-between text-orange-600">
              <span>Remise ({remiseRate} %)</span><strong>- {formatMoney(remiseAmount)}</strong>
            </div>
          )}
          <div className="flex justify-between"><span>TVA</span><strong>{formatMoney(totalTVA)}</strong></div>
          <div className="flex justify-between border-t-2 border-emerald-500 pt-2 text-base"><span className="font-bold">Total TTC</span><strong className="text-emerald-700">{formatMoney(totalTTC)}</strong></div>
          {!isMagasinier && (form.paid > 0 || isCredit) && (
            <>
              <div className="flex justify-between"><span>Déjà payé</span><strong>{formatMoney(form.paid)}</strong></div>
              {form.payment === 'Espèces' && receivedNum > 0 && (
                <>
                  <div className="flex justify-between"><span>Argent reçu</span><strong>{formatMoney(receivedNum)}</strong></div>
                  <div className="flex justify-between text-blue-700"><span className="font-bold">Monnaie rendue</span><strong>{formatMoney(changeDue)}</strong></div>
                </>
              )}
              <div className={`flex justify-between ${rest > 0 ? 'text-orange-600' : 'text-emerald-700'}`}>
                <span className="font-bold">
                  Reste à payer{isCredit && form.echeance ? ` (avant le ${formatDate(form.echeance)} — ${form.creditDays} j)` : ''}
                </span>
                <strong>{formatMoney(rest)}</strong>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}