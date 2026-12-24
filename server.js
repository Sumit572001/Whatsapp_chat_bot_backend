const express = require('express');
const http = require('http');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const config = require('./src/config/config');
const { WhatsAppService, registerWebSocketClient } = require('./src/services/whatsappService');

// Route imports
const webhookRoutes = require('./src/routes/webhookRoutes');
const simulatorRoutes = require('./src/routes/simulatorRoutes');
const conversationRoutes = require('./src/routes/conversationRoutes');
const projectRoutes = require('./src/routes/projectRoutes');
const ticketRoutes = require('./src/routes/ticketRoutes');
const knowledgeRoutes = require('./src/routes/knowledgeRoutes');
const statsRoutes = require('./src/routes/statsRoutes');
const settingsRoutes = require('./src/routes/settingsRoutes');
const broadcastRoutes = require('./src/routes/broadcastRoutes');
const reportRoutes = require('./src/routes/reportRoutes');
const botFlowRoutes = require('./src/routes/botFlowRoutes');
const projectDocumentRoutes = require('./src/routes/projectDocumentRoutes');
const festivalRoutes = require('./src/routes/festivalRoutes');
const oliverRoutes = require('./src/routes/oliverRoutes');
const authRoutes = require('./src/routes/authRoutes');
const callbackRoutes = require('./src/routes/callbackRoutes');
const siteVisitRoutes = require('./src/routes/siteVisitRoutes');
const FestivalScheduler = require('./src/services/festivalScheduler');

const app = express();
const server = http.createServer(app);

// Setup WebSocket Server for Live Real-Time Dashboard & Simulator Updates
const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  console.log('[WebSocket] Client connected to live events');
  registerWebSocketClient(ws);

  ws.send(JSON.stringify({ type: 'connected', message: 'Connected to WhatsApp Bot Live Gateway' }));

  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg);
      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch (e) {}
  });
});

// Middleware - Allow all origins (including preflight & credentials)
const corsOptions = {
  origin: (origin, callback) => callback(null, true),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  optionsSuccessStatus: 204
};
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use('/public', express.static(require('path').join(__dirname, 'public')));

// Request logger
app.use((req, res, next) => {
  if (!req.url.startsWith('/api/health')) {
    console.log(`[${req.method}] ${req.url}`);
  }
  next();
});

// Mount Routes
app.use('/webhook', webhookRoutes);
app.use('/api/simulator', simulatorRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/knowledge-base', knowledgeRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/broadcast', broadcastRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/bot-flow', botFlowRoutes);
app.use('/api/project-documents', projectDocumentRoutes);
app.use('/api/festivals', festivalRoutes);
app.use('/api/oliver', oliverRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/callbacks', callbackRoutes);
app.use('/api/site-visits', siteVisitRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  const waCreds = WhatsAppService.getWhatsAppCredentials();
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'Nyati AI WhatsApp Business Bot Backend',
    whatsappConfigured: !!(waCreds.phoneNumberId && waCreds.accessToken),
    aiConfigured: !!(config.ai.geminiApiKey || config.ai.openaiApiKey)
  });
});

// Global 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Unhandled Server Error]:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// Start listening
const PORT = config.port || 5000;
server.listen(PORT, () => {
  console.log('====================================================');
  console.log(`🚀 Nyati AI WhatsApp Bot Backend Running!`);
  console.log(`🌐 Server Port: http://localhost:${PORT}`);
  console.log(`📲 Meta Webhook URL: http://localhost:${PORT}/webhook`);
  console.log(`🔌 WebSocket Gateway: ws://localhost:${PORT}`);
  console.log(`🏢 Company: ${config.company.name}`);
  console.log('====================================================');

  // Initialize automated 12:00 AM midnight festival wishing scheduler
  FestivalScheduler.startScheduler();
});

