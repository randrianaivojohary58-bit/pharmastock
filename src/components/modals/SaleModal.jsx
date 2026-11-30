import { useState, useEffect } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { getLotPromo, applyPromo } from '../../utils/promotions';
import { todayStr, addDaysStr, isOverdue, CREDIT_DAYS } from '../../utils/salesStats';
import { FileText, Receipt, Lock, AlertCircle, Clock, Star, Plus, X } from 'lucide-react';

// Prix selon le type de client, avec la promotion éventuelle du LOT choisi
const getPriceForClient = (product, clientType, lotId) => {
  if (!product) return 0;
  return applyPromo(getBasePrice(product, clientType), getLotPromo(product, lotId));
};

const getBasePrice = (product, clientType) => {
  if (!product) return 0;
  const type = (clientType || '').trim().toLowerCase();
  if (type === 'grossiste') return product.priceGrossiste || product.price;
  if (['revendeur', 'pharmacie', 'clinique', 'hôpital', 'hopital'].includes(type)) return product.priceRevendeur || product.price;
  return product.price;
};

// ===== Helpers "jours restants" pour les lots FEFO =====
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

// Plan FEFO : répartit une quantité sur les lots d'un produit
const computeFefoPlan = (product, selectedLotId, quantity) => {
  if (!product) return { plan: [], missing: quantity, available: 0 };
  const lotsWithStock = (product.lots || [])
    .filter(l => l.stock > 0)
    .sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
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

const CLIENT_TYPES = ['Pharmacie', 'Clinique', 'Hôpital', 'Revendeur', 'Grossiste', 'Particulier'];
const CREDIT_PRESETS = [15, 30, 45, 60];

export default function SaleModal({ isOpen, onClose, sale, onSuccess, startAsCredit = false }) {
  const { products, clients, sales, addSale, updateSale, addClient } = useData();
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isEdit = !!sale;

  const isMagasinier = profile?.roleKey === 'magasinier';
  const isCaissier = profile?.roleKey === 'caissier';

  const [docType, setDocType] = useState('Facture');

  // Panneau "nouveau client" inline
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClient, setNewClient] = useState({
    name: '', type: 'Revendeur', phone: '', fidele: false,
    creditDays: CREDIT_DAYS
  });
  const [creatingClient, setCreatingClient] = useState(false);

  const [form, setForm] = useState({
    client: '', date: todayStr(),
    payment: 'Espèces', paid: 0, remise: 0,
    creditDays: CREDIT_DAYS,
    echeance: '',
    lines: []
  });

  const clientOptions = clients.map(c => `${c.name} (${c.type})`);
  const selectedClientName = form.client.split(' (')[0];
  const selectedClient = clients.find(c => c.name === selectedClientName);
  const clientType = selectedClient?.type || '';

  // ===== CRÉDIT CLIENT FIDÈLE =====
  const isFidele = !!selectedClient?.fidele;
  const isCredit = form.payment === 'Crédit';

  const overdueSales = sales.filter(s =>
    s.client === selectedClientName && isOverdue(s) && s.id !== sale?.id
  );

  const creditProblem = !isCredit ? '' :
    !form.client ? 'Sélectionnez d\'abord un client.' :
    !isFidele ? 'Le paiement à crédit est réservé aux clients fidèles.' :
    overdueSales.length > 0 ? `Ce client a ${overdueSales.length} facture(s) en retard de paiement.` : '';

  const getReservedQty = (productId) => {
    if (!sales) return 0;
    return sales
      .filter(s => s.status === 'En attente' && !s.stockDeduit && s.id !== sale?.id)
      .flatMap(s => s.products || [])
      .filter(p => p.productId === productId)
      .reduce((sum, p) => sum + (p.quantity || 0), 0);
  };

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
          const lotObj = product?.lots.find(lo => lo._dbId === p.lot || lo.id === p.lot);
          const lotId = lotObj ? lotObj.id : (p.lot || '');
          return {
            productId: p.productId,
            lot: lotId,
            quantity: p.quantity,
            price: getPriceForClient(product, sale.clientType, lotId)
          };
        })
      });
    } else {
      setForm({
        client: '',
        date: todayStr(),
        payment: isMagasinier ? 'En attente' : 'Espèces',
        paid: 0,
        remise: 0,
        creditDays: CREDIT_DAYS,
        echeance: '',
        lines: [{ productId: '', lot: '', quantity: 1, price: 0 }]
      });
    }
    setShowNewClient(false);
    setNewClient({ name: '', type: 'Revendeur', phone: '', fidele: false, creditDays: CREDIT_DAYS });
  }, [sale, isOpen, products, isMagasinier, startAsCredit]);

  useEffect(() => {
    if (!clientType) return;
    setForm(prev => {
      let hasChanged = false;
      const newLines = prev.lines.map(line => {
        if (!line.productId) return line;
        const product = products.find(p => p.id === line.productId);
        if (!product) return line;
        const newPrice = getPriceForClient(product, clientType, line.lot);
        if (newPrice !== line.price) {
          hasChanged = true;
          return { ...line, price: newPrice };
        }
        return line;
      });
      return hasChanged ? { ...prev, lines: newLines } : prev;
    });
  }, [clientType, products]);

  const addLine = () => setForm({ ...form, lines: [...form.lines, { productId: '', lot: '', quantity: 1, price: 0 }] });
  const removeLine = (i) => form.lines.length > 1 && setForm({ ...form, lines: form.lines.filter((_, idx) => idx !== i) });

  const updateLine = (i, field, value) => {
    const newLines = [...form.lines];
    newLines[i] = { ...newLines[i], [field]: value };

    if (field === 'productId') {
      const product = products.find(p => p.id === value);
      const lots = product?.lots.filter(l => l.stock > 0).sort((a, b) => new Date(a.expiry) - new Date(b.expiry)) || [];
      newLines[i].lot = lots[0]?.id || '';
      if (product) newLines[i].price = getPriceForClient(product, clientType, newLines[i].lot);
    }

    if (field === 'lot') {
      const product = products.find(p => p.id === newLines[i].productId);
      if (product) newLines[i].price = getPriceForClient(product, clientType, value);
    }

    if (field === 'quantity') {
      const product = products.find(p => p.id === newLines[i].productId);
      const totalStock = (product?.lots || []).reduce((s, l) => s + (l.stock || 0), 0);
      const n = Number(value);
      if (!Number.isNaN(n)) newLines[i].quantity = Math.min(Math.max(n, 0), totalStock);
    }

    setForm({ ...form, lines: newLines });
  };

  const productLabel = (p) => {
    const sameName = products.filter(x => (x.name || '').toLowerCase() === (p.name || '').toLowerCase()).length;
    return sameName > 1 ? `${p.name} (${p.id})` : p.name;
  };

  const handleProductText = (i, text, available) => {
    const t = text.trim().toLowerCase();
    const match = t && (
      available.find(p => productLabel(p).toLowerCase() === t) ||
      available.find(p => String(p.id).toLowerCase() === t)
    );
    const newLines = [...form.lines];
    newLines[i] = { ...newLines[i], productText: text };

    if (match) {
      if (match.id !== newLines[i].productId) {
        const lots = (match.lots || []).filter(l => l.stock > 0).sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
        newLines[i].productId = match.id;
        newLines[i].lot = lots[0]?.id || '';
        newLines[i].price = getPriceForClient(match, clientType, newLines[i].lot);
      }
    } else if (newLines[i].productId) {
      newLines[i].productId = '';
      newLines[i].lot = '';
      newLines[i].price = 0;
    }
    setForm({ ...form, lines: newLines });
  };

  const getLineInfo = (line) => {
    const product = products.find(p => p.id === line.productId);
    if (!product) return {
      price: 0, tva: 0, total: 0, stock: 0, remaining: 0,
      lotStock: 0, lotRemaining: 0, hasLots: false,
      reserved: 0, available: 0, fefoPlan: [], fefoMissing: 0, lotsTotal: 0, lotCount: 0
    };

    const price = line.price || product.price;
    const total = line.quantity * price;
    const stock = product.stock || 0;
    const remaining = Math.max(stock - line.quantity, 0);

    const selectedLot = product.lots?.find(l => l.id === line.lot);
    const lotStock = selectedLot?.stock || 0;
    const lotRemaining = Math.max(lotStock - line.quantity, 0);

    const availableLots = product.lots?.filter(l => l.stock > 0) || [];
    const hasLots = availableLots.length > 0;

    const reserved = getReservedQty(line.productId);
    const available = Math.max(stock - reserved, 0);

    const { plan: fefoPlan, missing: fefoMissing, available: lotsTotal } =
      computeFefoPlan(product, line.lot, line.quantity);

    return {
      price, tva: product.tva, total, stock, remaining,
      lotStock, lotRemaining, hasLots, reserved, available,
      fefoPlan, fefoMissing, lotsTotal,
      lotCount: fefoPlan.length
    };
  };

  const subtotalHT = form.lines.reduce((s, l) => s + getLineInfo(l).total, 0);
  const remiseRate = Math.min(Math.max(Number(form.remise) || 0, 0), 100);
  const remiseAmount = subtotalHT * remiseRate / 100;
  const totalTVA = form.lines.reduce((s, l) => s + getLineInfo(l).total * (getLineInfo(l).tva / 100), 0) * (1 - remiseRate / 100);
  const totalTTC = subtotalHT - remiseAmount + totalTVA;
  const rest = Math.max(totalTTC - form.paid, 0);

  const isCaisseMode = isEdit && isCaissier;
  const canPrintProforma = !isCaisseMode && (!isEdit || sale?.status === 'En attente');

  const hasLotOverflow = form.lines.some(l => {
    if (!l.productId) return false;
    const info = getLineInfo(l);
    return l.quantity > info.available;
  });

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

  const creditBase = isCaisseMode ? todayStr() : form.date;

  const recomputeEcheance = (days, base) => {
    const d = Number(days) || 0;
    if (d <= 0) return '';
    return addDaysStr(base || form.date, d);
  };

  // 🔑 Reprend le délai de crédit par défaut du client sélectionné
  useEffect(() => {
    if (!selectedClient) return;
    if (isEdit && sale) return;          // en édition, on garde le délai déjà enregistré
    if (!selectedClient.fidele) return;  // pas fidèle → pas de crédit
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

  const handleDateChange = (value) => {
    setForm(prev => {
      const nextEcheance = prev.payment === 'Crédit'
        ? recomputeEcheance(prev.creditDays || CREDIT_DAYS, value)
        : prev.echeance;
      return { ...prev, date: value, echeance: nextEcheance };
    });
  };

  // ===== CRÉATION CLIENT INLINE =====
  const handleCreateClient = async () => {
    const name = newClient.name.trim();
    if (!name) { showToast('Attention', 'Le nom du client est requis', 'error'); return; }
    if (clients.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('Attention', 'Un client avec ce nom existe déjà', 'error');
      return;
    }
    setCreatingClient(true);
    try {
      await addClient({
        name, type: newClient.type,
        phone: newClient.phone.trim(),
        address: '', email: '', nif: '',
        fidele: newClient.fidele,
        creditDays: newClient.fidele ? Number(newClient.creditDays) || CREDIT_DAYS : CREDIT_DAYS
      });
      setForm(prev => ({ ...prev, client: `${name} (${newClient.type})` }));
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
    if (!selectedClient) { showToast('Attention', 'Sélectionnez un client dans la liste', 'error'); return null; }

    const ids = form.lines.map(l => l.productId).filter(Boolean);
    if (new Set(ids).size !== ids.length) {
      showToast('Attention', 'Le même produit est présent sur plusieurs lignes', 'error');
      return null;
    }

    for (const line of form.lines) {
      if (!line.productId) continue;
      const info = getLineInfo(line);
      if (!info.hasLots) {
        showToast('Attention', `Le produit "${products.find(p => p.id === line.productId)?.name}" n'a plus de stock.`, 'error');
        return null;
      }
      if (line.quantity > info.available) {
        showToast('Stock insuffisant', `Disponible : ${info.available} ctn` +
          (info.reserved > 0 ? ` (${info.reserved} réservé(s) en proforma)` : ''), 'error');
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
        lot: lotObj?._dbId || null,
        lotLabel: l.lot,
        quantity: l.quantity,
        price: l.price || product?.price || 0,
        tva: product?.tva || 0
      };
    });

    const status = forcePending ? 'En attente' : computeStatus(form.paid, totalTTC);
    const paidAmount = forcePending ? 0 : form.paid;

    return {
      number: sale ? sale.number : `VTE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 10000)).padStart(5, '0')}`,
      date: form.date,
      client: selectedClientName,
      clientType: clientObj.type,
      clientId: clientObj.id,
      products: saleProducts,
      remiseRate,
      payment: forcePending ? 'En attente' : form.payment,
      status,
      paid: paidAmount,
      creditDays: isCredit && !forcePending ? form.creditDays : null,
      echeance: forcePending ? null : (form.echeance || null)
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
    if (hasLotOverflow) { showToast('Stock insuffisant', 'Corrigez les quantités avant d\'enregistrer.', 'error'); return; }
    const saleData = buildSaleData(true);
    if (!saleData) return;
    try {
      await persistSale(saleData, `Proforma ${saleData.number} créée`);
      if (onSuccess) onSuccess(saleData, 'Proforma');
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  const handleSave = async () => {
    if (hasLotOverflow) { showToast('Stock insuffisant', 'Corrigez les quantités.', 'error'); return; }
    if (!isCaisseMode && !selectedClient) { showToast('Attention', 'Sélectionnez un client dans la liste', 'error'); return; }

    if (isCaisseMode) {
      if (!sale) { showToast('Erreur', 'Action non autorisée', 'error'); return; }
      if (!validateCredit(totalTTC)) return;

      const saleData = {
        number: sale.number,
        date: sale.date,
        client: sale.client,
        clientType: sale.clientType,
        clientId: sale.clientId,
        products: sale.products.map(p => ({
          productId: p.productId, name: p.name, lot: p.lot,
          quantity: p.quantity, price: p.price, tva: p.tva
        })),
        payment: form.payment,
        status: computeStatus(form.paid, totalTTC),
        paid: form.paid,
        remiseRate,
        creditDays: isCredit ? form.creditDays : null,
        echeance: form.echeance || null
      };
      try {
        await updateSale(sale.id, saleData);
        showToast('Succès', saleData.status === 'Partielle' && form.paid === 0 ? 'Vente à crédit enregistrée' : 'Paiement enregistré');
        if (onSuccess) onSuccess(saleData, docType);
        onClose();
      } catch (err) {
        showToast('Erreur', err.message, 'error');
      }
      return;
    }

    const saleData = buildSaleData(false);
    if (!saleData) return;

    try {
      await persistSale(saleData, saleData.status === 'En attente' ? `Proforma ${saleData.number} créée` : `Vente ${saleData.number} enregistrée`);
      if (onSuccess) onSuccess(saleData, docType);
      onClose();
    } catch (err) {
      showToast('Erreur', err.message, 'error');
    }
  };

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title={isCaisseMode ? 'Encaissement' : (isEdit ? 'Modifier la vente' : 'Nouvelle proforma')}
      label="VENTE" maxWidth="max-w-4xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>

          {canPrintProforma && (
            <button
              onClick={handleProforma}
              disabled={hasLotOverflow}
              className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                hasLotOverflow
                  ? 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed'
                  : 'bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Facture proforma
            </button>
          )}

          <button
            onClick={handleSave}
            disabled={hasLotOverflow}
            className={`px-4 py-2 rounded-lg text-xs font-semibold shadow-sm ${
              hasLotOverflow
                ? 'bg-gray-300 text-white cursor-not-allowed'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {isCaisseMode ? 'Valider le paiement' : (isMagasinier ? 'Envoyer à la caisse' : 'Enregistrer la vente')}
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {isMagasinier && !isEdit && (
          <div className="bg-orange-50 border border-orange-200 text-orange-800 text-xs p-3 rounded-xl flex gap-2">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Proforma — en attente de paiement.</strong><br />
              En tant que magasinier, vous préparez la marchandise. Le stock ne sera pas déduit tant que le caissier n'aura pas validé.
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
          ) : (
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

              {showNewClient && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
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

          <div>
            <label className="block text-xs font-medium mb-2">Date vente *</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => handleDateChange(e.target.value)}
              disabled={isCaisseMode}
              className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs disabled:bg-gray-50 disabled:text-gray-500"
            />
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
              </div>

              <div>
                <label className="block text-xs font-medium mb-2">Remise (%)</label>
                <input
                  type="number" min={0} max={100} step="0.5"
                  value={form.remise}
                  onChange={(e) => setForm({ ...form, remise: e.target.value === '' ? '' : Number(e.target.value) })}
                  className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs font-bold text-orange-600 focus:ring-2 focus:ring-orange-400 outline-none"
                />
              </div>
              <div className="flex items-end">
                <div className={`w-full h-10 px-3 rounded-lg border text-xs flex items-center justify-between ${
                  remiseAmount > 0 ? 'bg-orange-50 border-orange-200 text-orange-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                }`}>
                  <span>Remise accordée (HT)</span>
                  <strong>- {formatMoney(remiseAmount)}</strong>
                </div>
              </div>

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
              <button onClick={addLine} className="text-xs text-emerald-600 font-semibold hover:underline">+ Ajouter</button>
            )}
          </div>
          <div className="space-y-3">
            {form.lines.map((line, i) => {
              const product = products.find(p => p.id === line.productId);
              const lots = product?.lots.filter(l => l.stock > 0).sort((a, b) => new Date(a.expiry) - new Date(b.expiry)) || [];
              const info = getLineInfo(line);

              const usedIds = form.lines
                .filter((_, idx) => idx !== i)
                .map(l => l.productId)
                .filter(Boolean);
              const availableProducts = products.filter(p => !usedIds.includes(p.id));
              const typedText = line.productText ?? (product ? productLabel(product) : '');

              if (isCaisseMode) {
                return (
                  <div key={i} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg border border-gray-100">
                    <div>
                      <strong className="block text-xs text-gray-800">{product?.name || 'Produit inconnu'}</strong>
                      <span className="text-[10px] text-gray-500">Lot: {line.lot || '—'} — Qté: {line.quantity}</span>
                    </div>
                    <strong className="text-sm text-emerald-700">{formatMoney(info.total)}</strong>
                  </div>
                );
              }

              return (
                <div key={i} className="grid grid-cols-12 gap-3 items-start">
                  <div className="col-span-4 relative">
                    <input
                      list={`sale-products-${i}`}
                      value={typedText}
                      onChange={(e) => handleProductText(i, e.target.value, availableProducts)}
                      onBlur={() => {
                        if (line.productId && line.productText !== undefined) updateLine(i, 'productText', undefined);
                      }}
                      placeholder="Rechercher ou sélectionner un produit..."
                      autoComplete="off"
                      className={`w-full h-10 px-3 border rounded-lg text-xs ${
                        typedText && !product ? 'border-red-300 bg-red-50' : 'border-gray-200'
                      }`}
                    />
                    <datalist id={`sale-products-${i}`}>
                      {availableProducts.map(p => {
                        const fefo = (p.lots || []).filter(l => l.stock > 0).sort((a, b) => new Date(a.expiry) - new Date(b.expiry))[0];
                        const d = fefo ? daysLeftOf(fefo.expiry) : null;
                        const fefoTxt = fefo ? ` · FEFO ${fefo.id}${d !== null ? ` (${d < 0 ? 'expiré' : d + 'j'})` : ''}` : '';
                        const promo = (p.lots || []).some(l => l.stock > 0 && l.promoRate > 0) ? ' · PROMO' : '';
                        return <option key={p.id} value={productLabel(p)} label={`${p.id} · Stock ${p.stock || 0}${fefoTxt}${promo}`} />;
                      })}
                    </datalist>
                    {typedText && !product && (
                      <div className="mt-1 text-[10px] text-red-600">Choisissez un produit dans la liste (déjà ajouté ou introuvable).</div>
                    )}
                    {product && (
                      <div className="mt-1.5 text-[10px] text-gray-500">
                        Stock: <strong className="text-emerald-700">{info.stock}</strong> · Dispo: <strong className={info.available === 0 ? 'text-red-600' : 'text-emerald-700'}>{info.available}</strong>
                      </div>
                    )}
                  </div>

                  <div className="col-span-3">
                    {product && !info.hasLots ? (
                      <div className="w-full h-10 px-3 border border-red-200 bg-red-50 rounded-lg text-[10px] text-red-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Épuisé
                      </div>
                    ) : (
                      <select
                        value={line.lot || ''}
                        onChange={(e) => updateLine(i, 'lot', e.target.value)}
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
                              {`${l.id} (${formatDate(l.expiry)})${daysTxt} · ${l.stock} ctn${promo}`}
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

                    {product && info.fefoPlan.length > 1 && (
                      <div className="mt-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-[10px] text-sky-800 space-y-0.5">
                        <div className="font-bold">Répartition FEFO :</div>
                        {info.fefoPlan.map(p => {
                          const d = daysLeftOf(p.expiry);
                          return (
                            <div key={p.lotId} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                {p.lotId}
                                {d !== null && <span className="text-sky-600"> · {d < 0 ? 'expiré' : d + 'j'}</span>}
                              </span>
                              <strong>{p.qty} ctn{p.full ? ' (entier)' : ''}</strong>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {product && info.fefoMissing > 0 && (
                      <div className="mt-1.5 px-2 py-1 rounded-md bg-red-50 border border-red-200 text-[10px] text-red-700 font-bold">
                        ⚠ Il manque {info.fefoMissing} ctn : stock total {info.lotsTotal} ctn.
                      </div>
                    )}

                    {product && getLotPromo(product, line.lot) > 0 && (
                      <div className="mt-1.5 px-2 py-1 bg-orange-50 border border-orange-200 rounded text-[10px] text-orange-700 font-semibold">
                        Promo lot -{getLotPromo(product, line.lot)}% :{' '}
                        <span className="line-through text-gray-400 font-normal">{formatMoney(getBasePrice(product, clientType))}</span>
                        {' '}→ {formatMoney(line.price)}
                      </div>
                    )}
                  </div>

                  <div className="col-span-2">
                    <input
                      type="number"
                      min={1}
                      max={info.available || undefined}
                      value={line.quantity}
                      onChange={(e) => updateLine(i, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
                      className={`w-full h-10 px-3 border rounded-lg text-xs ${
                        line.quantity > info.available ? 'border-red-500 bg-red-50' : 'border-gray-200'
                      }`}
                    />
                    {product && (
                      <p className={`mt-1 text-[10px] font-semibold ${line.quantity > info.available ? 'text-red-600' : 'text-gray-400'}`}>
                        Dispo total : {info.available} ctn · {info.lotCount} lot(s)
                      </p>
                    )}
                  </div>
                  <div className="col-span-2 pt-3">
                    <span className="text-xs font-bold text-emerald-700">{formatMoney(info.total)}</span>
                  </div>
                  <button onClick={() => removeLine(i)} className="col-span-1 h-10 bg-red-50 text-red-600 rounded-lg text-xs hover:bg-red-100">×</button>
                </div>
              );
            })}
          </div>
        </div>

        {hasLotOverflow && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-xl flex gap-2 items-center">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Une ou plusieurs quantités dépassent le stock total disponible du produit. Corrigez-les avant d'enregistrer.</span>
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