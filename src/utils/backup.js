import { supabase } from '../lib/supabase';

// Tables sauvegardées (dans cet ordre)
export const BACKUP_TABLES = [
  'settings',
  'emplacements',
  'produits',
  'lots',
  'clients',
  'fournisseurs',
  'ventes',
  'lignes_vente',
  'achats',
  'lignes_achat',
  'inventaires',
  'journal'
];

const PAGE_SIZE = 1000; // limite Supabase par requête

// Lit TOUTES les lignes d'une table (par pages de 1000)
async function fetchAllRows(table) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let { data, error } = await supabase
      .from(table)
      .select('*')
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    // Table sans colonne « id » : on relit sans tri
    if (error) {
      ({ data, error } = await supabase.from(table).select('*').range(from, from + PAGE_SIZE - 1));
    }
    if (error) throw error;

    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

/**
 * Télécharge une sauvegarde complète (fichier .json) sur l'ordinateur.
 * @param {(msg: string) => void} [onProgress]
 * @returns {{ filename: string, counts: Record<string, number>, errors: Record<string, string> }}
 */
export async function downloadBackup(onProgress) {
  const data = {};
  const counts = {};
  const errors = {};

  for (const table of BACKUP_TABLES) {
    onProgress?.(table);
    try {
      data[table] = await fetchAllRows(table);
      counts[table] = data[table].length;
    } catch (err) {
      data[table] = [];
      counts[table] = 0;
      errors[table] = err?.message || 'erreur inconnue';
    }
  }

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
  const filename = `sauvegarde_pharmastock_${stamp}.json`;

  const payload = {
    app: 'PHARMASTOCK',
    version: 1,
    createdAt: now.toISOString(),
    counts,
    errors,
    data
  };

  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  return { filename, counts, errors };
}

// =====================================================
// RESTAURATION
// =====================================================
const CHUNK_SIZE = 500;

// Lit et valide un fichier de sauvegarde choisi par l'utilisateur
export async function readBackupFile(file) {
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde valide (JSON illisible).");
  }
  if (parsed?.app !== 'PHARMASTOCK' || typeof parsed.data !== 'object' || !parsed.data) {
    throw new Error("Ce fichier n'est pas une sauvegarde PHARMASTOCK.");
  }
  const counts = {};
  BACKUP_TABLES.forEach(tb => { counts[tb] = Array.isArray(parsed.data[tb]) ? parsed.data[tb].length : 0; });
  return { payload: parsed, counts, createdAt: parsed.createdAt || null };
}

async function upsertInChunks(table, rows) {
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from(table).upsert(chunk);
    if (error) throw error;
  }
}

/**
 * Restaure une sauvegarde : chaque ligne du fichier est réinsérée, ou remplace la ligne
 * qui a le même identifiant. Les lignes créées APRÈS la sauvegarde ne sont pas supprimées.
 * @returns {Record<string,string>} erreurs par table (vide si tout est OK)
 */
export async function restoreBackup(payload, onProgress) {
  const errors = {};
  for (const table of BACKUP_TABLES) {
    const rows = payload?.data?.[table];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    onProgress?.(table);
    try {
      if (table === 'produits') {
        // Un produit peut dépendre d'un autre (produit_base_id) : 1) sans lien, 2) avec lien
        await upsertInChunks(table, rows.map(r => ({ ...r, produit_base_id: null })));
        const linked = rows.filter(r => r.produit_base_id);
        if (linked.length) await upsertInChunks(table, linked);
      } else {
        await upsertInChunks(table, rows);
      }
    } catch (err) {
      errors[table] = err?.message || 'erreur inconnue';
    }
  }
  return errors;
}