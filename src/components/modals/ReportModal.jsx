import { useRef } from 'react';
import { Printer } from 'lucide-react';
import Modal from './Modal';
import { useToast } from '../../context/ToastContext';

// Fenêtre d'affichage d'un rapport : titre + contenu (children) + boutons Imprimer / Fermer
export default function ReportModal({ isOpen, onClose, title, children }) {
  const contentRef = useRef(null);
  const { showToast } = useToast();

  // Impression du rapport seul (sans le reste de la page)
  const handlePrint = () => {
    const node = contentRef.current;
    if (!node) return;

    const win = window.open('', '_blank', 'width=1100,height=800');
    if (!win) {
      showToast('Attention', 'Autorisez les fenêtres pop-up pour imprimer', 'error');
      return;
    }

    // Reprend les styles de l'application (Tailwind, etc.)
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map(el => el.outerHTML)
      .join('\n');

    win.document.write(`<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title || 'Rapport'}</title>
    ${styles}
    <style>
      body { padding: 24px; background: #fff; }
      /* Les tableaux défilants s'impriment en entier */
      .overflow-auto, .overflow-x-auto, .overflow-y-auto { max-height: none !important; overflow: visible !important; }
      thead { position: static !important; }
      input, select { display: none !important; }
      @media print { body { padding: 0; } }
    </style>
  </head>
  <body>
    <h1 style="font-size:18px;font-weight:700;margin-bottom:4px;">${title || 'Rapport'}</h1>
    <p style="font-size:11px;color:#6b7280;margin-bottom:16px;">
      Édité le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
    </p>
    ${node.innerHTML}
  </body>
</html>`);
    win.document.close();

    // Laisse le temps aux styles de se charger avant d'imprimer
    win.onload = () => {
      win.focus();
      win.print();
    };
    setTimeout(() => {
      if (!win.closed) {
        win.focus();
        win.print();
      }
    }, 800);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      label="RAPPORT"
      maxWidth="max-w-6xl"
      footer={
        <>
          <button
            onClick={handlePrint}
            className="px-4 py-2 border border-gray-200 rounded-lg text-xs font-semibold flex items-center gap-2 hover:bg-gray-50"
          >
            <Printer className="w-4 h-4" /> Imprimer
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
          >
            Fermer
          </button>
        </>
      }
    >
      <div ref={contentRef}>{children}</div>
    </Modal>
  );
}