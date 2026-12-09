// src/utils/dateInternet.js

/**
 * Récupère la date du jour via Internet (API time.now).
 * Fallback sur la date locale si le réseau échoue.
 * @returns {Promise<string>} Date au format 'YYYY-MM-DD'
 */
export async function getInternetDate() {
  try {
    // ⚡ API time.now : gratuite, sans clé, compatible CORS, plus fiable que worldtimeapi
    const response = await fetch(
      'https://time.now/developer/api/time?timezone=Indian/Antananarivo',
      {
        headers: {
          'Accept': 'application/json',
        },
        // Timeout manuel : si l'API ne répond pas en 3s, on abandonne
        signal: AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined,
      }
    );
    
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    
    const data = await response.json();
    
    // L'API renvoie "datetime": "2026-12-09T15:30:00+03:00"
    // On extrait juste "YYYY-MM-DD"
    return data.datetime.split('T')[0];
  } catch (error) {
    console.warn("⚠️ API temps indisponible, utilisation de la date locale.", error);
    
    // Plan de secours : date locale de l'appareil
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}