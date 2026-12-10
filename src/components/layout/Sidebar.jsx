import { useState, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ConfirmModal from '../common/ConfirmModal';
import {
  LayoutDashboard, Package, Boxes, MapPin, ShoppingCart, DollarSign,
  Users, Building2, Warehouse, ClipboardList, CreditCard, ArrowLeftRight,
  BarChart3, ScrollText, HelpCircle, Settings, X, LogOut,
  ChevronLeft, ChevronRight, MonitorPlay, DatabaseBackup, Loader2, Check, Upload
} from 'lucide-react';
import { downloadBackup, readBackupFile, restoreBackup } from '../../utils/backup';

// Couleur propre à chaque groupe du menu
const SECTION_TONES = {
  emerald: { title: 'text-emerald-400', bar: 'border-emerald-500', icon: 'text-emerald-400', active: 'from-emerald-500 to-emerald-700 shadow-emerald-500/30', hover: 'hover:bg-emerald-500/10' },
  sky: { title: 'text-sky-400', bar: 'border-sky-500', icon: 'text-sky-400', active: 'from-sky-500 to-sky-700 shadow-sky-500/30', hover: 'hover:bg-sky-500/10' },
  amber: { title: 'text-amber-400', bar: 'border-amber-500', icon: 'text-amber-400', active: 'from-amber-500 to-amber-700 shadow-amber-500/30', hover: 'hover:bg-amber-500/10' },
  violet: { title: 'text-violet-400', bar: 'border-violet-500', icon: 'text-violet-400', active: 'from-violet-500 to-violet-700 shadow-violet-500/30', hover: 'hover:bg-violet-500/10' }
};

const menuSections = [
  {
    title: 'PRINCIPAL',
    tone: 'emerald',
    items: [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Tableau de bord' },
      { to: '/caisse', icon: MonitorPlay, label: 'Espace Caisse', roles: ['admin', 'caissier'] },
      { to: '/produits', icon: Package, label: 'Produits', roles: ['admin', 'magasinier'] },
      { to: '/lots', icon: Boxes, label: 'Lots & Péremption', roles: ['admin', 'magasinier'] },
      { to: '/emplacements', icon: MapPin, label: 'Emplacements', roles: ['admin', 'magasinier'] }
    ]
  },
  {
    title: 'COMMERCE',
    tone: 'sky',
    items: [
      { to: '/achats', icon: ShoppingCart, label: 'Achats', roles: ['admin', 'magasinier'] },
      { to: '/ventes', icon: DollarSign, label: 'Ventes', roles: ['admin', 'magasinier'] },
      // 👇 AJOUT DE 'magasinier' ICI
      { to: '/clients', icon: Users, label: 'Clients', roles: ['admin', 'magasinier'] },
      { to: '/fournisseurs', icon: Building2, label: 'Fournisseurs', roles: ['admin', 'magasinier'] }
    ]
  },
  {
    title: 'STOCK',
    tone: 'amber',
    items: [
      { to: '/stock', icon: Warehouse, label: 'Stock & Dépôts' },
      { to: '/inventaires', icon: ClipboardList, label: 'Inventaires', roles: ['admin', 'magasinier'] },
      { to: '/creances', icon: CreditCard, label: 'Créances', roles: ['admin', 'caissier'] },
      { to: '/mouvements', icon: ArrowLeftRight, label: 'Mouvements' }
    ]
  },
  {
    title: 'ADMINISTRATION',
    tone: 'violet',
    items: [
      { to: '/rapports', icon: BarChart3, label: 'Rapports', roles: ['admin'] },
      { to: '/journal', icon: ScrollText, label: 'Journal', roles: ['admin'] },
      { to: '/utilisateurs', icon: Users, label: 'Utilisateurs', roles: ['admin'] },
      { to: '/aide', icon: HelpCircle, label: 'Aide' },
      { to: '/parametres', icon: Settings, label: 'Paramètres', roles: ['admin'] }
    ]
  }
];

export default function Sidebar({ isOpen, onClose, isCollapsed, setIsCollapsed }) {
  const { profile, signOut } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [backupState, setBackupState] = useState('idle'); // idle | running | done
  const [backupStep, setBackupStep] = useState('');

  // ⚡ Restauration depuis un fichier de sauvegarde
  const fileInputRef = useRef(null);
  const [restoreInfo, setRestoreInfo] = useState(null); // { payload, counts, createdAt }
  const [restoring, setRestoring] = useState(false);

  const handlePickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permet de rechoisir le même fichier
    if (!file) return;
    try {
      setRestoreInfo(await readBackupFile(file));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreInfo) return;
    setRestoring(true);
    try {
      const errors = await restoreBackup(restoreInfo.payload, setBackupStep);
      const failed = Object.entries(errors);
      if (failed.length) {
        alert('Restauration terminée avec des erreurs :\n' + failed.map(([t, m]) => `- ${t} : ${m}`).join('\n'));
      } else {
        alert('Restauration terminée avec succès. La page va se recharger.');
      }
      window.location.reload();
    } catch (err) {
      alert('Échec de la restauration : ' + (err?.message || 'erreur inconnue'));
    } finally {
      setRestoring(false);
      setBackupStep('');
      setRestoreInfo(null);
    }
  };

  const restoreMessage = restoreInfo
    ? `Sauvegarde du ${restoreInfo.createdAt ? new Date(restoreInfo.createdAt).toLocaleString('fr-FR') : 'date inconnue'} : ` +
      `${restoreInfo.counts.produits} produits, ${restoreInfo.counts.lots} lots, ${restoreInfo.counts.ventes} ventes, ` +
      `${restoreInfo.counts.clients} clients, ${restoreInfo.counts.achats} achats.\n\n` +
      `ATTENTION : les données actuelles qui ont le même identifiant seront REMPLACÉES par celles de la sauvegarde ` +
      `(stocks, prix, ventes). Les ventes et mouvements faits depuis cette sauvegarde seront écrasés. Continuer ?`
    : '';

  // ⚡ Sauvegarde complète : télécharge un fichier .json sur le PC
  const handleBackup = async () => {
    if (backupState === 'running') return;
    setBackupState('running');
    try {
      const { filename, errors } = await downloadBackup(setBackupStep);
      const failed = Object.keys(errors);
      if (failed.length) {
        alert(`Sauvegarde téléchargée (${filename}) mais ces tables n'ont pas pu être lues : ${failed.join(', ')}`);
      }
      setBackupState('done');
      setTimeout(() => setBackupState('idle'), 3000);
    } catch (err) {
      console.error('Erreur sauvegarde:', err);
      alert('Échec de la sauvegarde : ' + (err?.message || 'erreur inconnue'));
      setBackupState('idle');
    } finally {
      setBackupStep('');
    }
  };

  const canSee = (item) => {
    if (!item.roles) return true;
    return item.roles.includes(profile?.roleKey);
  };

  const handleLogoutClick = () => setShowLogoutConfirm(true);
  
  const handleConfirmLogout = async () => {
    setShowLogoutConfirm(false);
    await signOut();
  };

  const toggleSidebar = () => setIsCollapsed(!isCollapsed);

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-30 lg:hidden" onClick={onClose} />
      )}
      
      <aside 
        className={`bg-[#0a1f1a] text-white fixed top-0 bottom-0 left-0 z-40 flex flex-col transition-all duration-300 
          ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'} 
          ${isCollapsed ? 'w-[80px]' : 'w-[270px]'}`}
      >
        {/* HEADER */}
        <div className={`h-20 flex items-center border-b border-white/10 ${isCollapsed ? 'justify-center px-0' : 'px-5'}`}>
          <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center mr-3 shadow-lg overflow-hidden shrink-0">
            <img src="/logo.png" alt="Salama Sava" className="w-full h-full object-contain p-1" onError={(e) => { e.target.style.display = 'none'; }} />
          </div>
          
          {!isCollapsed && (
            <div className="flex flex-col whitespace-nowrap">
              <strong className="text-sm tracking-wider">SALAMA SAVA</strong>
              <span className="text-emerald-300 text-[10px] tracking-widest mt-0.5">PHARMASTOCK</span>
            </div>
          )}
          
          <button onClick={onClose} className="ml-auto lg:hidden text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* BOUTON RÉDUIRE */}
        <button 
          onClick={toggleSidebar}
          className="hidden lg:flex absolute -right-3 top-24 w-6 h-6 bg-emerald-500 text-white rounded-full items-center justify-center shadow-md hover:bg-emerald-400 transition-colors z-50 border-2 border-[#0a1f1a]"
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        {/* CARTE UTILISATEUR */}
        <div className={`mx-4 mt-4 p-3 bg-[#132f28] border border-emerald-500/20 rounded-xl flex items-center relative ${isCollapsed ? 'justify-center' : ''}`}>
          {!isCollapsed ? (
            <>
              <div className="whitespace-nowrap">
                <strong className="text-xs block">{profile?.name || 'Utilisateur'}</strong>
                <span className="text-emerald-300 text-[10px]">{profile?.role || 'Admin'}</span>
              </div>
              <span className="w-2 h-2 bg-emerald-400 rounded-full absolute right-3 top-4 shadow-[0_0_0_3px_rgba(52,211,153,0.2)]" />
            </>
          ) : (
            <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
              {profile?.name?.charAt(0).toUpperCase() || 'U'}
            </div>
          )}
        </div>

        {/* MENU */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 scrollbar-hide">
          {menuSections.map((section, si) => {
            const visibleItems = section.items.filter(canSee);
            if (visibleItems.length === 0) return null;
            const tone = SECTION_TONES[section.tone];

            return (
              <div key={si} className="mt-4">
                {!isCollapsed && (
                  <span className={`block mx-3 pl-2 border-l-2 ${tone.bar} text-[10px] font-bold tracking-widest ${tone.title} mb-2 whitespace-nowrap`}>
                    {section.title}
                  </span>
                )}
                {isCollapsed && <div className="h-4" />}

                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onClose}
                      title={isCollapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center rounded-lg my-1 transition-all group ${
                          isCollapsed ? 'justify-center h-12 w-12 mx-auto' : 'gap-3 h-11 px-3'
                        } ${
                          isActive
                            ? `bg-gradient-to-r ${tone.active} text-white shadow-lg`
                            : `text-gray-300 hover:text-white ${tone.hover}`
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon className={`shrink-0 ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'} ${isActive ? 'text-white' : tone.icon}`} />
                          {!isCollapsed && <span className="whitespace-nowrap">{item.label}</span>}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* FOOTER */}
        <div className="p-4 border-t border-white/10 space-y-1">
          {profile?.roleKey === 'admin' && (
            <>
            <input ref={fileInputRef} type="file" accept=".json,application/json" onChange={handlePickFile} className="hidden" />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={restoring || backupState === 'running'}
              title={isCollapsed ? 'Restaurer' : 'Restaurer depuis un fichier de sauvegarde'}
              className={`flex items-center w-full rounded-lg text-xs transition-colors text-gray-300 hover:text-amber-300 hover:bg-amber-500/10 disabled:opacity-60 ${
                isCollapsed ? 'justify-center h-12 w-12 mx-auto' : 'gap-2 h-10 px-3'
              }`}
            >
              {restoring
                ? <Loader2 className={`text-amber-400 shrink-0 animate-spin ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />
                : <Upload className={`text-amber-400 shrink-0 ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />}
              {!isCollapsed && <span className="whitespace-nowrap">{restoring ? `Restauration… ${backupStep}` : 'Restaurer'}</span>}
            </button>
            <button
              onClick={handleBackup}
              disabled={backupState === 'running'}
              title={isCollapsed ? 'Sauvegarde' : 'Télécharger une sauvegarde de toutes les données'}
              className={`flex items-center w-full rounded-lg text-xs transition-colors text-gray-300 hover:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 disabled:cursor-wait ${
                isCollapsed ? 'justify-center h-12 w-12 mx-auto' : 'gap-2 h-10 px-3'
              }`}
            >
              {backupState === 'running'
                ? <Loader2 className={`text-emerald-400 shrink-0 animate-spin ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />
                : backupState === 'done'
                  ? <Check className={`text-emerald-400 shrink-0 ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />
                  : <DatabaseBackup className={`text-emerald-400 shrink-0 ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />}
              {!isCollapsed && (
                <span className="whitespace-nowrap">
                  {backupState === 'running' ? `Sauvegarde… ${backupStep}` : backupState === 'done' ? 'Sauvegarde téléchargée' : 'Sauvegarde'}
                </span>
              )}
            </button>
            </>
          )}
          <button
            onClick={handleLogoutClick}
            title={isCollapsed ? "Déconnexion" : undefined}
            className={`flex items-center w-full rounded-lg text-xs transition-colors text-gray-300 hover:text-red-400 hover:bg-red-500/10 ${
              isCollapsed ? 'justify-center h-12 w-12 mx-auto' : 'gap-2 h-10 px-3'
            }`}
          >
            <LogOut className={`text-red-400 shrink-0 ${isCollapsed ? 'w-6 h-6' : 'w-4 h-4'}`} />
            {!isCollapsed && <span>Déconnexion</span>}
          </button>
        </div>
      </aside>

      <ConfirmModal
        isOpen={!!restoreInfo}
        title="Restaurer la sauvegarde ?"
        message={restoreMessage}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreInfo(null)}
      />

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Déconnexion"
        message="Voulez-vous vraiment vous déconnecter de l'application ?"
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}