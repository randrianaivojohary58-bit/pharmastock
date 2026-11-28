import { useState } from 'react';
import PageHeader from '../components/common/PageHeader';
import { useAuth } from '../context/AuthContext';
import { ChevronDown, Mail, Phone, Rocket, BookOpen, HelpCircle, BookText, LifeBuoy, Search } from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  Données                                                            */
/* ------------------------------------------------------------------ */

const ALL_ROLES = ['admin', 'magasinier', 'caissier'];

const ROLE_LABELS = {
  admin: 'Administrateur',
  magasinier: 'Magasinier',
  caissier: 'Caissier',
};

const ROLE_BADGES = {
  admin: 'bg-violet-100 text-violet-700 ring-violet-200',
  magasinier: 'bg-sky-100 text-sky-700 ring-sky-200',
  caissier: 'bg-amber-100 text-amber-800 ring-amber-200',
};

// Thèmes de couleur par bloc
const TONES = {
  emerald: { head: 'bg-emerald-50 border-emerald-100', icon: 'bg-emerald-600 text-white', title: 'text-emerald-900' },
  sky: { head: 'bg-sky-50 border-sky-100', icon: 'bg-sky-600 text-white', title: 'text-sky-900' },
  amber: { head: 'bg-amber-50 border-amber-100', icon: 'bg-amber-500 text-white', title: 'text-amber-900' },
  violet: { head: 'bg-violet-50 border-violet-100', icon: 'bg-violet-600 text-white', title: 'text-violet-900' },
};

// Démarrage rapide propre à chaque profil
const QUICK_START = {
  admin: [
    'Utilisateurs : créez les comptes et attribuez à chacun son rôle.',
    'Produits : configurez les produits avec leurs prix (détail, revendeur, grossiste).',
    'Achats : enregistrez les achats fournisseurs pour alimenter le stock.',
    'Ventes et caisse : suivez les ventes préparées et les paiements encaissés.',
    'Suivi : consultez les rapports, le journal et les alertes de péremption.',
  ],
  magasinier: [
    'Produits : créez ou mettez à jour les produits et leurs prix.',
    'Achats : enregistrez chaque réception fournisseur.',
    'Lots : ajoutez les lots avec leur date de péremption et leur emplacement.',
    'Ventes : préparez la vente avec le client et les produits. Le caissier l\'encaissera.',
    'Inventaire : comptez le stock réel et surveillez les produits proches de la péremption.',
  ],
  caissier: [
    'Client : vérifiez ou créez le client, en précisant son type.',
    'À encaisser : retrouvez la vente préparée par le magasinier.',
    'Encaissement : saisissez le montant reçu et validez le paiement.',
    'Impression : imprimez la facture A4 ou le ticket de caisse 80 mm.',
    'Créances : suivez les paiements restants à recevoir.',
  ],
  all: [
    'Produits : créez les produits avec leurs prix (détail, revendeur, grossiste).',
    'Achats : enregistrez les achats fournisseurs pour alimenter le stock.',
    'Clients : ajoutez les clients en précisant leur type.',
    'Ventes : préparez la vente, puis encaissez-la à la caisse.',
    'Suivi : surveillez le stock et les alertes de péremption.',
  ],
};

