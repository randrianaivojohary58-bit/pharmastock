import { useRef } from 'react';
import Modal from './Modal';
import { formatMoney } from '../../utils/format';
import { formatDate } from '../../utils/dates';
import { useData } from '../../context/DataContext';
import { isOverdue } from '../../utils/salesStats';

// Code-barres CSS pur (identique à celui d'InvoiceModal)
const Barcode = ({ value = '', height = 36 }) => {
  const text = String(value);
  const bars = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bars.push(code % 2 === 0 ? 1 : 2);
    bars.push((code >> 1) % 2 === 0 ? 2 : 1);
    bars.push((code >> 2) % 2 === 0 ? 1 : 2);
    bars.push((code >> 3) % 2 === 0 ? 2 : 1);
  }
  const pattern = [2, 1, 2, ...bars, 2, 1, 2];

  return (
    <div className="inline-flex flex-col items-center gap-0.5">
      <div className="flex items-end bg-white" style={{ height }}>
        {pattern.map((w, i) => (
          <div
            key={i}
            style={{
              width: `${w * 1.6}px`,
              height: '100%',
              backgroundColor: i % 2 === 0 ? '#000' : '#fff'
            }}
          />
        ))}
      </div>
      <span style={{ fontSize: '10px', fontFamily: 'monospace', letterSpacing: '1px' }}>{text}</span>
    </div>
  );
};

