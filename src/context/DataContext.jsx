import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { getSupplierMargins, getSellPrices, getProductsOfSupplier } from '../utils/pricing';

const DataContext = createContext({});

// Supabase renvoie au maximum 1000 lignes par requête : on charge le catalogue par pages
// pour que la liste des produits soit toujours complète (sinon les codes déjà existants
// au-delà de 1000 produits ne sont pas vus et provoquent une erreur de doublon).
const fetchAllProducts = async () => {
  const pageSize = 1000;
  const all = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('produits')
      .select('*, lots(*), emplacement:emplacements(*)')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) { console.error('Erreur chargement produits:', error); return null; }
    all.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return all;
};

// ==========================================
// HELPERS DE MAPPING
// ==========================================
const mapProductRow = (p) => ({
  ...p,
  buyPrice: p.prix_achat,
  price: p.prix_vente,
  priceGrossiste: p.prix_grossiste || p.prix_vente,
  priceRevendeur: p.prix_revendeur || p.prix_vente,
  priceDiscount5: Number(p.prix_remise_5) || 0,     // prix -5 % enregistré (0 = calculé)
  priceDiscount10: Number(p.prix_remise_10) || 0,   // prix -10 % enregistré (0 = calculé)
  name: p.nom,
  rayon: p.emplacement?.rayon || '',
  allee: p.emplacement?.allee || '',
  etagere: p.emplacement?.etagere || '',
  casier: p.emplacement?.casier || '',
  baseId: p.produit_base_id || null,            // fiche dont ce produit partage le stock (ex. la pièce)
  facteur: Math.max(1, Number(p.facteur) || 1),  // 1 unité de cette fiche = facteur unités de la fiche de base
  lots: (p.lots || []).map(l => ({
    id: l.numero_lot,
    expiry: l.date_expiration,
    stock: l.quantite,
    promoRate: Number(l.promo_pourcentage) || 0,
    _db_id: l.id
  }))
});

const mapClientRow = (c) => ({
  ...c,
  name: c.nom,
  status: c.statut,
  creditDays: Number(c.credit_days ?? 15)   // ⬅️ délai de crédit par défaut
});

const mapSaleRow = (s) => ({
  id: s.id,
  number: s.numero_facture,
  date: s.date_vente,
  client: s.client?.nom,
  clientType: s.client?.type,
  clientId: s.client_id,
  payment: s.type_paiement,
  status: s.statut,
  paid: s.montant_paye,
  amountReceived: Number(s.montant_recu) || 0,    // argent reçu du client (espèces)
  changeGiven: Number(s.monnaie_rendue) || 0,     // monnaie rendue
  echeance: s.echeance,
  remiseRate: Number(s.remise) || 0,
  creditDays: s.credit_days ?? null,   // ⬅️ délai de crédit personnalisé par vente
  userName: s.user_name,
  stockDeduit: s.stock_deduit === true,
  products: (s.lignes || []).map(l => ({
    productId: l.produit_id,
    name: l.produit?.nom,
    lot: l.lot_id,
    quantity: l.quantite,
    price: l.prix_unitaire,
    tva: l.tva
  }))
});

// ==========================================
// HELPER EXPORTÉ : stock réel = somme des lots
// ==========================================
export const stockFromLots = (product) =>
  (product?.lots || []).reduce((s, l) => s + (Number(l.stock) || 0), 0);

// ==========================================
// STOCK PARTAGÉ ENTRE FICHES (ex. boîte de 100 = 100 pièces)
// Une fiche liée (baseId) n'a ni stock ni lot propres : on affiche ceux de la fiche de base,
// divisés par le facteur (arrondi vers le bas). Le reste de l'application lit donc
// product.stock et product.lots comme avant.
// ==========================================
const withDerivedStock = (list) => {
  const byId = new Map(list.map(p => [p.id, p]));
  return list.map(p => {
    if (!p.baseId) return p;
    const base = byId.get(p.baseId);
    if (!base) return p;
    const f = Math.max(1, Number(p.facteur) || 1);
    return {
      ...p,
      derived: true,
      stock: Math.floor((Number(base.stock) || 0) / f),
      lots: (base.lots || []).map(l => ({ ...l, stock: Math.floor((Number(l.stock) || 0) / f) }))
    };
  });
};

