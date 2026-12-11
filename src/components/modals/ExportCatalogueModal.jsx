import { useMemo, useState } from 'react';
import Modal from './Modal';
import { useData } from '../../context/DataContext';
import { formatMoney } from '../../utils/format';
import { formatEmplacement } from '../../utils/emplacement';
import { getPromoInfo } from '../../utils/productDisplay';
import { getPriceForTier } from '../../utils/pricing';
import { Download, Printer, Loader2 } from 'lucide-react';

// ⚡ Calcule le stock réel d'un produit depuis ses lots
const getStock = (p) => {
  if (!p) return 0;
  if (Array.isArray(p.lots) && p.lots.length > 0) {
    return p.lots.reduce((sum, lot) => sum + (Number(lot.stock) || 0), 0);
  }
  return Number(p.stock) || 0;
};

// Prix disponibles pour l'export
const PRICE_OPTIONS = [
  { id: 'revendeur',      label: 'Prix revendeur',          get: (p) => getPriceForTier(p, 'revendeur') },
  { id: 'somava',         label: 'Somava',                   get: (p) => Number(p.priceSomava) || Math.round((Number(p.priceRevendeur) || 0) * 1.10) },
  { id: 'discount5',      label: 'mahasoa vaovao',           get: (p) => getPriceForTier(p, 'discount5') },
  { id: 'discount10',     label: 'salfa vohemar',            get: (p) => getPriceForTier(p, 'discount10') },
  { id: 'retail',         label: 'Prix de vente (détail)',   get: (p) => getPriceForTier(p, 'retail') },
  { id: 'priceGrossiste', label: 'Prix grossiste',           get: (p) => p.priceGrossiste || p.price || 0 },
  { id: 'buyPrice',       label: 'Prix achat',               get: (p) => p.buyPrice || 0 }
];

const STOCK_FILTERS = [
  { id: 'all',    label: 'Tous les produits' },
  { id: 'stock',  label: 'En stock uniquement (> 0)' },
  { id: 'zero',   label: 'Rupture de stock (= 0)' }
];

