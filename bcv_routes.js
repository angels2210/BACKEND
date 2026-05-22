const router = require('express').Router();
const auth = require('../middleware/auth.middleware');

// ─────────────────────────────────────────────────────────────────────────────
// CACHÉ EN MEMORIA
// ─────────────────────────────────────────────────────────────────────────────
let cache = {
  rate: null,          // último valor obtenido de la API
  manualRate: null,    // override manual del admin
  useManual: false,    // si true, usa manualRate en lugar de la API
  lastFetch: null,     // timestamp del último fetch exitoso
  fechaActualizacion: null
};

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora

// ─────────────────────────────────────────────────────────────────────────────
// FETCH A DOLARAPI
// ─────────────────────────────────────────────────────────────────────────────
async function fetchBcvFromApi() {
  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      signal: AbortSignal.timeout(5000) // timeout 5s
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const rate = data.promedio || data.venta || data.compra;
    if (!rate || isNaN(rate)) throw new Error('Tasa inválida en respuesta');

    cache.rate = parseFloat(rate);
    cache.lastFetch = Date.now();
    cache.fechaActualizacion = data.fechaActualizacion || new Date().toISOString();
    console.log(`[BCV] Tasa actualizada desde API: ${cache.rate} Bs/$`);
    return cache.rate;
  } catch (err) {
    console.warn(`[BCV] Error al consultar dolarapi: ${err.message}`);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/bcv-rate — devuelve la tasa actual
// ─────────────────────────────────────────────────────────────────────────────
router.get('/bcv-rate', async (req, res) => {
  try {
    // Si el admin activó override manual, devolverlo directamente
    if (cache.useManual && cache.manualRate) {
      return res.json({
        rate: cache.manualRate,
        fuente: 'Manual (Admin)',
        fechaActualizacion: cache.fechaActualizacion || new Date().toISOString(),
        manual: true
      });
    }

    // Si el caché está vigente (< 1 hora), devolver el valor cacheado
    const cacheVigente = cache.rate && cache.lastFetch && (Date.now() - cache.lastFetch < CACHE_TTL_MS);
    if (cacheVigente) {
      return res.json({
        rate: cache.rate,
        fuente: 'BCV (DolarApi)',
        fechaActualizacion: cache.fechaActualizacion,
        manual: false
      });
    }

    // Caché expirado → consultar la API
    const rate = await fetchBcvFromApi();

    if (rate) {
      return res.json({
        rate,
        fuente: 'BCV (DolarApi)',
        fechaActualizacion: cache.fechaActualizacion,
        manual: false
      });
    }

    // API falló → usar el último valor conocido (caché vencido pero válido)
    if (cache.rate) {
      console.warn('[BCV] Usando caché vencido como fallback');
      return res.json({
        rate: cache.rate,
        fuente: 'BCV (caché)',
        fechaActualizacion: cache.fechaActualizacion,
        manual: false,
        stale: true
      });
    }

    // Sin ningún valor → error
    res.status(503).json({ message: 'No se pudo obtener la tasa BCV' });
  } catch (err) {
    console.error('[BCV] Error inesperado:', err);
    res.status(500).json({ message: 'Error al obtener tasa BCV' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/bcv-rate — override manual del admin
// ─────────────────────────────────────────────────────────────────────────────
router.put('/bcv-rate', auth, async (req, res) => {
  try {
    const { rate, useManual } = req.body;

    // Si mandan useManual: false, volver a modo automático
    if (useManual === false) {
      cache.useManual = false;
      // Forzar refresh de la API
      await fetchBcvFromApi();
      return res.json({
        message: 'Modo automático activado',
        rate: cache.rate,
        manual: false
      });
    }

    // Validar tasa
    const parsedRate = parseFloat(rate);
    if (!parsedRate || isNaN(parsedRate) || parsedRate <= 0) {
      return res.status(400).json({ message: 'Tasa inválida' });
    }

    cache.manualRate = parsedRate;
    cache.useManual = true;
    cache.fechaActualizacion = new Date().toISOString();

    res.json({
      message: 'Tasa BCV actualizada manualmente',
      rate: parsedRate,
      manual: true
    });
  } catch (err) {
    console.error('[BCV] Error al actualizar tasa:', err);
    res.status(500).json({ message: 'Error al actualizar tasa' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Precalentar el caché al arrancar el servidor
// ─────────────────────────────────────────────────────────────────────────────
fetchBcvFromApi().then(rate => {
  if (rate) console.log(`[BCV] Caché inicial: ${rate} Bs/$`);
  else console.warn('[BCV] No se pudo precalentar el caché');
});

module.exports = router;
