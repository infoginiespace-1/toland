import express from 'express';
import { config } from './config';
import { router } from './routes';
import { getActiveWhatsAppService, isEvolutionMode } from './services/active-provider';
import { queueWorker } from './services/queue';

const app = express();
app.use(express.json({ limit: '5mb' }));

// Secret authorization middleware enforcing x-bridge-secret header
app.use((req, res, next) => {
  // Allow health check and Evolution webhook without x-bridge-secret header
  if (req.path === '/health' || req.path === '/webhooks/evolution') return next();

  const authHeader = req.headers['x-bridge-secret'];
  if (!authHeader || authHeader !== config.WHATSAPP_BRIDGE_SECRET) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or missing x-bridge-secret header' });
  }
  next();
});

app.use(router);

// Global error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Unhandled Bridge Error]:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(config.PORT, async () => {
  console.log(`[TOLAND Bridge] WhatsApp service listening on port ${config.PORT}`);

  try {
    // 1. Start active WhatsApp provider (Evolution API v2 or Baileys fallback)
    console.log(`[TOLAND Bridge] Active WhatsApp provider: ${isEvolutionMode() ? 'evolution' : 'baileys'}`);
    await getActiveWhatsAppService().start();

    // 2. Start background anti-ban queue worker
    queueWorker.start();

    // 3. Self-keepalive pinger to keep Render free container awake 24/7
    const selfUrl = config.SELF_URL || 'https://toland-whatsapp-bridge.onrender.com';
    setInterval(async () => {
      try {
        const res = await fetch(`${selfUrl}/health`);
        console.log(`[TOLAND Bridge KeepAlive] Self-ping status: ${res.status}`);
      } catch (e: any) {
        console.warn(`[TOLAND Bridge KeepAlive] Self-ping warning:`, e?.message);
      }
    }, 7 * 60 * 1000); // Ping every 7 minutes (Render sleeps after 15 minutes)
  } catch (err) {
    console.error('[TOLAND Bridge] Failed to initialize services on startup:', err);
  }
});

// Graceful shutdown handling for container termination
const shutdown = () => {
  console.log('[TOLAND Bridge] Shutting down gracefully...');
  queueWorker.stop();
  server.close(() => {
    console.log('[TOLAND Bridge] HTTP server closed.');
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