export default function ExportCatalogueModal({ isOpen, onClose }) {
  const { products, settings } = useData();
  const [selectedPrices, setSelectedPrices] = useState(['retail']);
  const [filterKey, setFilterKey] = useState('retail');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [withEmplacement, setWithEmplacement] = useState(false);
  const [withType, setWithType] = useState(false);
  const [withPromo, setWithPromo] = useState(false);
  // ⚡ Colonne Stock cochée par défaut
  const [withStock, setWithStock] = useState(true);
  const [onlyPromo, setOnlyPromo] = useState(false);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [downloading, setDownloading] = useState(false);

  const company = settings?.company || {};

  const filterOpt = PRICE_OPTIONS.find(o => o.id === filterKey) || PRICE_OPTIONS[0];
  const minValue = minPrice === '' ? null : Number(minPrice);
  const maxValue = maxPrice === '' ? null : Number(maxPrice);
  const hasPriceFilter = minValue !== null || maxValue !== null;

  const togglePrice = (id) =>
    setSelectedPrices(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter(p => {
        // ⚡ Utilise getStock(p) au lieu de p.stock
        const stock = getStock(p);
        if (stockFilter === 'stock' && stock <= 0) return false;
        if (stockFilter === 'zero' && stock > 0) return false;

        const matchSearch = !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
        if (!matchSearch) return false;

        if (hasPriceFilter) {
          const value = filterOpt.get(p);
          if (minValue !== null && value < minValue) return false;
          if (maxValue !== null && value > maxValue) return false;
        }

        if (onlyPromo) {
          const promo = getPromoInfo(p);
          if (!promo) return false;
        }
        return true;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base', numeric: true }));
  }, [products, search, onlyPromo, hasPriceFilter, filterOpt, minValue, maxValue, stockFilter]);

  const priceCols = PRICE_OPTIONS.filter(o => selectedPrices.includes(o.id));
  const showPromoColumn = withPromo || onlyPromo;

  const promoCount = useMemo(
    () => products.filter(p => !!getPromoInfo(p)).length,
    [products]
  );

  // ⚡ Statistiques stock avec getStock
  const stockStats = useMemo(() => {
    let inStock = 0, outStock = 0;
    for (const p of products) {
      const s = getStock(p);
      if (s > 0) inStock++;
      else outStock++;
    }
    return { inStock, outStock };
  }, [products]);

  const docTitle = useMemo(() => {
    if (onlyPromo) return 'CATALOGUE PROMOTIONS';
    if (stockFilter === 'stock') return 'PRODUITS EN STOCK';
    if (stockFilter === 'zero') return 'PRODUITS EN RUPTURE DE STOCK';
    return 'CATALOGUE PRODUITS';
  }, [onlyPromo, stockFilter]);

  // ⚡ Télécharge directement le PDF dans le PC (sans boîte d'impression)
  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const [{ jsPDF }, autoTableModule] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable')
      ]);
      const autoTable = autoTableModule.default;

      const headerColor = onlyPromo ? '#c2410c' : (stockFilter === 'zero' ? '#dc2626' : '#065f46');
      const evenColor = onlyPromo ? '#fff7ed' : (stockFilter === 'zero' ? '#fef2f2' : '#f0fdf4');

      const columns = [
        { header: 'Code', dataKey: 'code' },
        { header: 'Désignation', dataKey: 'name' },
        ...(withType ? [{ header: 'Type', dataKey: 'type' }] : []),
        ...(withEmplacement ? [{ header: 'Emplacement', dataKey: 'loc' }] : []),
        ...(withStock ? [{ header: 'Stock', dataKey: 'stock' }] : []),
        ...(showPromoColumn ? [{ header: 'Promo', dataKey: 'promo' }] : []),
        ...priceCols.map(o => ({ header: o.label, dataKey: `price_${o.id}` }))
      ];

      const body = filtered.map(p => {
        const promo = getPromoInfo(p);
        const row = {
          code: pdfText(p.id),
          name: pdfText(p.name),
          type: pdfText(p.type || ''),
          loc: pdfText(formatEmplacement(p) || ''),
          stock: String(getStock(p)),
          promo: promo ? `-${promo.max}%${promo.count > 1 ? ` (${promo.count} lots)` : ''}` : '-'
        };
        priceCols.forEach(o => { row[`price_${o.id}`] = pdfText(formatMoney(o.get(p))); });
        return row;
      });

      const doc = new jsPDF({
        orientation: columns.length > 6 ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const M = 14;

      // ----- En-tête (page 1) -----
      const logo = await loadImageForPdf(new URL('/logo.png', window.location.origin).href);
      let textX = M;
      if (logo) {
        const size = 15;
        const ratio = logo.w / logo.h || 1;
        const w = ratio >= 1 ? size : size * ratio;
        const h = ratio >= 1 ? size / ratio : size;
        doc.addImage(logo.data, 'PNG', M, 10, w, h);
        textX = M + size + 4;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(headerColor);
      doc.text(pdfText(company.name || 'CATALOGUE'), textX, 15);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor('#6b7280');
      let subY = 20;
      if (company.address) { doc.text(pdfText(company.address), textX, subY); subY += 4; }
      if (company.phone) { doc.text(pdfText(`Tél : ${company.phone}`), textX, subY); }

      const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(headerColor);
      doc.text(docTitle, pageW - M, 14, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor('#374151');
      doc.text(pdfText(today), pageW - M, 19, { align: 'right' });
      doc.text(`${filtered.length} produit(s)`, pageW - M, 23.5, { align: 'right' });

      doc.setDrawColor(headerColor);
      doc.setLineWidth(0.6);
      doc.line(M, 29, pageW - M, 29);

      const notes = [];
      if (stockFilter === 'stock') notes.push('Produits avec stock > 0 uniquement');
      if (stockFilter === 'zero') notes.push('Produits en rupture (stock = 0) uniquement');
      if (hasPriceFilter) {
        notes.push(
          `Filtre ${filterOpt.label} : ${minValue !== null ? `min ${formatMoney(minValue)}` : ''}${minValue !== null && maxValue !== null ? ' - ' : ''}${maxValue !== null ? `max ${formatMoney(maxValue)}` : ''}`
        );
      }
      if (search) notes.push(`Recherche : « ${search} »`);
      if (onlyPromo) notes.push('Produits en promotion uniquement');
      if (notes.length) {
        doc.setFontSize(8);
        doc.setTextColor('#6b7280');
        doc.text(pdfText(notes.join('  |  ')), M, 34);
      }

      // ----- Tableau -----
      autoTable(doc, {
        columns,
        body,
        startY: notes.length ? 38 : 34,
        margin: { top: 14, left: M, right: M, bottom: 16 },
        theme: 'striped',
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2, valign: 'middle', overflow: 'linebreak' },
        headStyles: { fillColor: headerColor, textColor: '#ffffff', fontStyle: 'bold' },
        alternateRowStyles: { fillColor: evenColor },
        columnStyles: {
          code: { cellWidth: 'wrap', fontStyle: 'bold', textColor: headerColor },
          name: { fontStyle: 'bold' },
          loc: { textColor: '#0369a1', fontSize: 8 },
          stock: { cellWidth: 'wrap' },
          promo: { cellWidth: 'wrap' }
        },
        didParseCell: (d) => {
          const key = String(d.column.dataKey);
          if (key === 'stock' || key === 'promo') d.cell.styles.halign = 'center';
          if (key.startsWith('price_')) {
            d.cell.styles.halign = 'right';
            d.cell.styles.cellWidth = 'wrap';
            if (d.section === 'body') { d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = '#047857'; }
          }
          if (d.section === 'body' && key === 'stock') {
            const n = Number(d.cell.raw);
            d.cell.styles.fontStyle = 'bold';
            d.cell.styles.textColor = n <= 0 ? '#dc2626' : n < 10 ? '#ea580c' : '#047857';
          }
          if (d.section === 'body' && key === 'promo' && d.cell.raw !== '-') {
            d.cell.styles.textColor = '#c2410c';
            d.cell.styles.fontStyle = 'bold';
          }
        }
      });

      // ----- Pied de page + numéros de page -----
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor('#6b7280');
        doc.setDrawColor('#9ca3af');
        doc.setLineWidth(0.2);
        doc.line(M, pageH - 11, pageW - M, pageH - 11);
        doc.text(
          pdfText(`${company.name || ''} - NIF ${company.nif || '-'} - STAT ${company.stat || '-'}`),
          pageW / 2, pageH - 7, { align: 'center' }
        );
        doc.text(`Page ${i}/${pages}`, pageW - M, pageH - 7, { align: 'right' });
      }

      const slug = docTitle.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      doc.save(`${slug}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('Erreur export PDF:', err);
      alert("Impossible de générer le PDF : " + (err?.message || 'erreur inconnue') +
        "\n(Vérifiez que « jspdf » et « jspdf-autotable » sont installés : npm i jspdf jspdf-autotable)");
    } finally {
      setDownloading(false);
    }
  };

  const handleExport = () => {
    const rows = filtered.map(p => {
      const promo = getPromoInfo(p);
      // ⚡ Utilise getStock(p) pour la quantité
      const stock = getStock(p);
      const promoCell = showPromoColumn
        ? `<td class="promo">${
            promo
              ? `<span class="promo-badge">-${promo.max}%</span>${promo.count > 1 ? `<span class="promo-count"> (${promo.count} lots)</span>` : ''}`
              : '—'
          }</td>`
        : '';
      const stockCell = withStock
        ? `<td class="stock ${stock <= 0 ? 'stock-zero' : stock < 10 ? 'stock-low' : 'stock-ok'}">${stock}</td>`
        : '';
      return `
        <tr>
          <td class="code">${escapeHtml(p.id)}</td>
          <td class="name">${escapeHtml(p.name)}</td>
          ${withType ? `<td class="type">${escapeHtml(p.type || '')}</td>` : ''}
          ${withEmplacement ? `<td class="loc">${escapeHtml(formatEmplacement(p) || '')}</td>` : ''}
          ${stockCell}
          ${promoCell}
          ${priceCols.map(o => `<td class="price">${formatMoney(o.get(p))}</td>`).join('')}
        </tr>
      `;
    }).join('');

    const totalCols =
      2 + priceCols.length +
      (withType ? 1 : 0) +
      (withEmplacement ? 1 : 0) +
      (withStock ? 1 : 0) +
      (showPromoColumn ? 1 : 0);

    const head = `
      <tr>
        <th style="width:18%">Code</th>
        <th>Désignation</th>
        ${withType ? '<th style="width:14%">Type</th>' : ''}
        ${withEmplacement ? '<th style="width:18%">Emplacement</th>' : ''}
        ${withStock ? '<th style="width:8%" class="center">Stock</th>' : ''}
        ${showPromoColumn ? '<th style="width:10%" class="center">Promo</th>' : ''}
        ${priceCols.map(o => `<th class="right">${escapeHtml(o.label)}</th>`).join('')}
      </tr>
    `;

    const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    const logoUrl = new URL('/logo.png', window.location.origin).href;
    const headerColor = onlyPromo ? '#c2410c' : (stockFilter === 'zero' ? '#dc2626' : '#065f46');
    const evenColor = onlyPromo ? '#fff7ed' : (stockFilter === 'zero' ? '#fef2f2' : '#f0fdf4');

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
            header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${headerColor}; padding-bottom: 10px; margin-bottom: 14px; gap: 12px; }
            .brand { display: flex; align-items: center; gap: 10px; }
            .brand img { width: 52px; height: 52px; object-fit: contain; }
            .brand .logo-fallback {
              width: 52px; height: 52px; border-radius: 10px;
              background: ${headerColor}; color: #fff;
              display: none; align-items: center; justify-content: center;
              font-size: 26px; font-weight: bold;
            }
            header h1 { font-size: 18px; color: ${headerColor}; letter-spacing: 1px; }
            header .sub { color: #6b7280; font-size: 10px; margin-top: 2px; }
            header .meta { text-align: right; font-size: 10px; color: #374151; white-space: nowrap; }
            header .meta strong { color: ${headerColor}; font-size: 12px; }
            .count { margin: 6px 0 10px; font-size: 10px; color: #6b7280; }
            table { width: 100%; border-collapse: collapse; }
            thead { background: ${headerColor}; color: #fff; }
            th, td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; text-align: left; vertical-align: top; }
            th { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
            tbody tr:nth-child(even) { background: ${evenColor}; }
            .code { font-family: 'Courier New', monospace; color: ${headerColor}; font-weight: bold; white-space: nowrap; }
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
            .stock { text-align: center; font-weight: bold; white-space: nowrap; }
            .stock-ok { color: #047857; }
            .stock-low { color: #ea580c; }
            .stock-zero { color: #dc2626; }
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
            ${stockFilter === 'stock' ? '— Produits avec stock > 0 uniquement' : ''}
            ${stockFilter === 'zero' ? '— Produits en rupture (stock = 0) uniquement' : ''}
            ${hasPriceFilter ? ` — Filtre ${escapeHtml(filterOpt.label)} : ${minValue !== null ? `min ${formatMoney(minValue)}` : ''}${minValue !== null && maxValue !== null ? ' — ' : ''}${maxValue !== null ? `max ${formatMoney(maxValue)}` : ''}` : ''}
            ${search ? ` — Recherche : « ${escapeHtml(search)} »` : ''}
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
      label="EXPORT" maxWidth="max-w-3xl"
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 border border-gray-200 rounded-lg text-xs">Annuler</button>
          <button
            onClick={handleExport}
            disabled={priceCols.length === 0 || downloading}
            title="Ouvre la boîte d'impression (aperçu, imprimer ou enregistrer en PDF)"
            className="px-4 py-2 border border-emerald-300 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Imprimer / Aperçu
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={priceCols.length === 0 || filtered.length === 0 || downloading}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            {downloading
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Création du PDF...</>
              : <><Download className="w-3.5 h-3.5" /> Télécharger le PDF</>}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">

        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📄</span>
            <div>
              <p className="font-bold text-emerald-800">{docTitle}</p>
              <p className="text-[11px] text-emerald-600">
                {filtered.length} produit(s) sélectionné(s) · {promoCount} en promotion
              </p>
            </div>
          </div>
          <span className="text-[10px] text-emerald-700 bg-white border border-emerald-200 rounded-full px-2 py-1">
            Format A4
          </span>
        </div>

        <div className="rounded-xl border-2 border-sky-200 bg-sky-50/60 p-3 space-y-2">
          <p className="font-bold text-sky-900 text-xs">Filtrer par stock</p>
          <div className="flex flex-wrap gap-2">
            {STOCK_FILTERS.map(opt => {
              const checked = stockFilter === opt.id;
              const count = opt.id === 'stock' ? stockStats.inStock
                : opt.id === 'zero' ? stockStats.outStock
                : products.length;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStockFilter(opt.id)}
                  className={`px-3 py-2 rounded-lg border text-[11px] font-semibold flex items-center gap-2 ${
                    checked
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-sky-800 border-sky-200 hover:bg-sky-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    checked ? 'bg-white/25 text-white' : 'bg-sky-100 text-sky-800'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-sky-700">
            {stockFilter === 'stock' && `Exporte uniquement les ${stockStats.inStock} produits ayant du stock.`}
            {stockFilter === 'zero' && `Exporte uniquement les ${stockStats.outStock} produits en rupture de stock.`}
            {stockFilter === 'all' && `Exporte les ${products.length} produits, avec ou sans stock.`}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div>
              <label className="block font-medium mb-1.5">Prix à afficher * <span className="font-normal text-gray-400">(un ou plusieurs)</span></label>
              <div className="grid grid-cols-2 gap-1.5">
                {PRICE_OPTIONS.map(o => {
                  const checked = selectedPrices.includes(o.id);
                  const isDiscount = o.id === 'somava' || o.id === 'discount5' || o.id === 'discount10';
                  return (
                    <label
                      key={o.id}
                      className={`flex items-center gap-2 cursor-pointer border rounded-lg px-2 py-1.5 text-[11px] ${
                        checked
                          ? isDiscount ? 'bg-orange-50 border-orange-300 text-orange-800' : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePrice(o.id)}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span className="font-semibold">{o.label}</span>
                    </label>
                  );
                })}
              </div>
              {priceCols.length === 0 && (
                <p className="mt-1 text-[10px] text-red-600 font-semibold">Choisissez au moins un prix.</p>
              )}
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

          <div className="space-y-2">
            <p className="font-medium text-[11px] text-gray-700">Colonnes à inclure</p>

            <label className="flex items-center gap-2 cursor-pointer bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 hover:bg-sky-100">
              <input
                type="checkbox"
                checked={withStock}
                onChange={(e) => setWithStock(e.target.checked)}
                className="w-4 h-4 accent-sky-600"
              />
              <span className="font-semibold text-sky-900">Quantité en stock</span>
              <span className="ml-auto text-[10px] font-semibold text-sky-700 bg-white border border-sky-200 rounded-full px-2 py-0.5">
                Recommandé
              </span>
            </label>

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

        <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
          <p className="font-bold text-emerald-900 text-xs">Filtrer par prix</p>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-gray-600 mb-1">Prix concerné</label>
              <select
                value={filterKey}
                onChange={(e) => setFilterKey(e.target.value)}
                className="w-full h-10 px-2 border border-gray-200 rounded-lg text-xs bg-white"
              >
                {PRICE_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-1">Minimum (Ar)</label>
              <input
                type="number" min={0} value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="ex. 10 000"
                className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-gray-600 mb-1">Maximum (Ar)</label>
              <input
                type="number" min={0} value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="ex. 20 000"
                className="w-full h-10 px-3 border border-gray-200 rounded-lg text-xs bg-white"
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-[10px] text-emerald-800">
            <span>{hasPriceFilter ? `Seuls les produits dont « ${filterOpt.label} » est dans cette fourchette sont gardés.` : 'Laissez vide pour ne pas filtrer.'}</span>
            {hasPriceFilter && (
              <button type="button" onClick={() => { setMinPrice(''); setMaxPrice(''); }} className="font-semibold underline">
                Effacer le filtre
              </button>
            )}
          </div>
        </div>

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

        <div className="rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2 text-[11px] text-emerald-800 leading-relaxed">
          Le PDF contient <strong>Code</strong>, <strong>Nom</strong>, le <strong>Stock</strong> (si coché) et les <strong>prix cochés</strong>.
          <strong>« Télécharger le PDF »</strong> enregistre directement le fichier sur votre ordinateur ; <strong>« Imprimer / Aperçu »</strong> ouvre la boîte d'impression.
        </div>
      </div>
    </Modal>
  );
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Les espaces insécables (séparateurs de milliers) s'affichent mal dans un PDF jsPDF : on les remplace
function pdfText(str) {
  return String(str ?? '').replace(/[\u202f\u00a0]/g, ' ');
}

// Charge le logo en base64 pour l'insérer dans le PDF (null si introuvable)
function loadImageForPdf(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        resolve({ data: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}