const SECTIONS = [
  {
    id: 'roles',
    title: 'Rôles utilisateurs',
    roles: ALL_ROLES,
    keywords: 'admin patron magasinier caissier accès droits permissions menu',
    content: (
      <>
        <p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${ROLE_BADGES.admin}`}>Administrateur</span> accès total (caisse, ventes, achats, rapports, journal, paramètres, utilisateurs).</p>
        <p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${ROLE_BADGES.magasinier}`}>Magasinier</span> gère le stock, les produits, les lots, les achats et les inventaires. Il prépare les ventes mais ne les encaisse pas.</p>
        <p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${ROLE_BADGES.caissier}`}>Caissier</span> encaisse les ventes préparées par le magasinier, fait des ventes directes et suit les créances.</p>
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Les pages du menu dépendent de votre rôle. Si une page manque, votre rôle n'y a pas accès.</p>
      </>
    ),
  },
  {
    id: 'caisse',
    title: 'Caisse et encaissement',
    roles: ['admin', 'caissier'],
    keywords: 'caisse encaissement paiement attente à encaisser montant reçu vente préparation',
    content: (
      <>
        <p>La vente se fait en deux étapes :</p>
        <ol className="list-decimal space-y-1 pl-5 marker:font-bold marker:text-emerald-600">
          <li><strong>Préparation (magasinier)</strong> : il crée la vente. Elle reste « En attente ».</li>
          <li><strong>Encaissement (caissier)</strong> : il retrouve la vente dans « À encaisser », saisit le montant reçu et valide le paiement.</li>
        </ol>
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">L'espace Caisse est réservé à l'administrateur et au caissier.</p>
      </>
    ),
  },
  {
    id: 'prix',
    title: 'Ventes et prix',
    roles: ALL_ROLES,
    keywords: 'prix grossiste revendeur détail particulier pharmacie clinique hôpital client type tarif',
    content: (
      <>
        <p>Le prix s'adapte automatiquement au type de client choisi :</p>
        <table className="w-full overflow-hidden rounded-lg text-left text-xs ring-1 ring-emerald-200">
          <thead className="bg-emerald-600 text-white">
            <tr>
              <th className="px-3 py-2 font-semibold">Type de client</th>
              <th className="px-3 py-2 font-semibold">Prix appliqué</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/50"><td className="px-3 py-2">Grossiste</td><td className="px-3 py-2 font-semibold text-emerald-700">Prix grossiste</td></tr>
            <tr className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/50"><td className="px-3 py-2">Pharmacie, clinique, hôpital, revendeur</td><td className="px-3 py-2 font-semibold text-emerald-700">Prix revendeur</td></tr>
            <tr className="border-t border-emerald-100 odd:bg-white even:bg-emerald-50/50"><td className="px-3 py-2">Particulier</td><td className="px-3 py-2 font-semibold text-emerald-700">Prix de vente (détail)</td></tr>
          </tbody>
        </table>
      </>
    ),
  },
  {
    id: 'produits-achats',
    title: 'Produits et achats',
    roles: ['admin', 'magasinier'],
    keywords: 'produits achats fournisseur réception prix achat stock catalogue',
    content: (
      <>
        <p>Créez d'abord les <strong>produits</strong> avec leurs prix de vente. Enregistrez ensuite chaque réception dans <strong>Achats</strong> : le stock augmente avec la quantité reçue.</p>
        <p>Renseignez toujours la date de péremption pour que les alertes fonctionnent.</p>
      </>
    ),
  },
  {
    id: 'preparer-vente',
    title: 'Préparer une vente',
    roles: ['admin', 'magasinier'],
    keywords: 'préparer vente bon de sortie en attente magasinier client produits proforma',
    content: (
      <>
        <p>Dans <strong>Ventes</strong>, choisissez le client, ajoutez les produits puis enregistrez. La vente reste « En attente » : c'est le caissier qui l'encaisse.</p>
        <p>Le stock n'est déduit qu'au moment de l'encaissement, selon la règle FEFO.</p>
      </>
    ),
  },
  {
    id: 'impression',
    title: 'Impression : facture et ticket',
    roles: ['admin', 'caissier'],
    keywords: 'impression facture ticket a4 80mm thermique réimprimer historique imprimante',
    content: (
      <>
        <ul className="list-disc space-y-1 pl-5 marker:text-emerald-500">
          <li><strong>Facture A4</strong> : document complet avec en-tête, logo et mentions légales.</li>
          <li><strong>Ticket de caisse 80 mm</strong> : format réduit pour les imprimantes thermiques.</li>
        </ul>
        <p>Vous pouvez réimprimer ces documents à tout moment depuis la liste des ventes.</p>
      </>
    ),
  },
  {
    id: 'creances',
    title: 'Créances et clients fidèles',
    roles: ['admin', 'caissier'],
    keywords: 'créances dette impayé échéance fidèle paiement différé crédit',
    content: (
      <>
        <p>La page <strong>Créances</strong> liste les ventes non soldées. Les clients fidèles dont l'échéance approche (5 jours ou moins) apparaissent dans les alertes du tableau de bord.</p>
        <p>Enregistrez chaque règlement dès sa réception pour garder les soldes à jour.</p>
      </>
    ),
  },
  {
    id: 'peremption',
    title: 'Lots, péremption et promotions',
    roles: ['admin', 'magasinier'],
    keywords: 'lot péremption expiration fefo date alerte 30 jours périmé promotion remise pourcentage',
    content: (
      <>
        <p>Chaque achat crée un <strong>lot</strong> avec sa date de péremption. Le logiciel applique la règle <strong>FEFO</strong> (First Expired, First Out) : on sort d'abord le lot qui périme le plus tôt.</p>
        <p>Pour écouler un lot proche de la péremption, ajoutez une <strong>promotion (%)</strong> sur ce lot dans la page Lots. Le prix remisé s'applique automatiquement quand ce lot est choisi dans une vente.</p>
        <p>Les lots à 90 jours ou moins de la péremption, et les lots expirés, sont signalés sur le tableau de bord.</p>
      </>
    ),
  },
  {
    id: 'inventaires',
    title: 'Inventaires et mouvements',
    roles: ['admin', 'magasinier'],
    keywords: 'inventaire comptage écart stock mouvements entrée sortie historique traçabilité',
    content: (
      <p>Utilisez <strong>Inventaires</strong> pour compter le stock réel et corriger les écarts. Chaque entrée, sortie ou correction est conservée dans la page <strong>Mouvements</strong>, ce qui permet de retrouver l'origine d'une différence.</p>
    ),
  },
  {
    id: 'emplacements',
    title: 'Emplacements de stockage',
    roles: ['admin', 'magasinier'],
    keywords: 'emplacement rayon allée étagère casier zone rangement',
    content: (
      <>
        <p>Chaque produit est rangé à un emplacement précis : rayon, allée, étagère.</p>
        <p>Organisez vos zones dans la page <strong>Emplacements</strong> pour faciliter la recherche.</p>
      </>
    ),
  },
  {
    id: 'alertes',
    title: 'Alertes du tableau de bord',
    roles: ALL_ROLES,
    keywords: 'alertes tableau de bord dashboard chiffre affaires top 5 échéance péremption',
    content: (
      <ul className="list-disc space-y-1 pl-5 marker:text-emerald-500">
        <li>Clients fidèles avec échéance proche (5 jours ou moins).</li>
        <li>Lots proches de la péremption ou expirés, avec le bouton pour ajouter une promotion.</li>
        <li>Produits en rupture ou en stock bas.</li>
        <li>Top 5 des produits les plus vendus.</li>
        <li>Chiffre d'affaires du jour, du mois et de l'année.</li>
      </ul>
    ),
  },
  {
    id: 'administration',
    title: 'Administration',
    roles: ['admin'],
    keywords: 'administration utilisateurs comptes rapports journal paramètres mot de passe rôle tva société',
    content: (
      <ul className="list-disc space-y-1 pl-5 marker:text-emerald-500">
        <li><strong>Utilisateurs</strong> : créer un compte, changer un rôle ou un mot de passe, supprimer un compte.</li>
        <li><strong>Rapports</strong> : analyser les ventes, les achats et le stock.</li>
        <li><strong>Journal</strong> : retrouver qui a fait quoi.</li>
        <li><strong>Paramètres</strong> : informations de la société, TVA, délais.</li>
      </ul>
    ),
  },
];

const FAQ = [
  {
    roles: ALL_ROLES,
    q: 'Je ne vois pas une page dans le menu.',
    a: 'Le menu dépend de votre rôle. Demandez à l\'administrateur de vérifier votre rôle dans la page Utilisateurs.',
  },
  {
    roles: ALL_ROLES,
    q: 'Une vente reste « En attente ».',
    a: 'C\'est normal : elle a été préparée par le magasinier. Le caissier doit la valider dans « À encaisser » en saisissant le montant reçu.',
  },
  {
    roles: ['admin', 'magasinier'],
    q: 'Comment préparer une vente ?',
    a: 'Dans Ventes, choisissez le client, ajoutez les produits et enregistrez. La vente reste « En attente » jusqu\'à l\'encaissement, et le stock n\'est déduit qu\'à ce moment.',
  },
  {
    roles: ['admin', 'caissier'],
    q: 'Un client ne paie qu\'une partie du montant.',
    a: 'Saisissez le montant réellement reçu. La vente passe en « Partielle » et le reste à payer apparaît dans Créances.',
  },
  {
    roles: ALL_ROLES,
    q: 'Le prix proposé n\'est pas celui que j\'attendais.',
    a: 'Le prix dépend du type du client sélectionné, et d\'une éventuelle promotion sur le lot choisi. Vérifiez le type du client et les prix de la fiche produit.',
  },
  {
    roles: ['admin', 'magasinier'],
    q: 'Comment mettre un produit en promotion ?',
    a: 'La promotion se définit par lot : ouvrez la page Lots, modifiez le lot proche de la péremption et saisissez le pourcentage de remise. Seul ce lot sera en promotion.',
  },
  {
    roles: ['admin', 'caissier'],
    q: 'Comment réimprimer une facture ou un ticket ?',
    a: 'Dans la liste des ventes, retrouvez la vente puis choisissez la facture ou le ticket de caisse.',
  },
  {
    roles: ['admin', 'magasinier'],
    q: 'Le stock affiché ne correspond pas au stock réel.',
    a: 'Faites un inventaire pour enregistrer l\'écart, puis consultez la page Mouvements pour retrouver l\'origine de la différence.',
  },
];

const GLOSSARY = [
  { roles: ALL_ROLES, term: 'Statuts de vente', def: 'En attente : pas encore payée. Partielle : acompte reçu. Payée : soldée.' },
  { roles: ['admin', 'magasinier'], term: 'FEFO', def: 'Le lot qui expire en premier est vendu en premier.' },
  { roles: ['admin', 'magasinier'], term: 'Lot', def: 'Groupe de produits reçus ensemble, avec la même date de péremption.' },
  { roles: ['admin', 'caissier'], term: 'Créance', def: 'Somme qu\'un client doit encore payer.' },
  { roles: ['admin', 'caissier'], term: 'Encaissement', def: 'Validation du paiement d\'une vente préparée, avec le montant reçu.' },
  { roles: ['admin', 'magasinier'], term: 'Inventaire', def: 'Comptage du stock réel pour le comparer à celui du logiciel.' },
  { roles: ['admin', 'magasinier'], term: 'Mouvement', def: 'Toute entrée, sortie ou correction de stock.' },
];

/* ------------------------------------------------------------------ */
/*  Composants                                                         */
/* ------------------------------------------------------------------ */

function Item({ title, open, onToggle, children }) {
  return (
    <div className={`border-b border-gray-100 last:border-b-0 ${open ? 'bg-emerald-50/40' : ''}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-3 border-l-4 px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-emerald-50 ${open ? 'border-emerald-500 text-emerald-800' : 'border-transparent text-gray-800'}`}
      >
        {title}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180 text-emerald-600' : 'text-gray-400'}`} />
      </button>
      {open && <div className="space-y-2 px-4 pb-4 text-sm leading-relaxed text-gray-600">{children}</div>}
    </div>
  );
}

