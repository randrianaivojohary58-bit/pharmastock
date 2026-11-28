import { useState } from 'react';
import { Building2, Percent, Clock, HandCoins, Boxes, Database } from 'lucide-react';
import { useData } from '../context/DataContext';
import PageHeader from '../components/common/PageHeader';
import ParamModal from '../components/modals/ParamModal';

// Couleurs de chaque carte
const TONES = {
  emerald: { card: 'border-emerald-400 bg-emerald-50/50', icon: 'bg-emerald-600 text-white', btn: 'bg-emerald-600 hover:bg-emerald-700' },
  sky: { card: 'border-sky-400 bg-sky-50/50', icon: 'bg-sky-600 text-white', btn: 'bg-sky-600 hover:bg-sky-700' },
  violet: { card: 'border-violet-400 bg-violet-50/50', icon: 'bg-violet-600 text-white', btn: 'bg-violet-600 hover:bg-violet-700' },
  amber: { card: 'border-amber-400 bg-amber-50/50', icon: 'bg-amber-500 text-white', btn: 'bg-amber-500 hover:bg-amber-600' },
  teal: { card: 'border-teal-400 bg-teal-50/50', icon: 'bg-teal-600 text-white', btn: 'bg-teal-600 hover:bg-teal-700' }
};

export default function Parametres() {
  const { settings, setSettings } = useData();
  const [modalType, setModalType] = useState(null);

  const cards = [
    {
      type: 'company', tone: 'emerald', icon: Building2, title: 'Informations entreprise',
      value: `${settings.company.name} • ${settings.company.address}`
    },
    {
      type: 'tva', tone: 'sky', icon: Percent, title: 'TVA & taxes',
      value: `TVA par défaut : ${settings.tvaRate}%`
    },
    {
      type: 'delay', tone: 'violet', icon: Clock, title: 'Paiement différé',
      value: `Délai par défaut : ${settings.delayDays} jours`
    },
    {
      type: 'remise', tone: 'amber', icon: HandCoins, title: 'Remise caisse',
      value: `Remise par défaut : ${settings.remiseRate}%`
    },
    {
      type: 'fefo', tone: 'teal', icon: Boxes, title: 'Gestion FEFO',
      value: settings.fefoEnabled ? 'Activé' : 'Désactivé'
    }
  ];

  return (
    <div>
      <PageHeader title="Paramètres" subtitle="Configuration du logiciel" />

      <div className="grid grid-cols-1 gap-3">
        {cards.map(card => {
          const Icon = card.icon;
          const t = TONES[card.tone];
          return (
            <div key={card.type} className={`border-2 rounded-xl p-5 shadow-sm flex items-center gap-4 ${t.card}`}>
              <div className={`w-11 h-11 rounded-xl ${t.icon} flex items-center justify-center`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-bold">{card.title}</h3>
                <p className="text-xs text-gray-600 mt-1">{card.value}</p>
              </div>
              <button onClick={() => setModalType(card.type)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors ${t.btn}`}>
                Modifier
              </button>
            </div>
          );
        })}
      </div>

      <ParamModal isOpen={!!modalType} onClose={() => setModalType(null)} type={modalType} />
    </div>
  );
}