// ⚡ Heure de la vente (HH:mm), issue de la date/heure de création
const saleTime = (sale) => {
  if (!sale?.createdAt) return '';
  const d = new Date(sale.createdAt);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

export default function TicketModal({ isOpen, onClose, sale }) {
  const { settings, products: catalog } = useData();
  const printRef = useRef(null);

  if (!sale) return null;

  // Sécurisation des données
  const company = settings?.company || {};
  const products = sale.products || [];
  const paid = Number(sale.paid) || 0;

  const subtotal = products.reduce(
    (s, p) => s + (Number(p.quantity) || 0) * (Number(p.price) || 0),
    0
  );
  const totalTTCBrut = products.reduce(
    (s, p) =>
      s +
      (Number(p.quantity) || 0) *
        (Number(p.price) || 0) *
        (1 + (Number(p.tva) || 0) / 100),
    0
  );
  const remiseRate = Math.min(Math.max(Number(sale.remiseRate) || 0, 0), 100);
  const remiseAmount = subtotal * remiseRate / 100;
  const totalTTC = totalTTCBrut * (1 - remiseRate / 100);
  const tvaAmount = totalTTC - (subtotal - remiseAmount);
  const rest = totalTTC - paid;
  const cartons = products.reduce((s, p) => s + (Number(p.quantity) || 0), 0);

  // Espèces : argent remis par le client et monnaie rendue (saisis à la caisse)
  const received = Number(sale.amountReceived) || 0;
  const change = Number(sale.changeGiven) || 0;
  const showCash = sale.payment === 'Espèces' && received > 0;

  // ---- Type de document ----
  const isProforma = !!sale.isProforma || sale.status === 'En attente';
  const hasRest = !isProforma && rest > 0.5;
  const isCredit = hasRest && sale.payment === 'Crédit';
  const late = isOverdue(sale);

  let statusLabel = 'PAYÉ';
  if (isProforma) statusLabel = 'PROFORMA · NON PAYÉ';
  else if (isCredit && paid <= 0) statusLabel = 'VENTE À CRÉDIT';
  else if (hasRest) statusLabel = 'PAIEMENT PARTIEL';

  // Numéro de lot lisible + date de péremption
  const getLotInfo = (p) => {
    const product = catalog?.find(prod => prod.id === p.productId);
    const lot = product?.lots?.find(l => l._db_id === p.lot || l.id === p.lot || l.id === p.lotLabel);
    return lot
      ? { number: lot.id, expiry: lot.expiry || '' }
      : { number: p.lotLabel || '', expiry: '' };
  };

  // Impression isolée
  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;

    const win = window.open('', '_blank', 'width=800,height=1000');
    if (!win) {
      alert("Veuillez autoriser les pop-ups pour imprimer le ticket.");
      return;
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${isProforma ? 'Proforma' : 'Ticket'} ${sale.number || ''}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            @page { size: A5 portrait; margin: 10mm; }
            body {
              width: 100%;
              padding: 0;
              font-family: 'Courier New', monospace;
              font-size: 12.5px;
              color: #000;
              background: #fff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .small { font-size: 11.5px; }
            .dashed { border-top: 1px dashed #000; margin: 6px 0; }
            .solid { border-top: 1px solid #000; margin: 6px 0; }
            .row { display: flex; justify-content: space-between; margin: 2.5px 0; }
            img.logo { width: 24mm; height: 24mm; object-fit: contain; display: block; margin: 0 auto 3px; }
            h1 { font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; }
            h2 { font-size: 14px; text-transform: uppercase; margin: 4px 0; }
            table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
            th { text-align: left; border-bottom: 1px solid #000; padding: 3px 0; }
            td { padding: 3px 0; vertical-align: top; }
            .qty { text-align: center; }
            .right { text-align: right; }
            .grand { font-size: 17px; font-weight: bold; }
            .footer { margin-top: 10px; font-size: 10.5px; }
            .status-box {
              border: 1.5px solid #000;
              padding: 3px 6px;
              margin: 6px 0;
              font-size: 12px;
              letter-spacing: 0.5px;
              text-align: center;
              font-weight: bold;
            }
          </style>
        </head>
        <body>${content.innerHTML}</body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
      win.close();
    }, 300);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isProforma ? 'Ticket proforma' : 'Ticket de caisse'}
      label={isProforma ? 'PROFORMA' : 'TICKET'}
      maxWidth="max-w-xl"
      footer={
        <>
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-200 rounded-lg text-xs hover:bg-gray-50"
          >
            Fermer
          </button>
          <button
            onClick={handlePrint}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-xs hover:bg-purple-700"
          >
            Imprimer
          </button>
        </>
      }
    >
      {/* Aperçu du ticket */}
      <div className="flex justify-center bg-gray-100 p-3 rounded-lg">
        <div
          ref={printRef}
          className="ticket text-black font-mono bg-white p-3 shadow"
          style={{ width: '128mm', maxWidth: '100%', fontSize: '12.5px' }}
        >
          {/* En-tête entreprise */}
          <div className="center">
            <img
              src="/logo.png"
              alt="Logo"
              className="logo"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
            <h1 className="bold">{company.name || 'MON ENTREPRISE'}</h1>
            {company.address && <div className="small">{company.address}</div>}
            {company.phone && <div className="small">Tél : {company.phone}</div>}
            {company.email && <div className="small">{company.email}</div>}
            {company.nif && <div className="small">NIF : {company.nif}</div>}
            {company.stat && <div className="small">STAT : {company.stat}</div>}
          </div>

          <div className="dashed" />

          <div className="center bold" style={{ fontSize: '14px' }}>
            {isProforma ? 'TICKET PROFORMA' : 'TICKET DE CAISSE'}
          </div>

          {/* Badge statut */}
          <div className="status-box">{statusLabel}</div>

          {/* Code-barres du ticket */}
          <div className="center" style={{ margin: '6px 0' }}>
            <Barcode value={sale.number || ''} height={36} />
          </div>

          <div className="dashed" />

          {/* Infos vente */}
          <div className="small">
            <div className="row"><span>N° :</span><span className="bold">{sale.number || '—'}</span></div>
            <div className="row"><span>Date :</span><span>{formatDate(sale.date)}{saleTime(sale) && ` ${saleTime(sale)}`}</span></div>
            <div className="row"><span>Client :</span><span>{sale.client || 'Client comptant'}</span></div>
            <div className="row">
              <span>{isProforma ? 'Établi par :' : 'Caissier :'}</span>
              <span>{sale.userName || 'Inconnu'}</span>
            </div>
          </div>

          <div className="dashed" />

          {/* Tableau articles — 4 colonnes compactes */}
          <table>
            <thead>
              <tr>
                <th style={{ width: '46%' }}>Article</th>
                <th className="qty" style={{ width: '12%' }}>Qté</th>
                <th className="right" style={{ width: '20%' }}>P.U.</th>
                <th className="right" style={{ width: '22%' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr>
                  <td colSpan={4} className="center">Aucun article</td>
                </tr>
              ) : (
                products.map((p, i) => {
                  const lineTotal =
                    (Number(p.quantity) || 0) *
                    (Number(p.price) || 0) *
                    (1 + (Number(p.tva) || 0) / 100);
                  const lot = getLotInfo(p);
                  return (
                    <tr key={i}>
                      <td>
                        {p.name || p.productName || 'Produit'}
                        {lot.number && (
                          <div style={{ fontSize: '10px', color: '#333' }}>
                            Lot : {lot.number}
                          </div>
                        )}
                        {lot.expiry && (
                          <div style={{ fontSize: '10.5px', color: '#000', fontWeight: 'bold' }}>
                            Péremption : {formatDate(lot.expiry)}
                          </div>
                        )}
                      </td>
                      <td className="qty">{p.quantity || 0}</td>
                      <td className="right">{formatMoney(p.price || 0)}</td>
                      <td className="right">{formatMoney(lineTotal)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          <div className="dashed" />

          {/* Bloc totaux */}
          <div className="small">
            <div className="row">
              <span>Cartons :</span>
              <span className="bold">{cartons}</span>
            </div>
            <div className="row">
              <span>Sous-total HT :</span>
              <span>{formatMoney(subtotal)}</span>
            </div>
            {remiseRate > 0 && (
              <div className="row bold">
                <span>Remise ({remiseRate} %) :</span>
                <span>- {formatMoney(remiseAmount)}</span>
              </div>
            )}
            <div className="row">
              <span>TVA :</span>
              <span>{formatMoney(tvaAmount)}</span>
            </div>
          </div>

          <div className="solid" />

          <div className="row grand">
            <span>TOTAL TTC</span>
            <span>{formatMoney(totalTTC)}</span>
          </div>

          <div className="solid" />

          {!isProforma && (
            <div className="small">
              <div className="row">
                <span>Payé ({sale.payment || 'Espèces'}) :</span>
                <span>{formatMoney(paid)}</span>
              </div>
              {showCash && (
                <>
                  <div className="row">
                    <span>Argent reçu :</span>
                    <span>{formatMoney(received)}</span>
                  </div>
                  <div className="row bold" style={{ fontSize: '14px' }}>
                    <span>RENDU :</span>
                    <span>{formatMoney(change)}</span>
                  </div>
                </>
              )}
              {hasRest && (
                <div className="row bold" style={{ color: '#b91c1c' }}>
                  <span>RESTE À PAYER :</span>
                  <span>{formatMoney(rest)}</span>
                </div>
              )}
              {hasRest && sale.echeance && (
                <div className="row bold">
                  <span>À régler avant :</span>
                  <span>{formatDate(sale.echeance)}{late ? ' (dépassée)' : ''}</span>
                </div>
              )}
              {!showCash && rest < -0.5 && (
                <div className="row">
                  <span>Monnaie rendue :</span>
                  <span>{formatMoney(Math.abs(rest))}</span>
                </div>
              )}
            </div>
          )}

          <div className="dashed" />

          {/* Pied de page */}
          <div className="center footer">
            {isProforma ? (
              <>
                <div className="bold">Document non valable comme reçu</div>
                <div>Le stock n'est pas réservé</div>
                <div>avant validation du paiement</div>
              </>
            ) : hasRest ? (
              <>
                <div className="bold">Merci de régler le solde</div>
                {sale.echeance && <div>avant le {formatDate(sale.echeance)}</div>}
              </>
            ) : (
              <>
                <div className="bold">Merci de votre visite !</div>
                <div>À bientôt</div>
              </>
            )}
            <div style={{ marginTop: '4px' }}>***</div>
            {company.slogan && (
              <div style={{ marginTop: '2px', fontSize: '10.5px' }}>{company.slogan}</div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}