function Block({ title, icon: Icon, tone = 'emerald', children }) {
  const t = TONES[tone];
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <h2 className={`flex items-center gap-2.5 border-b px-4 py-3 text-base font-bold ${t.head} ${t.title}`}>
        {Icon && (
          <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${t.icon}`}>
            <Icon className="h-4 w-4" />
          </span>
        )}
        {title}
      </h2>
      <div>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Aide() {
  const { profile } = useAuth();

  // Rôle de la personne connectée ; null si l'aide est ouverte sans connexion
  const userRole = ROLE_LABELS[profile?.roleKey] ? profile.roleKey : null;
  // L'admin peut consulter l'aide des autres profils ; magasinier et caissier voient la leur
  const canSwitchRole = !userRole || userRole === 'admin';

  const [query, setQuery] = useState('');
  const [selectedRole, setSelectedRole] = useState(userRole || 'all');
  const role = canSwitchRole ? selectedRole : userRole;
  const [openIds, setOpenIds] = useState(new Set());

  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const matches = (text) => text.toLowerCase().includes(q);
  const forRole = (roles) => role === 'all' || roles.includes(role);

  const sections = SECTIONS.filter(s => forRole(s.roles) && (!searching || matches(`${s.title} ${s.keywords}`)));
  const faq = FAQ.filter(f => forRole(f.roles) && (!searching || matches(`${f.q} ${f.a}`)));
  const glossary = GLOSSARY.filter(g => forRole(g.roles) && (!searching || matches(`${g.term} ${g.def}`)));

  const toggle = (id) =>
    setOpenIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const isOpen = (id) => searching || openIds.has(id);
  const nothingFound = searching && !sections.length && !faq.length && !glossary.length;

  return (
    <div className="w-full space-y-6">
      <PageHeader title="Aide" subtitle="Guide d'utilisation" />

      {/* Recherche + profil */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher dans l'aide..."
          aria-label="Rechercher dans l'aide"
          className="h-10 w-full rounded-lg border border-emerald-200 bg-white pl-9 pr-3 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        />
        </div>
        {canSwitchRole ? (
          <select
            value={role}
            onChange={(e) => setSelectedRole(e.target.value)}
            aria-label="Profil"
            className="h-10 rounded-lg border border-emerald-200 bg-white px-3 text-sm font-medium text-emerald-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          >
            <option value="all">Tous les profils</option>
            <option value="admin">Administrateur</option>
            <option value="magasinier">Magasinier</option>
            <option value="caissier">Caissier</option>
          </select>
        ) : (
          <span className="flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-600 shadow-sm">
            Profil :
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${ROLE_BADGES[userRole]}`}>{ROLE_LABELS[userRole]}</span>
          </span>
        )}
      </div>

      {/* Pour commencer */}
      {!searching && (
        <Block title="Pour commencer" icon={Rocket} tone="emerald">
          <ol className="space-y-3 px-4 py-4 text-sm text-gray-700">
            {(QUICK_START[role] || QUICK_START.all).map((step, i) => {
              const [label, ...rest] = step.split(' : ');
              return (
                <li key={step} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">{i + 1}</span>
                  <span><strong className="text-emerald-800">{label}</strong>{rest.length ? ` : ${rest.join(' : ')}` : ''}</span>
                </li>
              );
            })}
          </ol>
        </Block>
      )}

      {/* Guides */}
      {sections.length > 0 && (
        <Block title="Guides" icon={BookOpen} tone="sky">
          {sections.map(s => (
            <Item key={s.id} title={s.title} open={isOpen(s.id)} onToggle={() => toggle(s.id)}>
              {s.content}
            </Item>
          ))}
        </Block>
      )}

      {/* FAQ */}
      {faq.length > 0 && (
        <Block title="Questions fréquentes" icon={HelpCircle} tone="amber">
          {faq.map(f => (
            <Item key={f.q} title={f.q} open={isOpen(f.q)} onToggle={() => toggle(f.q)}>
              <p>{f.a}</p>
            </Item>
          ))}
        </Block>
      )}

      {/* Glossaire */}
      {glossary.length > 0 && (
        <Block title="Glossaire" icon={BookText} tone="violet">
          <dl className="divide-y divide-violet-100">
            {glossary.map(g => (
              <div key={g.term} className="border-l-4 border-violet-300 px-4 py-3 text-sm hover:bg-violet-50/50">
                <dt className="font-semibold text-violet-800">{g.term}</dt>
                <dd className="mt-0.5 text-gray-600">{g.def}</dd>
              </div>
            ))}
          </dl>
        </Block>
      )}

      {nothingFound && (
        <p className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-6 text-center text-sm text-emerald-800">
          Aucun résultat pour « {query} ».
        </p>
      )}

      {/* Contact */}
      <Block title="Besoin d'aide ?" icon={LifeBuoy} tone="emerald">
        <div className="space-y-2 px-4 py-4 text-sm text-gray-600">
          <p>Contactez le support technique : <strong className="text-gray-800">Johary RANDRIANAIVO</strong></p>
          <p className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-emerald-600" />
            <a href="mailto:randrianaivojohary58@gmail.com" className="text-emerald-700 hover:underline">randrianaivojohary58@gmail.com</a>
          </p>
          <p className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-emerald-600" />
            <a href="tel:+261347551308" className="text-emerald-700 hover:underline">+261 34 75 513 08</a>
          </p>
        </div>
      </Block>
    </div>
  );
}