export function DataProvider({ children }) {
  const { profile } = useAuth();

  // rawProducts = lignes de la base ; products = même liste avec le stock des fiches liées calculé
  const [rawProducts, setProducts] = useState([]);
  const products = useMemo(() => withDerivedStock(rawProducts), [rawProducts]);
  const [clients, setClients] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [sales, setSales] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [journal, setJournal] = useState([]);
  const [locations, setLocations] = useState([]);
  const [inventories, setInventories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [settings, setSettings] = useState({
    company: {
      name: 'SALAMA SAVA',
      address: 'Antananarivo',
      nif: '123 456 789',
      stat: '98765',
      bank: 'BMOI',
      phone: '+261 34',
      email: 'contact@salama.mg'
    },
    tvaRate: 20,
    delayDays: 15,
    remiseRate: 0,
    fefoEnabled: true
  });

  // ==========================================
  // CHARGEMENT INITIAL
  // ==========================================
  useEffect(() => {
    if (!profile) {
      setProducts([]);
      setClients([]);
      setSuppliers([]);
      setSales([]);
      setPurchases([]);
      setJournal([]);
      setLocations([]);
      setInventories([]);
      setLoading(false);
      return;
    }

    async function loadAllData(silent = false) {
      if (!silent) setLoading(true);
      try {
        const { data: settingsData } = await supabase
          .from('settings').select('data').eq('id', 1).single();
        if (settingsData?.data) setSettings(settingsData.data);

        const { data: locData } = await supabase.from('emplacements').select('*');
        if (locData) setLocations(locData);

        const prodData = await fetchAllProducts();
        if (prodData) setProducts(prodData.map(mapProductRow));

        const { data: clientData } = await supabase.from('clients').select('*');
        if (clientData) setClients(clientData.map(mapClientRow));

        const { data: supData } = await supabase.from('fournisseurs').select('*');
        if (supData) {
          setSuppliers(supData.map(s => ({
            ...s,
            name: s.nom,
            status: s.statut,
            phone: s.telephone,
            country: s.pays,
            margin: s.marge ?? 20,
            marginRevendeur: s.marge_revendeur ?? 15,
            marginGrossiste: s.marge_grossiste ?? 10,
            marginDiscount5: s.marge_remise_5 ?? 14,
            marginDiscount10: s.marge_remise_10 ?? 8
          })));
        }

        const { data: saleData } = await supabase
          .from('ventes')
          .select('*, client:clients(nom, type), lignes:lignes_vente(*, produit:produits(nom))')
          .order('date_vente', { ascending: false });
        if (saleData) setSales(saleData.map(mapSaleRow));

        const { data: purData } = await supabase
          .from('achats')
          .select('*, fournisseur:fournisseurs(nom), lignes:lignes_achat(*, produit:produits(nom))')
          .order('date_achat', { ascending: false });
        if (purData) {
          setPurchases(purData.map(p => ({
            id: p.id,
            number: p.numero_facture,
            date: p.date_achat,
            supplier: p.fournisseur?.nom,
            supplierId: p.fournisseur_id,
            tvaRate: p.taux_tva,
            remiseRate: p.remise,
            status: p.statut,
            userName: p.user_name,
            products: p.lignes.map(l => ({
              productId: l.produit_id,
              name: l.produit?.nom,
              quantity: l.quantite,
              price: l.prix_unitaire,
            tva: l.taux_tva ?? p.taux_tva,
              expiry: l.date_expiration
            }))
          })));
        }

        const { data: invData } = await supabase
          .from('inventaires')
          .select('*, produit:produits(nom)')
          .order('date_inventaire', { ascending: false });
        if (invData) setInventories(invData);

        const { data: jData } = await supabase
          .from('journal')
          .select('*')
          .order('date_action', { ascending: false })
          .limit(50);
        if (jData) {
          setJournal(jData.map(j => ({
            id: j.id,
            date: j.date_action,
            type: j.type,
            title: j.titre,
            description: j.description
          })));
        }
      } catch (error) {
        console.error('Erreur de chargement:', error);
      } finally {
        if (!silent) setLoading(false);
      }
    }
    loadAllData();

    // Actualisation automatique (temps réel)
    let timer = null;
    const scheduleRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => loadAllData(true), 800);
    };

    const WATCHED_TABLES = [
      'produits', 'lots', 'emplacements',
      'ventes', 'lignes_vente',
      'achats', 'lignes_achat',
      'clients', 'fournisseurs',
      'inventaires', 'journal'
    ];

    let channel = supabase.channel(`donnees-${profile.username}`);
    WATCHED_TABLES.forEach(table => {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleRefresh
      );
    });
    channel.subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') scheduleRefresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [profile?.username]);

  // ==========================================
  // HELPERS INTERNES
  // ==========================================
  const reloadProducts = async () => {
    const data = await fetchAllProducts();
    if (data) setProducts(data.map(mapProductRow));
  };

  const reloadSales = async () => {
    const { data } = await supabase
      .from('ventes')
      .select('*, client:clients(nom, type), lignes:lignes_vente(*, produit:produits(nom))')
      .order('date_vente', { ascending: false });
    if (data) setSales(data.map(mapSaleRow));
  };

  // Ajuste le stock du produit d'une quantité (+/-) sans le recalculer depuis les lots :
  // le reste "sans lot" du produit reste donc intact.
  const adjustProductStock = async (productId, delta) => {
    if (!delta) return;
    const { data: prod, error } = await supabase
      .from('produits')
      .select('stock')
      .eq('id', productId)
      .maybeSingle();
    if (error) throw error;
    const next = Math.max(0, (prod?.stock || 0) + delta);
    const { error: updErr } = await supabase
      .from('produits')
      .update({ stock: next })
      .eq('id', productId);
    if (updErr) throw updErr;
  };

  // Une ligne vendue sur une fiche liée (boîte de 100) se prélève sur la fiche de base (pièces)
  const resolveStockTarget = (productId, qty) => {
    const prod = rawProducts.find(x => x.id === productId);
    if (prod?.baseId) {
      return { id: prod.baseId, qty: qty * Math.max(1, Number(prod.facteur) || 1) };
    }
    return { id: productId, qty };
  };

  /**
   * Déduit le stock des lots pour une liste de lignes de vente.
   * Utilise FEFO (First Expired First Out) en commençant par le lot choisi.
   */
  const deductStockForLines = async (lignes) => {
    for (const ligne of lignes) {
      const target = resolveStockTarget(ligne.produit_id, ligne.quantite);
      let remainingQty = target.qty;

      const { data: lotsDb, error: lotsErr } = await supabase
        .from('lots')
        .select('*')
        .eq('produit_id', target.id)
        .order('date_expiration', { ascending: true });
      if (lotsErr) throw lotsErr;

      const orderedLots = ligne.lot_id
        ? [
            ...(lotsDb || []).filter(l => l.id === ligne.lot_id),
            ...(lotsDb || []).filter(l => l.id !== ligne.lot_id)
          ]
        : (lotsDb || []);

      let firstLotUsed = null;
      for (const lot of orderedLots) {
        if (remainingQty <= 0) break;
        if (lot.quantite <= 0) continue;

        const deduct = Math.min(lot.quantite, remainingQty);
        const newQty = lot.quantite - deduct;
        if (!firstLotUsed) firstLotUsed = lot.id;

        const { error: updErr } = await supabase
          .from('lots')
          .update({ quantite: newQty })
          .eq('id', lot.id);
        if (updErr) throw updErr;

        remainingQty -= deduct;
      }

      // La ligne n'avait pas de lot : on enregistre celui qui a servi (FEFO), pour la facture et le ticket
      if (!ligne.lot_id && firstLotUsed && ligne.id) {
        await supabase.from('lignes_vente').update({ lot_id: firstLotUsed }).eq('id', ligne.id);
      }

      // Le stock du produit baisse seulement de la quantité prélevée sur les lots
      await adjustProductStock(target.id, -(target.qty - remainingQty));
    }
  };

  /**
   * Restitue le stock des lots pour une liste de lignes de vente.
   */
  const restoreStockForLines = async (lignes) => {
    for (const ligne of lignes) {
      const target = resolveStockTarget(ligne.produit_id, ligne.quantite);
      let restored = 0;
      if (ligne.lot_id) {
        const { data: lot } = await supabase
          .from('lots')
          .select('*')
          .eq('id', ligne.lot_id)
          .maybeSingle();
        if (lot) {
          await supabase
            .from('lots')
            .update({ quantite: (lot.quantite || 0) + target.qty })
            .eq('id', lot.id);
          restored = target.qty;
        }
      } else {
        const { data: lots } = await supabase
          .from('lots')
          .select('*')
          .eq('produit_id', target.id)
          .order('date_expiration', { ascending: true });
        if (lots && lots.length > 0) {
          await supabase
            .from('lots')
            .update({ quantite: (lots[0].quantite || 0) + target.qty })
            .eq('id', lots[0].id);
          restored = target.qty;
        }
      }

      // Le stock du produit remonte seulement de la quantité remise dans un lot
      await adjustProductStock(target.id, restored);
    }
  };

  // ==========================================
  // JOURNAL
  // ==========================================
  const logJournal = async (type, title, description) => {
    setJournal(prev => [
      { id: Date.now(), date: new Date().toISOString(), type, title, description },
      ...prev
    ]);
    await supabase.from('journal').insert([{ type, titre: title, description }]);
  };

  // ==========================================
  // PARAMÈTRES
  // ==========================================
  const updateSettings = async (newSettings) => {
    setSettings(newSettings);
    try {
      const { error } = await supabase.from('settings').upsert({
        id: 1, data: newSettings, updated_at: new Date().toISOString()
      });
      if (error) throw error;
      logJournal('Paramètres', 'Paramètres modifiés', 'Configuration mise à jour');
      return { success: true };
    } catch (error) {
      console.error('Erreur sauvegarde paramètres:', error);
      return { success: false, error };
    }
  };

  // ==========================================
  // EMPLACEMENTS
  // ==========================================
  const getOrCreateLocation = async (rayon, allee, etagere, casier) => {
    const r = (rayon || '').trim();
    const a = (allee || '').trim();
    const e = (etagere || '').trim();
    const c = (casier || '').trim();
    if (!r && !a && !e && !c) return null;
    const existingLoc = locations.find(
      l => (l.rayon || '') === r && (l.allee || '') === a && (l.etagere || '') === e && (l.casier || '') === c
    );
    if (existingLoc) return existingLoc.id;
    const { data: newLoc, error } = await supabase
      .from('emplacements')
      .insert([{ rayon: r, allee: a, etagere: e, casier: c }])
      .select()
      .single();
    if (!error && newLoc) {
      setLocations(prev => [...prev, newLoc]);
      return newLoc.id;
    }
    return null;
  };

  // ==========================================
  // PRODUITS
  // ==========================================
  const addProduct = async (data) => {
    try {
      const existingProduct = products.find(p => p.id === data.code);

      if (existingProduct) {
        if (!data.expiry || data.stock <= 0) {
          throw new Error(
            "Veuillez saisir une date de péremption et une quantité supérieure à 0 pour ajouter un lot."
          );
        }

        const { data: newLot, error: lotError } = await supabase
          .from('lots')
          .insert([{
            produit_id: existingProduct.id,
            numero_lot: `LOT-${data.code}-${Date.now()}`,
            quantite: data.stock,
            date_expiration: data.expiry
          }])
          .select()
          .single();
        if (lotError) throw lotError;

        const newTotalStock = (existingProduct.stock || 0) + data.stock;
        const { error: prodError } = await supabase
          .from('produits')
          .update({ stock: newTotalStock })
          .eq('id', existingProduct.id);
        if (prodError) throw prodError;

        const updatedProduct = {
          ...existingProduct,
          stock: newTotalStock,
          lots: [
            ...existingProduct.lots,
            {
              id: newLot.numero_lot,
              expiry: newLot.date_expiration,
              stock: newLot.quantite,
              _db_id: newLot.id
            }
          ]
        };

        setProducts(prev => prev.map(p => p.id === existingProduct.id ? updatedProduct : p));

        logJournal('Lot', 'Nouveau lot ajouté', `${data.name} - Lot ${newLot.numero_lot}`);

        return updatedProduct;
      } else {
        // Vérification directement en base : la liste locale peut être incomplète ou en retard
        const { data: dup } = await supabase
          .from('produits')
          .select('id')
          .eq('id', data.code)
          .maybeSingle();
        if (dup) {
          await reloadProducts();
          throw new Error('Ce code existe déjà dans le catalogue. Choisissez un autre code.');
        }

        const emplacementId = await getOrCreateLocation(data.rayon, data.allee, data.etagere, data.casier);

        const { data: newDb, error } = await supabase
          .from('produits')
          .insert([{
            id: data.code,
            nom: data.name,
            type: data.type,
            conditionnement: data.conditionnement,
            categorie: data.category,
            tva: data.tva,
            prix_achat: data.buyPrice,
            prix_vente: data.price,
            prix_grossiste: data.priceGrossiste,
            prix_revendeur: data.priceRevendeur,
            prix_remise_5: Number(data.priceDiscount5) > 0 ? Number(data.priceDiscount5) : null,
            prix_remise_10: Number(data.priceDiscount10) > 0 ? Number(data.priceDiscount10) : null,
            produit_base_id: data.baseId || null,
            facteur: data.baseId ? Math.max(1, Number(data.facteur) || 1) : 1,
            stock: data.stock,
            emplacement_id: emplacementId
          }])
          .select()
          .single();
        if (error) throw error;

        let initialLots = [];
        if (data.expiry && data.stock > 0) {
          const { data: newLot } = await supabase
            .from('lots')
            .insert([{
              produit_id: newDb.id,
              numero_lot: `LOT-${data.code}-${Date.now()}`,
              quantite: data.stock,
              date_expiration: data.expiry
            }])
            .select()
            .single();
          if (newLot) {
            initialLots = [{
              id: newLot.numero_lot,
              expiry: newLot.date_expiration,
              stock: newLot.quantite,
              _db_id: newLot.id
            }];
          }
        }

        const createdProduct = { ...data, id: newDb.id, emplacement_id: emplacementId, lots: initialLots, baseId: data.baseId || null, facteur: data.baseId ? Math.max(1, Number(data.facteur) || 1) : 1 };
        setProducts(prev => [...prev, createdProduct]);

        logJournal('Produit', 'Nouveau produit', data.name);

        return createdProduct;
      }
    } catch (error) {
      console.error('Erreur addProduct:', error);
      if (error?.code === '23505') {
        throw new Error('Ce code existe déjà dans le catalogue. Choisissez un autre code.');
      }
      throw error;
    }
  };

  const addProductsBulk = async (rows) => {
    const existingIds = new Set(products.map(p => p.id));

    let next = products.reduce((max, p) => {
      const m = /^PRD-(\d+)$/.exec(p.id || '');
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0) + 1;

    const locCache = {};
    const toInsert = [];
    let skipped = 0;

    for (const r of rows) {
      let code = (r.code || '').trim();
      if (!code) code = `PRD-${String(next++).padStart(4, '0')}`;
      if (existingIds.has(code)) { skipped++; continue; }
      existingIds.add(code);

      const locKey = `${r.rayon || ''}|${r.allee || ''}|${r.etagere || ''}|${r.casier || ''}`;
      if (!(locKey in locCache)) locCache[locKey] = await getOrCreateLocation(r.rayon, r.allee, r.etagere, r.casier);

      toInsert.push({
        id: code,
        nom: r.name,
        type: r.type,
        conditionnement: r.conditionnement,
        categorie: r.category,
        tva: r.tva,
        prix_achat: r.buyPrice,
        prix_vente: r.price,
        prix_grossiste: r.priceGrossiste,
        prix_revendeur: r.priceRevendeur,
        prix_remise_5: Number(r.priceDiscount5) > 0 ? Number(r.priceDiscount5) : null,
        prix_remise_10: Number(r.priceDiscount10) > 0 ? Number(r.priceDiscount10) : null,
        stock: 0,
        emplacement_id: locCache[locKey]
      });
    }

    let created = 0;
    try {
      for (let i = 0; i < toInsert.length; i += 100) {
        const chunk = toInsert.slice(i, i + 100);
        const { error } = await supabase.from('produits').insert(chunk);
        if (error) throw error;
        created += chunk.length;
      }
    } finally {
      if (created > 0) {
        await reloadProducts();
        logJournal('Produit', 'Import catalogue', `${created} produit(s) importé(s)`);
      }
    }
    return { created, skipped };
  };

  // Met à jour seulement la TVA d'un produit (utilisé par le formulaire d'achat)
  const updateProductTva = async (id, tva) => {
    const rate = Number(tva);
    const { error } = await supabase.from('produits').update({ tva: rate }).eq('id', id);
    if (error) throw error;
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, tva: rate } : p)));
    logJournal('Produit', 'TVA du produit modifiée', `${id} → ${rate} %`);
  };

  const updateProduct = async (id, data) => {
    try {
      const emplacementId = await getOrCreateLocation(data.rayon, data.allee, data.etagere, data.casier);

      // Lien de stock partagé (ex. boîte de 100 → pièce) : contrôles, puis transfert du stock existant
      const old = rawProducts.find(p => p.id === id);
      const oldBase = old?.baseId || null;
      const newBase = data.baseId || null;
      let transfer = null;
      if (oldBase && newBase && newBase !== oldBase) {
        throw new Error('Retirez d\'abord le lien actuel (« Produit autonome ») avant de choisir une autre fiche de base.');
      }
      if (!oldBase && newBase) {
        const base = rawProducts.find(p => p.id === newBase);
        if (!base) throw new Error('Fiche de base introuvable.');
        if (newBase === id) throw new Error('Une fiche ne peut pas partager son propre stock.');
        if (base.baseId) throw new Error('La fiche de base choisie est déjà liée à une autre fiche.');
        if (rawProducts.some(p => p.baseId === id)) throw new Error('Cette fiche porte déjà le stock d\'autres fiches : elle ne peut pas être liée.');
        transfer = { baseId: newBase, f: Math.max(1, Number(data.facteur) || 1) };
      }

      const { error } = await supabase
        .from('produits')
        .update({
          nom: data.name,
          type: data.type,
          conditionnement: data.conditionnement,
          categorie: data.category,
          tva: data.tva,
          prix_achat: data.buyPrice,
          prix_vente: data.price,
          prix_grossiste: data.priceGrossiste,
          prix_revendeur: data.priceRevendeur,
          prix_remise_5: Number(data.priceDiscount5) > 0 ? Number(data.priceDiscount5) : null,
          prix_remise_10: Number(data.priceDiscount10) > 0 ? Number(data.priceDiscount10) : null,
          produit_base_id: data.baseId || null,
          facteur: data.baseId ? Math.max(1, Number(data.facteur) || 1) : 1,
          emplacement_id: emplacementId
        })
        .eq('id', id);
      if (error) throw error;

      if (transfer) {
        // Le stock et les lots propres de la fiche passent sur la fiche de base (× facteur)
        const { data: cur } = await supabase.from('produits').select('stock').eq('id', id).maybeSingle();
        const ownStock = Number(cur?.stock) || 0;
        const { data: ownLots, error: lotsErr } = await supabase.from('lots').select('id, quantite').eq('produit_id', id);
        if (lotsErr) throw lotsErr;
        for (const l of ownLots || []) {
          const { error: moveErr } = await supabase
            .from('lots')
            .update({ produit_id: transfer.baseId, quantite: (Number(l.quantite) || 0) * transfer.f })
            .eq('id', l.id);
          if (moveErr) throw moveErr;
        }
        if (ownStock > 0) await adjustProductStock(transfer.baseId, ownStock * transfer.f);
        await supabase.from('produits').update({ stock: 0 }).eq('id', id);
        await reloadProducts();
        logJournal('Produit', 'Stock partagé', `${data.name} lié à ${transfer.baseId} (× ${transfer.f})`);
        return;
      }

      setProducts(prev => prev.map(p =>
        p.id === id ? { ...p, ...data, emplacement_id: emplacementId } : p
      ));
      logJournal('Produit', 'Produit modifié', data.name);
    } catch (error) {
      console.error('Erreur updateProduct:', error);
      throw error;
    }
  };

  const updateProductPrices = async (id, prices) => {
    // Si le prix de vente change (ex. nouvel achat), les prix remisés enregistrés ne sont plus valables :
    // on les efface pour qu'ils soient recalculés, sauf si de nouvelles valeurs sont fournies.
    const current = products.find(p => p.id === id);
    const priceChanged = current && Number(current.price) !== Number(prices.price);
    const d5 = prices.priceDiscount5 !== undefined ? Number(prices.priceDiscount5) || 0 : (priceChanged ? 0 : undefined);
    const d10 = prices.priceDiscount10 !== undefined ? Number(prices.priceDiscount10) || 0 : (priceChanged ? 0 : undefined);

    const patch = {
      prix_achat: prices.buyPrice,
      prix_vente: prices.price,
      prix_grossiste: prices.priceGrossiste,
      prix_revendeur: prices.priceRevendeur
    };
    if (d5 !== undefined) patch.prix_remise_5 = d5 > 0 ? d5 : null;
    if (d10 !== undefined) patch.prix_remise_10 = d10 > 0 ? d10 : null;

    const { error } = await supabase.from('produits').update(patch).eq('id', id);
    if (error) throw error;
    setProducts(prev => prev.map(p => p.id === id
      ? { ...p, ...prices, ...(d5 !== undefined ? { priceDiscount5: d5 } : {}), ...(d10 !== undefined ? { priceDiscount10: d10 } : {}) }
      : p));
  };

  const deleteProduct = async (id) => {
    const { error } = await supabase.from('produits').delete().eq('id', id);
    if (error) throw error;
    setProducts(prev => prev.filter(p => p.id !== id));
    logJournal('Produit', 'Produit supprimé', id);
  };

  // ==========================================
  // CLIENTS
  // ==========================================
  const addClient = async (data) => {
    const creditDays = Number(data.creditDays) || 15;
    const { data: newDb, error } = await supabase
      .from('clients')
      .insert([{
        nom: data.name,
        type: data.type,
        telephone: data.phone,
        adresse: data.address,
        email: data.email,
        nif: data.nif,
        fidele: data.fidele,
        credit_days: creditDays,   // ⬅️ délai de crédit par défaut
        statut: 'Actif'
      }])
      .select()
      .single();
    if (error) {
      console.error('Erreur addClient:', error);
      throw error;
    }
    if (!newDb) return null;
    const created = {
      ...data,
      id: newDb.id,
      status: 'Actif',
      name: data.name,
      creditDays
    };
    setClients(prev => [...prev, created]);
    logJournal('Client', 'Nouveau client', data.name);
    return created;
  };

  const updateClient = async (id, data) => {
    const creditDays = Number(data.creditDays) || 15;
    const { error } = await supabase
      .from('clients')
      .update({
        nom: data.name,
        type: data.type,
        telephone: data.phone,
        adresse: data.address,
        email: data.email,
        nif: data.nif,
        fidele: data.fidele,
        credit_days: creditDays   // ⬅️ délai de crédit par défaut
      })
      .eq('id', id);
    if (!error) {
      setClients(prev => prev.map(c => c.id === id ? {
        ...c,
        ...data,
        name: data.name,
        creditDays
      } : c));
      logJournal('Client', 'Client modifié', data.name);
    }
  };

  const deleteClient = async (id) => {
    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (error) throw error;
    setClients(prev => prev.filter(c => c.id !== id));
    logJournal('Client', 'Client supprimé', id);
  };

  // ==========================================
  // FOURNISSEURS
  // ==========================================
  const addSupplier = async (data) => {
    const { data: newDb, error } = await supabase
      .from('fournisseurs')
      .insert([{
        nom: data.name,
        type: data.type,
        telephone: data.phone,
        pays: data.country,
        email: data.email,
        nif: data.nif,
        stat: data.stat,
        marge: Number(data.margin) || 0,
        marge_revendeur: Number(data.marginRevendeur) || 0,
        marge_grossiste: Number(data.marginGrossiste) || 0,
        marge_remise_5: Number(data.marginDiscount5) || 0,
        marge_remise_10: Number(data.marginDiscount10) || 0,
        statut: 'Actif'
      }])
      .select()
      .single();
    if (error) throw error;
    if (newDb) {
      setSuppliers(prev => [...prev, { ...data, id: newDb.id, status: 'Actif' }]);
    }
  };

  const updateSupplier = async (id, data, options = {}) => {
    const { error } = await supabase
      .from('fournisseurs')
      .update({
        nom: data.name,
        type: data.type,
        telephone: data.phone,
        pays: data.country,
        email: data.email,
        nif: data.nif,
        stat: data.stat,
        marge: Number(data.margin) || 0,
        marge_revendeur: Number(data.marginRevendeur) || 0,
        marge_grossiste: Number(data.marginGrossiste) || 0,
        marge_remise_5: Number(data.marginDiscount5) || 0,
        marge_remise_10: Number(data.marginDiscount10) || 0
      })
      .eq('id', id);
    if (error) throw error;
    setSuppliers(prev => prev.map(s => s.id === id ? { ...s, ...data } : s));

    let updatedProducts = 0;
    if (options.applyToProducts) {
      const margins = getSupplierMargins(data);
      const affected = getProductsOfSupplier(id, purchases, products)
        .filter(p => (Number(p.buyPrice) || 0) > 0);

      const results = await Promise.all(affected.map(p => {
        const prices = getSellPrices(p.buyPrice, margins);
        return supabase
          .from('produits')
          .update({
            prix_vente: prices.price,
            prix_grossiste: prices.priceGrossiste,
            prix_revendeur: prices.priceRevendeur,
            prix_remise_5: prices.priceDiscount5 > 0 ? prices.priceDiscount5 : null,
            prix_remise_10: prices.priceDiscount10 > 0 ? prices.priceDiscount10 : null
          })
          .eq('id', p.id);
      }));
      const failed = results.find(r => r.error);
      if (failed) throw failed.error;

      setProducts(prev => prev.map(p => {
        const hit = affected.find(a => a.id === p.id);
        return hit ? { ...p, ...getSellPrices(hit.buyPrice, margins) } : p;
      }));
      updatedProducts = affected.length;
      logJournal('Fournisseur', 'Marges appliquées', `${data.name} : ${updatedProducts} produit(s) mis à jour`);
    }
    return { updatedProducts };
  };

  const deleteSupplier = async (id) => {
    const { error } = await supabase.from('fournisseurs').delete().eq('id', id);
    if (error) throw error;
    setSuppliers(prev => prev.filter(s => s.id !== id));
    logJournal('Fournisseur', 'Fournisseur supprimé', id);
  };

  // ==========================================
  // EMPLACEMENTS (CRUD)
  // ==========================================
  const locationLabel = (d) => [d.rayon, d.allee, d.etagere, d.casier].filter(Boolean).join(' / ');

  const addLocation = async (data) => {
    const { data: newDb, error } = await supabase
      .from('emplacements')
      .insert([{
        rayon: data.rayon,
        allee: data.allee,
        etagere: data.etagere || '',
        casier: data.casier || '',
        description: data.description
      }])
      .select()
      .single();
    if (error) throw error;
    if (newDb) {
      setLocations(prev => [...prev, newDb]);
      logJournal('Emplacement', 'Nouvel emplacement', locationLabel(data));
    }
  };

  const updateLocation = async (id, data) => {
    const { error } = await supabase
      .from('emplacements')
      .update({
        rayon: data.rayon,
        allee: data.allee,
        etagere: data.etagere || '',
        casier: data.casier || '',
        description: data.description
      })
      .eq('id', id);
    if (error) throw error;
    setLocations(prev => prev.map(l => l.id === id ? { ...l, ...data } : l));
    logJournal('Emplacement', 'Emplacement modifié', locationLabel(data));
  };

  const deleteLocation = async (id) => {
    const { error } = await supabase.from('emplacements').delete().eq('id', id);
    if (error) throw error;
    setLocations(prev => prev.filter(l => l.id !== id));
    logJournal('Emplacement', 'Emplacement supprimé', id);
  };

  // ==========================================
  // LOTS (CRUD)
  // ==========================================
  const syncProductStock = async (productId, totalStock) => {
    const { error } = await supabase
      .from('produits')
      .update({ stock: totalStock })
      .eq('id', productId);
    if (error) throw error;
  };

  const addLot = async (data) => {
    const { data: newDb, error } = await supabase
      .from('lots')
      .insert([{
        produit_id: data.productId,
        numero_lot: data.lotNumber,
        quantite: data.quantity,
        date_expiration: data.expiry,
        promo_pourcentage: Number(data.promoRate) || 0
      }])
      .select()
      .single();
    if (error) throw error;
    if (newDb) {
      // Le stock du produit ne change pas : un lot répartit seulement une partie du stock existant.

      setProducts(prev => prev.map(p => {
        if (p.id === data.productId) {
          const newLots = [
            ...p.lots,
            {
              id: newDb.numero_lot,
              expiry: newDb.date_expiration,
              stock: newDb.quantite,
              promoRate: Number(newDb.promo_pourcentage) || 0,
              _db_id: newDb.id
            }
          ];
          return { ...p, lots: newLots };
        }
        return p;
      }));
      logJournal('Lot', 'Lot ajouté', data.lotNumber);
    }
  };

  const updateLot = async (productId, lotId, data) => {
    const product = products.find(p => p.id === productId);
    const lot = product?.lots.find(l => l.id === lotId);
    if (!lot || !lot._db_id) return;
    const { error } = await supabase
      .from('lots')
      .update({
        numero_lot: data.lotNumber,
        quantite: data.quantity,
        date_expiration: data.expiry,
        promo_pourcentage: Number(data.promoRate) || 0
      })
      .eq('id', lot._db_id);
    if (error) throw error;
    {
      // Le stock du produit ne change pas : seule la répartition entre lots change.

      setProducts(prev => prev.map(p => {
        if (p.id === productId) {
          const newLots = p.lots.map(l =>
            l.id === lotId
              ? { ...l, id: data.lotNumber, stock: data.quantity, expiry: data.expiry, promoRate: Number(data.promoRate) || 0 }
              : l
          );
          return { ...p, lots: newLots };
        }
        return p;
      }));
      logJournal('Lot', 'Lot modifié', data.lotNumber);
    }
  };

  const deleteLot = async (productId, lotId) => {
    const product = products.find(p => p.id === productId);
    const lot = product?.lots.find(l => l.id === lotId);
    if (!lot || !lot._db_id) throw new Error('Lot introuvable');
    const { error } = await supabase.from('lots').delete().eq('id', lot._db_id);
    if (error) throw error;
    // Le stock du produit ne change pas : la quantité du lot supprimé redevient « sans lot ».
    setProducts(prev => prev.map(p => {
      if (p.id === productId) {
        const newLots = p.lots.filter(l => l.id !== lotId);
        return { ...p, lots: newLots };
      }
      return p;
    }));
    logJournal('Lot', 'Lot supprimé', lotId);
  };

  // ==========================================
  // INVENTAIRES
  // ==========================================
  const addInventory = async (data) => {
    const { data: newDb, error } = await supabase
      .from('inventaires')
      .insert([{
        reference: data.reference,
        date_inventaire: data.date,
        produit_id: data.productId,
        stock_theorique: data.theoretical,
        stock_physique: data.physical,
        user_name: profile?.name || 'Inconnu'
      }])
      .select('*, produit:produits(nom)')
      .single();
    if (error) {
      console.error('Erreur addInventory:', error);
      throw error;
    }
    if (newDb) {
      setInventories(prev => [newDb, ...prev]);
      const invProd = rawProducts.find(p => p.id === data.productId);
      if (invProd?.baseId) {
        // Fiche liée (ex. boîte de 100) : la quantité comptée est en boîtes, le stock réel est sur la fiche de base.
        // Nouveau stock de base = boîtes comptées × facteur, en gardant les unités isolées (reste de la division).
        const f = Math.max(1, Number(invProd.facteur) || 1);
        const { data: baseRow } = await supabase.from('produits').select('stock').eq('id', invProd.baseId).maybeSingle();
        const remainder = (Number(baseRow?.stock) || 0) % f;
        const newBaseStock = (Number(data.physical) || 0) * f + remainder;
        const { error: baseErr } = await supabase.from('produits').update({ stock: newBaseStock }).eq('id', invProd.baseId);
        if (baseErr) throw baseErr;
        setProducts(prev => prev.map(p =>
          p.id === invProd.baseId ? { ...p, stock: newBaseStock } : p
        ));
      } else {
        await supabase.from('produits').update({ stock: data.physical }).eq('id', data.productId);
        setProducts(prev => prev.map(p =>
          p.id === data.productId ? { ...p, stock: data.physical } : p
        ));
      }
      logJournal('Inventaire', 'Nouvel inventaire', `${data.reference} — ${data.physical} ctn`);
      return newDb;
    }
  };

  const deleteInventory = async (id) => {
    const { error } = await supabase.from('inventaires').delete().eq('id', id);
    if (!error) {
      setInventories(prev => prev.filter(i => i.id !== id));
      logJournal('Inventaire', 'Inventaire supprimé', id);
    }
  };

  // ==========================================
  // VENTES
  // ==========================================
  const addSale = async (saleData) => {
    try {
      // Garde-fou : jamais de vente sans produit
      if (!Array.isArray(saleData.products) || !saleData.products.some(p => Number(p.quantity) > 0)) {
        throw new Error('Une vente doit contenir au moins un produit.');
      }
      const isPaidNow = saleData.status === 'Payée' || saleData.status === 'Partielle';

      const { data: venteDb, error: venteErr } = await supabase
        .from('ventes')
        .insert([{
          numero_facture: saleData.number,
          date_vente: saleData.date,
          client_id: saleData.clientId,
          type_paiement: saleData.payment,
          statut: saleData.status,
          montant_paye: saleData.paid,
          montant_recu: Number(saleData.amountReceived) > 0 ? Number(saleData.amountReceived) : null,
          monnaie_rendue: Number(saleData.changeGiven) > 0 ? Number(saleData.changeGiven) : null,
          echeance: saleData.echeance,
          remise: Number(saleData.remiseRate) || 0,
          credit_days: saleData.creditDays ?? null,   // ⬅️ délai de crédit personnalisé
          user_name: profile?.name || 'Inconnu',
          stock_deduit: isPaidNow
        }])
        .select()
        .single();
      if (venteErr) throw venteErr;

      const lignes = saleData.products.map(p => ({
        vente_id: venteDb.id,
        produit_id: p.productId,
        lot_id: p.lot || null,
        quantite: p.quantity,
        prix_unitaire: p.price,
        tva: p.tva
      }));
      const { data: insertedLignes, error: lignesErr } = await supabase
        .from('lignes_vente').insert(lignes).select();
      if (lignesErr) throw lignesErr;

      if (isPaidNow) {
        await deductStockForLines(insertedLignes?.length ? insertedLignes : lignes);
        await reloadProducts();
      }

      await reloadSales();

      logJournal(
        'Vente',
        isPaidNow ? 'Vente créée' : 'Proforma créée',
        `${saleData.number} — ${saleData.client} (${isPaidNow ? 'encaissée' : 'en attente de paiement'}) par ${profile?.name || 'Inconnu'}`
      );
    } catch (err) {
      console.error('Erreur addSale:', err);
      throw err;
    }
  };

  const updateSale = async (id, saleData) => {
    const cashierName = profile?.name || 'Inconnu';
    try {
      const { data: currentSale, error: fetchErr } = await supabase
        .from('ventes')
        .select('*, lignes:lignes_vente(*)')
        .eq('id', id)
        .single();
      if (fetchErr) throw fetchErr;

      const alreadyDeducted = currentSale.stock_deduit === true;
      const willBePaid = saleData.status === 'Payée' || saleData.status === 'Partielle';
      const willBePending = saleData.status === 'En attente';
      const nextDeductedFlag = willBePaid ? true : (willBePending ? false : alreadyDeducted);

      let lignesForStock = currentSale.lignes;
      const canRewriteLines =
        !alreadyDeducted && Array.isArray(saleData.products) && saleData.products.length > 0;

      if (canRewriteLines) {
        const newLignes = saleData.products.map(p => ({
          vente_id: id,
          produit_id: p.productId,
          lot_id: p.lot || null,
          quantite: p.quantity,
          prix_unitaire: p.price,
          tva: p.tva
        }));

        const oldIds = (currentSale.lignes || []).map(l => l.id);
        const { data: inserted, error: insErr } = await supabase
          .from('lignes_vente')
          .insert(newLignes)
          .select();
        if (insErr) throw insErr;

        if (oldIds.length > 0) {
          const { error: delErr } = await supabase
            .from('lignes_vente')
            .delete()
            .in('id', oldIds);
          if (delErr) throw delErr;
        }
        lignesForStock = inserted;
      }

      // Garde-fou : une vente ne peut pas se retrouver sans produit
      if (!lignesForStock || lignesForStock.length === 0) {
        throw new Error('Une vente doit contenir au moins un produit.');
      }

      const headerUpdate = {
        type_paiement: saleData.payment,
        statut: saleData.status,
        montant_paye: saleData.paid,
        echeance: saleData.echeance,
        stock_deduit: nextDeductedFlag,
        credit_days: saleData.creditDays ?? null   // ⬅️ délai de crédit personnalisé
      };
      if (saleData.remiseRate !== undefined) headerUpdate.remise = Number(saleData.remiseRate) || 0;
      if (saleData.amountReceived !== undefined) {
        headerUpdate.montant_recu = Number(saleData.amountReceived) > 0 ? Number(saleData.amountReceived) : null;
        headerUpdate.monnaie_rendue = Number(saleData.changeGiven) > 0 ? Number(saleData.changeGiven) : null;
      }
      if (willBePaid) headerUpdate.user_name = cashierName;
      if (!alreadyDeducted && saleData.clientId) headerUpdate.client_id = saleData.clientId;
      if (!alreadyDeducted && saleData.date) headerUpdate.date_vente = saleData.date;

      const { error: venteErr } = await supabase
        .from('ventes')
        .update(headerUpdate)
        .eq('id', id);
      if (venteErr) throw venteErr;

      if (!alreadyDeducted && willBePaid) {
        await deductStockForLines(lignesForStock);
        await reloadProducts();
      } else if (alreadyDeducted && willBePending) {
        await restoreStockForLines(currentSale.lignes);
        await reloadProducts();
      }

      if (canRewriteLines) {
        await reloadSales();
      } else {
        setSales(prevSales =>
          prevSales.map(s => s.id === id ? {
            ...s,
            payment: saleData.payment,
            status: saleData.status,
            paid: saleData.paid,
            amountReceived: saleData.amountReceived ?? s.amountReceived,
            changeGiven: saleData.changeGiven ?? s.changeGiven,
            echeance: saleData.echeance,
            remiseRate: saleData.remiseRate ?? s.remiseRate,
            creditDays: saleData.creditDays ?? s.creditDays,
            userName: willBePaid ? cashierName : s.userName,
            stockDeduit: nextDeductedFlag
          } : s)
        );
      }

      logJournal(
        'Vente',
        willBePaid ? 'Paiement enregistré' : 'Vente modifiée',
        `${saleData.number} par ${cashierName}`
      );
    } catch (err) {
      console.error('Erreur updateSale:', err);
      throw err;
    }
  };

  const deleteSale = async (id) => {
    const { data: currentSale, error: fetchErr } = await supabase
      .from('ventes')
      .select('*, lignes:lignes_vente(*)')
      .eq('id', id)
      .single();
    if (fetchErr) throw fetchErr;

    const { error } = await supabase.from('ventes').delete().eq('id', id);
    if (error) throw error;

    if (currentSale?.stock_deduit) {
      await restoreStockForLines(currentSale.lignes);
      await reloadProducts();
    }

    setSales(prev => prev.filter(s => s.id !== id));
    logJournal('Vente', 'Vente supprimée', `${id} par ${profile?.name || 'Inconnu'}`);
  };

  // ==========================================
  // ACHATS
  // ==========================================
  const addPurchase = async (purchaseData) => {
    const { data: achatDb, error: achatErr } = await supabase
      .from('achats')
      .insert([{
        numero_facture: purchaseData.number,
        date_achat: purchaseData.date,
        fournisseur_id: purchaseData.supplierId,
        taux_tva: purchaseData.tvaRate,
        remise: purchaseData.remiseRate,
        statut: purchaseData.status,
        user_name: profile?.name || 'Inconnu'
      }])
      .select()
      .single();
    if (achatErr) {
      console.error(achatErr);
      throw achatErr;
    }

    // Achat sur une fiche liée (ex. 5 boîtes de 100) : le stock entre sur la fiche de base (500 pièces),
    // au prix unitaire de base, pour que le total de la ligne reste identique.
    const lignes = purchaseData.products.map(p => {
      const prod = rawProducts.find(x => x.id === p.productId);
      const f = prod?.baseId ? Math.max(1, Number(prod.facteur) || 1) : 1;
      return {
        achat_id: achatDb.id,
        produit_id: prod?.baseId || p.productId,
        quantite: p.quantity * f,
        prix_unitaire: f > 1 ? Math.round((p.price / f) * 100) / 100 : p.price,
        taux_tva: p.tva ?? purchaseData.tvaRate      // TVA propre à chaque ligne
      };
    });
    const { error: lignesErr } = await supabase.from('lignes_achat').insert(lignes);
    if (lignesErr) {
      console.error(lignesErr);
      throw lignesErr;
    }

    const { data: purDataUpdated } = await supabase
      .from('achats')
      .select('*, fournisseur:fournisseurs(nom), lignes:lignes_achat(*, produit:produits(nom))')
      .order('date_achat', { ascending: false });
    if (purDataUpdated) {
      setPurchases(purDataUpdated.map(p => ({
        id: p.id,
        number: p.numero_facture,
        date: p.date_achat,
        supplier: p.fournisseur?.nom,
        supplierId: p.fournisseur_id,
        tvaRate: p.taux_tva,
        remiseRate: p.remise,
        status: p.statut,
        userName: p.user_name,
        products: p.lignes.map(l => ({
          productId: l.produit_id,
          name: l.produit?.nom,
          quantity: l.quantite,
          price: l.prix_unitaire,
            tva: l.taux_tva ?? p.taux_tva,
          expiry: l.date_expiration
        }))
      })));
    }

    const { data: prodData } = await supabase.from('produits').select('id, stock').range(0, 4999);
    if (prodData) {
      setProducts(prev => prev.map(p => {
        const updated = prodData.find(n => n.id === p.id);
        return updated ? { ...p, stock: updated.stock } : p;
      }));
    }

    logJournal(
      'Achat',
      'Achat enregistré',
      `${purchaseData.number} — ${purchaseData.supplier} par ${profile?.name || 'Inconnu'}`
    );
  };

  const deletePurchase = async (id) => {
    const { error } = await supabase.from('achats').delete().eq('id', id);
    if (error) throw error;
    setPurchases(prev => prev.filter(p => p.id !== id));
    logJournal('Achat', 'Achat supprimé', `${id} par ${profile?.name || 'Inconnu'}`);
  };

  // ==========================================
  // PROVIDER
  // ==========================================
  return (
    <DataContext.Provider value={{
      products, clients, suppliers, sales, purchases, journal,
      locations, settings, loading, inventories,
      addProduct, updateProduct, updateProductTva, deleteProduct,
      addClient, updateClient, deleteClient,
      addSupplier, updateSupplier, deleteSupplier, updateProductPrices, addProductsBulk,
      addLocation, updateLocation, deleteLocation,
      addLot, updateLot, deleteLot,
      addSale, updateSale, deleteSale,
      addPurchase, deletePurchase,
      addInventory, deleteInventory,
      logJournal,
      setProducts, setClients, setSuppliers, setSales, setPurchases, setJournal,
      setSettings, updateSettings
    }}>
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);