// src/utils/dateInternet.js

/**
 * Récupère la date du jour via Internet (WorldTimeAPI).
 * Si le réseau échoue, retombe sur la date locale de l'appareil.
 * @returns {Promise<string>} Date au format 'YYYY-MM-DD'
 */
export async function getInternetDate() {
  try {
    // On demande l'heure spécifique pour Madagascar (ou on utilise l'IP)
    const response = await fetch('https://worldtimeapi.org/api/timezone/Indian/Antananarivo');
    
    if (!response.ok) throw new Error('Erreur réseau');
    
    const data = await response.json();
    
    // L'API renvoie une chaîne ISO (ex: "2026-12-09T15:30:00.123456+03:00")
    // On extrait juste la partie "YYYY-MM-DD"
    return data.datetime.split('T')[0];
  } catch (error) {
    console.warn("⚠️ Impossible de joindre Internet, utilisation de la date locale.", error);
    
    // Plan de secours : date locale de l'ordinateur
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}