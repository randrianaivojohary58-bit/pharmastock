import { useMemo, useState } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { formatMoney } from '../../utils/format';
import { formatEmplacement } from '../../utils/emplacement';
import { getPromoInfo } from '../../utils/productDisplay';

// Prix disponibles pour l'export
const PRICE_OPTIONS = [
  { id: 'price', label: 'Prix vente (détail)', get: (p) => p.price || 0 },
  { id: 'priceGrossiste', label: 'Prix grossiste', get: (p) => p.priceGrossiste || p.price || 0 },
  { id: 'priceRevendeur', label: 'Prix revendeur', get: (p) => p.priceRevendeur || p.price || 0 },
  { id: 'buyPrice', label: 'Prix achat', get: (p) => p.buyPrice || 0 }
];

export default function ExportCatalogueModal({ isOpen, onClose }) {
  const { products, settings } = useData();
  const [priceKey, setPriceKey] = useState('price');
  const [withEmplacement, setWithEmplacement] = useState(false);
  const [withType, setWithType] = useState(false);
  const [withPromo, setWithPromo] = useState(false);
  const [onlyPromo, setOnlyPromo] = useState(false);
  const [search, setSearch] = useState('');

  const company = settings?.company || {};

  // Liste filtrée + triée
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter(p => {
        const matchSearch = !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
        if (!matchSearch) return false;
        if (onlyPromo) {
          const promo = getPromoInfo(p);
          if (!promo) return false;
        }
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base', numeric: true }));
  }, [products, search, onlyPromo]);

  const priceOpt = PRICE_OPTIONS.find(o => o.id === priceKey) || PRICE_OPTIONS[0];
  const showPromoColumn = withPromo || onlyPromo;

  // Nombre de produits en promo (pour info dans l'UI)
  const promoCount = useMemo(
    () => products.filter(p => !!getPromoInfo(p)).length,
    [products]
  );

  // Génère le HTML autonome puis l'imprime
  const handleExport = () => {
    const rows = filtered.map(p => {
      const promo = getPromoInfo(p);
      const promoCell = showPromoColumn
        ? `<td class="promo">${
            promo
              ? `<span class="promo-badge">-${promo.max}%</span>${promo.count > 1 ? `<span class="promo-count"> (${promo.count} lots)</span>` : ''}`
              : '—'
          }</td>`
        : '';
      return `
        <tr>
          <td class="code">${escapeHtml(p.id)}</td>
          <td class="name">${escapeHtml(p.name)}</td>
          ${withType ? `<td class="type">${escapeHtml(p.type || '')}</td>` : ''}
          ${withEmplacement ? `<td class="loc">${escapeHtml(formatEmplacement(p) || '')}</td>` : ''}
          ${promoCell}
          <td class="price">${formatMoney(priceOpt.get(p))}</td>
        </tr>
      `;
    }).join('');

    const totalCols =
      3 +
      (withType ? 1 : 0) +
      (withEmplacement ? 1 : 0) +
      (showPromoColumn ? 1 : 0);

    const head = `
      <tr>
        <th style="width:20%">Code</th>
        <th>Désignation</th>
        ${withType ? '<th style="width:14%">Type</th>' : ''}
        ${withEmplacement ? '<th style="width:18%">Emplacement</th>' : ''}
        ${showPromoColumn ? '<th style="width:10%" class="center">Promo</th>' : ''}
        <th style="width:16%" class="right">${escapeHtml(priceOpt.label)}</th>
      </tr>
    `;

    const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    const logoUrl = new URL('/logo.png', window.location.origin).href;
    const docTitle = onlyPromo ? 'CATALOGUE PROMOTIONS' : 'CATALOGUE PRODUITS';

    const html = `
      <!DOCTYPE html>
      <html lang="fr">
        <head>
          <meta charset="utf-8" />
          <title>${docTitle}</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            @page { size: A4; margin: 15mm; }
            body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #111; }
            header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #059669; padding-bottom: 10px; margin-bottom: 14px; gap: 12px; }
            .brand { display: flex; align-items: center; gap: 10px; }
            .brand img { width: 52px; height: 52px; object-fit: contain; }
            .brand .logo-fallback {
              width: 52px; height: 52px; border-radius: 10px;
              background: #059669; color: #fff;
              display: none; align-items: center; justify-content: center;
              font-size: 26px; font-weight: bold; font-family: 'Segoe UI', Arial, sans-serif;
            }
            header h1 { font-size: 18px; color: #065f46; letter-spacing: 1px; }
            header .sub { color: #6b7280; font-size: 10px; margin-top: 2px; }
            header .meta { text-align: right; font-size: 10px; color: #374151; white-space: nowrap; }
            header .meta strong { color: ${onlyPromo ? '#c2410c' : '#065f46'}; font-size: 12px; }
            .count { margin: 6px 0 10px; font-size: 10px; color: #6b7280; }
            table { width: 100%; border-collapse: collapse; }
            thead { background: ${onlyPromo ? '#c2410c' : '#065f46'}; color: #fff; }
            th, td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; text-align: left; vertical-align: top; }
            th { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
            tbody tr:nth-child(even) { background: ${onlyPromo ? '#fff7ed' : '#f0fdf4'}; }
            .code { font-family: 'Courier New', monospace; color: #065f46; font-weight: bold; white-space: nowrap; }
            .name { font-weight: 600; color: #111; }
            .type { color: #4b5563; }
            .loc { color: #0369a1; font-size: 10px; }
            .promo { text-align: center; }
            .promo-badge {
              display: inline-block;
              padding: 2px 6px;
              border-radius: 999px;
              background: #ea580c;
              color: #fff;
              font-weight: bold;
              font-size: 10px;
            }
            .promo-count { font-size: 9px; color: #9a3412; margin-left: 2px; }
            .price { text-align: right; font-weight: bold; color: #047857; white-space: nowrap; }
            .center { text-align: center; }
            .right { text-align: right; }
            footer { margin-top: 14px; padding-top: 6px; border-top: 1px dashed #9ca3af; text-align: center; font-size: 9px; color: #6b7280; }
            @media print {
              body { font-size: 10.5px; }
              thead { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              tbody tr:nth-child(even) { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              footer { position: fixed; bottom: 0; left: 0; right: 0; }
            }
          </style>
        </head>
        <body>
          <header>
            <div class="brand">
              <img
                src="${logoUrl}"
                alt="Logo"
                onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
              />
              <div class="logo-fallback">℞</div>
              <div>
                <h1>${escapeHtml(company.name || 'CATALOGUE')}</h1>
                ${company.address ? `<div class="sub">${escapeHtml(company.address)}</div>` : ''}
                ${company.phone ? `<div class="sub">Tél : ${escapeHtml(company.phone)}</div>` : ''}
              </div>
            </div>
            <div class="meta">
              <strong>${docTitle}</strong><br/>
              ${escapeHtml(today)}<br/>
              ${filtered.length} produit(s)
            </div>
          </header>

          <div class="count">
            ${priceKey !== 'price' ? `Prix affiché : ${escapeHtml(priceOpt.label)}` : ''}
            ${search ? ` — Filtre : « ${escapeHtml(search)} »` : ''}
            ${onlyPromo ? ' — Produits en promotion uniquement' : ''}
          </div>

          <table>
            <thead>${head}</thead>
            <tbody>${rows || `<tr><td colspan="${totalCols}" style="text-align:center;padding:20px;color:#9ca3af">Aucun produit</td></tr>`}</tbody>
          </table>

          <footer>
            ${escapeHtml(company.name || '')} — NIF ${escapeHtml(company.nif || '—')} — STAT ${escapeHtml(company.stat || '—')}
          </footer>
        </body>
      </html>
    `;

    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) {
      alert("Veuillez autoriser les pop-ups pour générer le PDF.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();

    const triggerPrint = () => setTimeout(() => win.print(), 200);
    const logo = win.document.querySelector('header img');
    if (logo) {
      if (logo.complete && logo.naturalWidth > 0) {
        triggerPrint();
      } else {
        let done = false;
        const once = () => { if (!done) { done = true; triggerPrint(); } };
        logo.addEventListener('load', once);
        logo.addEventListener('error', once);
        setTimeout(once, 1500);
      }
    } else {
      triggerPrint();
    }
  };

  return (
    <Modal
      isOpen={isOpen} onClose={onClose}
      title="Exporter le catalogue en PDF"
      label="EXPORT" maxWidth="max-w-2xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button onClick={handleExport} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700">
            Générer le PDF
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">

        {/* Bandeau récapitulatif */}
        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📄</span>
            <div>
              <p className="font-bold text-emerald-800">Catalogue produits en PDF</p>
              <p className="text-[11px] text-emerald-600">
                {filtered.length} produit(s) sélectionné(s) · {promoCount} en promotion
              </p>
            </div>
          </div>
          <span className="text-[10px] text-emerald-700 bg-white border border-emerald-200 rounded-full px-2 py-1">
            Format A4
          </span>
        </div>

        {/* Deux colonnes : gauche = prix + recherche / droite = options */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* Colonne gauche */}
          <div className="space-y-3">
            <div>
              <label className="block font-medium mb-1.5">Prix à afficher *</label>
              <select
                value={priceKey}
                onChange={(e) => setPriceKey(e.target.value)}
                className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs"
              >
                {PRICE_OPTIONS.map(o => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1.5">Recherche (facultatif)</label>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrer par nom ou code..."
                className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs"
              />
              <p className="mt-1 text-[10px] text-gray-500">
                {filtered.length} produit(s) dans le PDF
              </p>
            </div>
          </div>

          {/* Colonne droite : options */}
          <div className="space-y-2">
            <p className="font-medium text-[11px] text-gray-700">Colonnes à inclure</p>

            <label className="flex items-center gap-2 cursor-pointer bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-100">
              <input
                type="checkbox"
                checked={withType}
                onChange={(e) => setWithType(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Type de produit</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 hover:bg-gray-100">
              <input
                type="checkbox"
                checked={withEmplacement}
                onChange={(e) => setWithEmplacement(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Emplacement</span>
            </label>

            <label className={`flex items-center gap-2 cursor-pointer bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 ${onlyPromo ? 'opacity-70' : 'hover:bg-orange-100'}`}>
              <input
                type="checkbox"
                checked={showPromoColumn}
                onChange={(e) => setWithPromo(e.target.checked)}
                disabled={onlyPromo}
                className="w-4 h-4 accent-orange-600"
              />
              <span className="flex-1">Taux de promotion</span>
              {onlyPromo && (
                <span className="text-[10px] text-orange-600 font-semibold">auto</span>
              )}
            </label>
          </div>
        </div>

        {/* Filtre promo — pleine largeur */}
        <div className="rounded-xl border-2 border-orange-200 bg-orange-50/70 p-3 space-y-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyPromo}
              onChange={(e) => setOnlyPromo(e.target.checked)}
              className="w-4 h-4 accent-orange-600"
            />
            <span className="font-bold text-orange-900 text-xs">
              Uniquement les produits en promotion
            </span>
            <span className="ml-auto text-[10px] font-semibold text-orange-700 bg-white border border-orange-200 rounded-full px-2 py-0.5">
              {promoCount} produit(s)
            </span>
          </label>
          <p className="text-[10px] text-orange-700 pl-6">
            Ne garde que les produits ayant au moins un lot avec un taux de promo.
          </p>
        </div>

        {/* Note finale */}
        <div className="rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2 text-[11px] text-emerald-800 leading-relaxed">
          Le PDF ne contient que <strong>Code</strong>, <strong>Nom</strong> et le <strong>prix choisi</strong> (+ options cochées).
          Dans la boîte d'impression, choisissez <strong>« Enregistrer au format PDF »</strong>.
        </div>
      </div>
    </Modal>
  );
}

// Échappe le HTML pour éviter toute injection
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}