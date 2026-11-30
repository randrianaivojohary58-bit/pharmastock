// Génère le code d'un produit à partir de son nom.
// Le 1er mot est réduit à 3 lettres, les autres mots sont gardés entiers.
// Ex. « PARACETAMOL SP 125 ML NCPC » → « PAR-SP-125-ML-NCPC »
export function generateCode(name) {
  const words = String(name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // enlève les accents
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')                       // tout séparateur devient un espace
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return '';
  words[0] = words[0].slice(0, 3);
  return words.join('-');
}