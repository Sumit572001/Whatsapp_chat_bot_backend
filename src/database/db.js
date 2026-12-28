const mongoose = require('mongoose');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/config');
const { seedProjects, seedKnowledgeBase, seedTickets, seedConversations } = require('./seedData');
const seedFestivals = require('./seedFestivals');

const mongoUri = config.mongoUri || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/Whatsapp_chatbot';

console.log('[MongoDB] Initializing connection to database: Whatsapp_chatbot...');

// Mongoose Connection
mongoose.connect(mongoUri)
  .then(() => {
    console.log('====================================================');
    console.log('✅ Connected to MongoDB Database: Whatsapp_chatbot');
    console.log(`🌐 MongoDB URI: ${mongoUri.replace(/:[^:@]+@/, ':****@')}`);
    console.log('====================================================');
  })
  .catch((err) => {
    console.error('❌ MongoDB Connection Error:', err.message);
  });

// Define Mongoose Schemas & Models
const UserSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  phone: { type: String, unique: true, required: true },
  name: { type: String, default: 'Customer' },
  email: { type: String, default: '' },
  role: { type: String, default: 'customer' },
  status: { type: String, default: 'active' },
  is_human_takeover: { type: Number, default: 0 },
  notes: { type: String, default: '' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'users' });

const ConversationSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  phone: { type: String, required: true, index: true },
  user_name: { type: String, default: 'Customer' },
  message: { type: String, required: true },
  sender: { type: String, default: 'user' },
  msg_type: { type: String, default: 'text' },
  timestamp: { type: String, default: () => new Date().toISOString() },
  raw_payload: { type: mongoose.Schema.Types.Mixed, default: null }
}, { collection: 'conversations' });

const ProjectSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  code: { type: String, required: true },
  category: { type: String, default: 'Residential' },
  location: { type: String, default: '' },
  progress: { type: Number, default: 0 },
  status: { type: String, default: 'Under Construction' },
  total_units: { type: Number, default: 0 },
  handover_date: { type: String, default: '' },
  rera_number: { type: String, default: '' },
  budget: { type: String, default: '' },
  description: { type: String, default: '' },
  milestones: { type: mongoose.Schema.Types.Mixed, default: [] },
  brochure_url: { type: String, default: '' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'projects' });

const TicketSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  ticket_number: { type: String, unique: true },
  phone: { type: String, required: true },
  customer_name: { type: String, default: 'Customer' },
  project_name: { type: String, default: '' },
  category: { type: String, default: 'General' },
  priority: { type: String, default: 'Medium' },
  status: { type: String, default: 'Open' },
  subject: { type: String, default: '' },
  description: { type: String, default: '' },
  resolution_notes: { type: String, default: '' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'tickets' });

const KnowledgeBaseSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  title: { type: String, required: true },
  category: { type: String, default: 'General' },
  content: { type: String, required: true },
  tags: { type: String, default: '' },
  is_active: { type: Number, default: 1 },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'knowledge_base' });

const ProjectDocumentSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  project_id: { type: String, required: true },
  project_name: { type: String, default: '' },
  filename: { type: String, required: true },
  original_name: { type: String, required: true },
  file_path: { type: String, required: true },
  file_type: { type: String, default: 'application/pdf' },
  file_size: { type: Number, default: 0 },
  extracted_text: { type: String, default: '' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'project_documents' });

const SystemSettingSchema = new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'system_settings' });

const CampaignSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  target_group: { type: String, default: 'All Users' },
  project_name: { type: String, default: null },
  recipient_count: { type: Number, default: 0 },
  status: { type: String, default: 'Completed' },
  created_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'campaigns' });

const FestivalSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  date: { type: String, required: true, index: true },
  month: { type: Number, required: true },
  year: { type: Number, required: true },
  category: { type: String, default: 'Cultural' },
  image_url: { type: String, required: true },
  greeting_message: { type: String, required: true },
  is_active: { type: Number, default: 1 },
  status: { type: String, default: 'Scheduled' },
  scheduled_time: { type: String, default: '00:00' },
  sent_at: { type: String, default: null },
  sent_count: { type: Number, default: 0 },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'festivals' });

// ==================== OLIVER AI SCHEMAS (MongoDB) ====================
const OliverFolderSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  project_id: { type: String, default: 'general' },
  project_name: { type: String, default: 'Custom Project Folder' },
  description: { type: String, default: '' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_folders' });

const OliverDocumentSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  title: { type: String, required: true },
  original_name: { type: String, required: true },
  category: { type: String, default: 'Construction Book' }, // Construction Book, Project Brochure, Technical Spec, Legal/RERA, Presentation
  project_id: { type: String, default: 'general' },
  project_name: { type: String, default: 'Nyati Group General' },
  folder_id: { type: String, default: 'root' },
  folder_name: { type: String, default: 'General (Root)' },
  file_ext: { type: String, default: '' },
  file_type: { type: String, default: 'application/octet-stream' },
  file_size: { type: Number, default: 0 },
  extracted_text: { type: String, default: '' },
  file_base64: { type: String, default: '' }, // Raw file binary persisted directly in MongoDB
  chunk_count: { type: Number, default: 0 },
  word_count: { type: Number, default: 0 },
  is_active: { type: Number, default: 1 },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_documents' });

const OliverWebsiteSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  url: { type: String, required: true },
  title: { type: String, default: '' },
  domain: { type: String, default: '' },
  category: { type: String, default: 'Nyati Website Portal' },
  extracted_text: { type: String, default: '' },
  chunk_count: { type: Number, default: 0 },
  word_count: { type: Number, default: 0 },
  status: { type: String, default: 'Indexed' },
  is_active: { type: Number, default: 1 },
  last_crawled_at: { type: String, default: () => new Date().toISOString() },
  created_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_websites' });

const OliverChunkSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  source_id: { type: String, required: true, index: true },
  source_type: { type: String, required: true }, // 'document' | 'website' | 'project_doc' | 'kb'
  source_title: { type: String, default: '' },
  category: { type: String, default: '' },
  project_id: { type: String, default: 'general' },
  chunk_index: { type: Number, default: 0 },
  content: { type: String, required: true },
  tokens: { type: [String], default: [] },
  char_count: { type: Number, default: 0 },
  created_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_chunks' });

const OliverTrainingExampleSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  question: { type: String, required: true },
  ideal_answer: { type: String, required: true },
  intent_tag: { type: String, default: 'General' },
  priority_weight: { type: Number, default: 5 },
  source_note: { type: String, default: 'Admin Trainer' },
  is_active: { type: Number, default: 1 },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_training_examples' });

const OliverChatHistorySchema = new mongoose.Schema({
  id: { type: String, unique: true },
  role: { type: String, required: true }, // 'admin' | 'oliver'
  message: { type: String, required: true },
  citations: { type: mongoose.Schema.Types.Mixed, default: [] },
  algorithm_metrics: { type: mongoose.Schema.Types.Mixed, default: null },
  timestamp: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_chat_history' });

// ==================== ADMIN AUTH SCHEMAS (MongoDB) ====================
const AdminUserSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  userId: { type: String, unique: true, required: true },
  passwordHash: { type: String, required: true },
  name: { type: String, default: 'Sumit Verma' },
  role: { type: String, default: 'Nyati Group Admin' },
  last_login_at: { type: String, default: null },
  created_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'admin_users' });

const AdminSessionSchema = new mongoose.Schema({
  token: { type: String, unique: true, required: true },
  userId: { type: String, required: true },
  name: { type: String, default: 'Sumit Verma' },
  role: { type: String, default: 'Nyati Group Admin' },
  created_at: { type: String, default: () => new Date().toISOString() },
  expires_at: { type: String, required: true }
}, { collection: 'admin_sessions' });

// ==================== OLIVER DATA SECTIONS (Algorithm: Sales/Human, Technical) ====================
const OliverDataItemSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  section: { type: String, required: true, index: true }, // 'sales' | 'human' | 'technical'
  parent_group: { type: String, default: 'algorithm' }, // 'algorithm' | 'technical'
  item_type: { type: String, required: true }, // 'instruction' | 'context'
  title: { type: String, required: true },
  content: { type: String, required: true },
  priority_keywords: { type: String, default: '' },
  file_name: { type: String, default: '' },
  file_ext: { type: String, default: '' },
  file_size: { type: Number, default: 0 },
  is_active: { type: Number, default: 1 },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'oliver_data_items' });

const UserModel = mongoose.model('User', UserSchema);
const ConversationModel = mongoose.model('Conversation', ConversationSchema);
const ProjectModel = mongoose.model('Project', ProjectSchema);
const TicketModel = mongoose.model('Ticket', TicketSchema);
const KnowledgeBaseModel = mongoose.model('KnowledgeBase', KnowledgeBaseSchema);
const ProjectDocumentModel = mongoose.model('ProjectDocument', ProjectDocumentSchema);
const SystemSettingModel = mongoose.model('SystemSetting', SystemSettingSchema);
const CampaignModel = mongoose.model('Campaign', CampaignSchema);
const FestivalModel = mongoose.model('Festival', FestivalSchema);
const OliverFolderModel = mongoose.model('OliverFolder', OliverFolderSchema);
const OliverDocumentModel = mongoose.model('OliverDocument', OliverDocumentSchema);
const OliverWebsiteModel = mongoose.model('OliverWebsite', OliverWebsiteSchema);
const OliverChunkModel = mongoose.model('OliverChunk', OliverChunkSchema);
const OliverTrainingExampleModel = mongoose.model('OliverTrainingExample', OliverTrainingExampleSchema);
const OliverChatHistoryModel = mongoose.model('OliverChatHistory', OliverChatHistorySchema);
const AdminUserModel = mongoose.model('AdminUser', AdminUserSchema);
const AdminSessionModel = mongoose.model('AdminSession', AdminSessionSchema);
const OliverDataItemModel = mongoose.model('OliverDataItem', OliverDataItemSchema);

const SiteVisitSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  visit_ref: { type: String, required: true },
  otp: { type: String, required: true },
  customer_name: { type: String, default: 'Customer' },
  customer_phone: { type: String, required: true },
  site_name: { type: String, default: 'General Site Visit' },
  visit_date: { type: String, default: 'Date Pending' },
  status: { type: String, default: 'OTP Generated' }, // 'OTP Generated' | 'Sent to Sales' | 'Verified'
  assigned_sales_id: { type: String, default: null },
  assigned_sales_name: { type: String, default: null },
  assigned_sales_phone: { type: String, default: null },
  sent_to_sales_at: { type: String, default: null },
  verified_at: { type: String, default: null },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'site_visits' });

const SalesContactSchema = new mongoose.Schema({
  id: { type: String, unique: true },
  name: { type: String, required: true },
  phone: { type: String, required: true },
  site_name: { type: String, required: true },
  role: { type: String, default: 'Site Sales Executive' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { collection: 'sales_contacts' });

const SiteVisitModel = mongoose.model('SiteVisit', SiteVisitSchema);
const SalesContactModel = mongoose.model('SalesContact', SalesContactSchema);

function hashAdminPassword(password) {
  return crypto.createHash('sha256').update('nyati_salt_2026:' + String(password)).digest('hex');
}

// In-Memory Fast Cache for sub-millisecond responses & synchronous callers
const cache = {
  users: new Map(),
  conversations: [],
  projects: new Map(),
  tickets: new Map(),
  knowledgeBase: new Map(),
  projectDocuments: new Map(),
  settings: new Map(),
  campaigns: [],
  festivals: new Map(),
  oliverFolders: new Map(),
  oliverDocuments: new Map(),
  oliverWebsites: new Map(),
  oliverChunks: [],
  oliverTrainingExamples: new Map(),
  oliverChatHistory: [],
  oliverDataItems: new Map(),
  adminUsers: new Map(),
  adminSessions: new Map(),
  siteVisits: new Map(),
  salesContacts: new Map(),
  isLoaded: false
};

// Initial synchronization from MongoDB into memory
async function loadCacheFromMongo() {
  try {
    const [
      users,
      conversations,
      projects,
      tickets,
      knowledgeDocs,
      projectDocs,
      settings,
      campaigns,
      festivals,
      oliverFolders,
      oliverDocuments,
      oliverWebsites,
      oliverChunks,
      oliverTrainingExamples,
      oliverChatHistory,
      oliverDataItems,
      adminUsers,
      adminSessions,
      siteVisits,
      salesContacts
    ] = await Promise.all([
      UserModel.find({}).lean(),
      ConversationModel.find({}).sort({ timestamp: 1 }).lean(),
      ProjectModel.find({}).lean(),
      TicketModel.find({}).sort({ created_at: -1 }).lean(),
      KnowledgeBaseModel.find({}).lean(),
      ProjectDocumentModel.find({}).lean(),
      SystemSettingModel.find({}).lean(),
      CampaignModel.find({}).sort({ created_at: -1 }).lean(),
      FestivalModel.find({}).sort({ date: 1 }).lean(),
      OliverFolderModel.find({}).lean(),
      OliverDocumentModel.find({}, { file_base64: 0 }).lean(),
      OliverWebsiteModel.find({}).lean(),
      OliverChunkModel.find({}).lean(),
      OliverTrainingExampleModel.find({}).lean(),
      OliverChatHistoryModel.find({}).sort({ timestamp: 1 }).lean(),
      OliverDataItemModel.find({}).lean(),
      AdminUserModel.find({}).lean(),
      AdminSessionModel.find({}).lean(),
      SiteVisitModel.find({}).sort({ created_at: -1 }).lean(),
      SalesContactModel.find({}).sort({ created_at: -1 }).lean()
    ]);

    cache.siteVisits.clear();
    for (const sv of siteVisits) cache.siteVisits.set(sv.id, sv);

    cache.salesContacts.clear();
    for (const sc of salesContacts) cache.salesContacts.set(sc.id, sc);

    cache.users.clear();
    for (const u of users) cache.users.set(u.phone, u);

    cache.conversations = conversations;

    cache.projects.clear();
    for (const p of projects) cache.projects.set(p.id, p);

    cache.tickets.clear();
    for (const t of tickets) cache.tickets.set(t.id, t);

    cache.knowledgeBase.clear();
    for (const k of knowledgeDocs) cache.knowledgeBase.set(k.id, k);

    cache.projectDocuments.clear();
    for (const d of projectDocs) cache.projectDocuments.set(d.id, d);

    cache.settings.clear();
    for (const s of settings) cache.settings.set(s.key, s.value);

    cache.campaigns = campaigns;

    cache.festivals.clear();
    for (const f of festivals) cache.festivals.set(f.id, f);

    cache.oliverFolders.clear();
    for (const ofol of oliverFolders) cache.oliverFolders.set(ofol.id, ofol);

    cache.oliverDocuments.clear();
    for (const od of oliverDocuments) cache.oliverDocuments.set(od.id, od);

    cache.oliverWebsites.clear();
    for (const ow of oliverWebsites) cache.oliverWebsites.set(ow.id, ow);

    cache.oliverChunks = oliverChunks;

    cache.oliverTrainingExamples.clear();
    for (const ot of oliverTrainingExamples) cache.oliverTrainingExamples.set(ot.id, ot);

    cache.oliverChatHistory = oliverChatHistory;

    cache.oliverDataItems.clear();
    for (const odi of oliverDataItems) cache.oliverDataItems.set(odi.id, odi);

    cache.adminUsers.clear();
    for (const au of adminUsers) cache.adminUsers.set(au.userId, au);

    cache.adminSessions.clear();
    for (const as of adminSessions) cache.adminSessions.set(as.token, as);

    cache.isLoaded = true;

    // Seed defaults if empty
    await seedIfEmpty();

    console.log(`[MongoDB] Cache synchronized: ${cache.projects.size} projects, ${cache.conversations.length} conversations, ${cache.festivals.size} festivals, ${cache.oliverDocuments.size} Oliver docs, ${cache.oliverChunks.length} Oliver chunks.`);
  } catch (err) {
    console.error('[MongoDB] Error loading cache:', err.message);
  }
}

// Seed default real estate projects and festivals if MongoDB is fresh
async function seedIfEmpty() {
  const now = new Date().toISOString();

  // Projects
  if (cache.projects.size === 0) {
    console.log('[MongoDB] Seeding default Nyati projects...');
    for (const p of seedProjects) {
      const milestones = typeof p.milestones === 'string' ? JSON.parse(p.milestones || '[]') : (p.milestones || []);
      const doc = { ...p, milestones, created_at: now, updated_at: now };
      cache.projects.set(p.id, doc);
      await ProjectModel.updateOne({ id: p.id }, { $set: doc }, { upsert: true }).catch(() => {});
    }
  }

  // Knowledge Base
  if (cache.knowledgeBase.size === 0) {
    console.log('[MongoDB] Seeding default Knowledge Base...');
    for (let i = 0; i < seedKnowledgeBase.length; i++) {
      const k = seedKnowledgeBase[i];
      const id = 'kb-' + (i + 1);
      const doc = { id, title: k.title, category: k.category, content: k.content, tags: k.tags, is_active: 1, created_at: now, updated_at: now };
      cache.knowledgeBase.set(id, doc);
      await KnowledgeBaseModel.updateOne({ id }, { $set: doc }, { upsert: true }).catch(() => {});
    }
  }

  // Tickets
  if (cache.tickets.size === 0) {
    for (let i = 0; i < seedTickets.length; i++) {
      const t = seedTickets[i];
      const id = 'ticket-' + (i + 1);
      const doc = { ...t, id, created_at: now, updated_at: now };
      cache.tickets.set(id, doc);
      await TicketModel.updateOne({ id }, { $set: doc }, { upsert: true }).catch(() => {});
    }
  }

  // Festivals
  if (cache.festivals.size === 0) {
    console.log('[MongoDB] Seeding Festivals & Auto-Wish Calendar...');
    for (const f of seedFestivals) {
      const doc = { ...f, created_at: now, updated_at: now };
      cache.festivals.set(f.id, doc);
      await FestivalModel.updateOne({ id: f.id }, { $set: doc }, { upsert: true }).catch(() => {});
    }
  }

  // Seed default sample documents
  if (cache.projectDocuments.size === 0) {
    const sampleDocs = [
      {
        id: 'doc-elysia-1',
        project_id: 'proj-1',
        project_name: 'Nyati Elysia Luxury Towers',
        filename: 'Nyati_Elysia_Master_Brochure_FloorPlans.pdf',
        original_name: 'Nyati Elysia - Master Brochure & Floor Plans.pdf',
        file_path: 'uploads/project_docs/Nyati_Elysia_Master_Brochure_FloorPlans.pdf',
        file_type: 'application/pdf',
        file_size: 4820150,
        extracted_text: `PROJECT SPECIFICATION SHEET: NYATI ELYSIA LUXURY TOWERS
Location: Kharadi, Pune, Maharashtra
MahaRERA Registration No: P52100001345

1. CONFIGURATIONS & CARPET AREAS:
- 3 BHK Sky Residence (Type A): 1,285 sq.ft carpet area + 140 sq.ft private river-view sundeck.
- 3 BHK Premium Suite (Type B): 1,420 sq.ft carpet area + 165 sq.ft sundeck.
- 4 BHK Ultra-Sky Villa: 2,150 sq.ft carpet area + 280 sq.ft double-height landscaped terrace.

2. PRICING & PAYMENT STRUCTURE:
- 3 BHK Luxury Residences start from ₹1.65 Crores* onwards (all inclusive of basic cost & covered car parking).
- 4 BHK Sky Villas start from ₹2.85 Crores* onwards.
- Booking Token Amount: ₹2,00,000 only.
- Construction-Linked Payment Plan (CLP): 10% on booking, 10% on agreement, 10% on slab completion, balance on possession.
- Pre-approved Home Loans: State Bank of India (SBI), HDFC Bank, ICICI Bank, and Axis Bank with zero processing fees.

3. WORLD-CLASS AMENITIES & SPECIFICATIONS:
- 52-storey high-rise towers with panoramic view of Mula-Mutha river.
- Olympic-length rooftop infinity swimming pool with temperature control.
- 45,000 sq.ft Clubhouse 'Club Elysium' featuring indoor badminton courts, squash court, digital golf simulator, and 60-seater mini-theatre.
- Italian marble flooring in living & dining areas; imported engineered wooden flooring in master bedroom.
- Smart Home Automation: IoT-enabled mood lighting, automated curtains, biometric digital door lock, and video door phone.
- Green Certification: IGBC Platinum Green Building certified with 100% solar water heating, organic waste converter, and rainwater harvesting.

4. HANDOVER & POSSESSION TIMELINE:
- Structural Slab completed up to 45th floor.
- Expected Completion & Handover: December 2027 with RERA Occupancy Certificate (OC).`,
        created_at: now,
        updated_at: now
      },
      {
        id: 'doc-emerald-1',
        project_id: 'proj-2',
        project_name: 'Nyati Emerald Greens Estate',
        filename: 'Nyati_Emerald_Pricing_Carpet_Area_Guide.pdf',
        original_name: 'Nyati Emerald - Pricing & Carpet Area Guide.pdf',
        file_path: 'uploads/project_docs/Nyati_Emerald_Pricing_Carpet_Area_Guide.pdf',
        file_type: 'application/pdf',
        file_size: 3240890,
        extracted_text: `PROJECT SPECIFICATION SHEET: NYATI EMERALD GREENS ESTATE
Location: Baner, Pune, Maharashtra
MahaRERA Registration No: P52100002981

1. CONFIGURATIONS & CARPET SIZES:
- 1 BHK Smart Garden Home: 485 sq.ft carpet area + balcony.
- 2 BHK Comfort Residence: 745 sq.ft carpet area + 85 sq.ft utility deck.
- 2 BHK Grand Suite: 860 sq.ft carpet area + 110 sq.ft double balcony.

2. PRICE LIST & PAYMENT OFFERS:
- 1 BHK starting price: ₹48 Lakhs* onwards.
- 2 BHK Comfort starting price: ₹78 Lakhs* onwards.
- 2 BHK Grand starting price: ₹92 Lakhs* onwards.
- Festive Booking Offer: Modular Kitchen & Split ACs included for first 25 bookings.
- Maintenance Deposit: ₹2.50 per sq.ft monthly for first 24 months.

3. AMENITIES:
- 80% open landscaped green space with 500+ indigenous trees.
- 3-tier gated security with automated RFID boom barriers and 24/7 CCTV surveillance.
- State-of-the-art gymnasium, yoga pavilion, cricket net pitch, and children's sensory play park.
- High-speed Otis elevators with power backup.

4. POSSESSION & STATUS:
- Current construction status: 92% completed (Finishing phase).
- Handover Date: June 2027.`,
        created_at: now,
        updated_at: now
      }
    ];

    for (const d of sampleDocs) {
      cache.projectDocuments.set(d.id, d);
      await ProjectDocumentModel.updateOne({ id: d.id }, { $set: d }, { upsert: true }).catch(() => {});
    }
  }

  // Ensure Gemini API Key in settings
  if (process.env.GEMINI_API_KEY && !cache.settings.has('gemini_api_key')) {
    cache.settings.set('gemini_api_key', process.env.GEMINI_API_KEY);
    await SystemSettingModel.updateOne(
      { key: 'gemini_api_key' },
      { $set: { key: 'gemini_api_key', value: process.env.GEMINI_API_KEY, updated_at: now } },
      { upsert: true }
    ).catch(() => {});
  }

  // Ensure default executive admin user ('admin' / 'CEO') in MongoDB
  if (!cache.adminUsers.has('admin')) {
    const defaultAdmin = {
      id: 'adm-default-1',
      userId: 'admin',
      passwordHash: hashAdminPassword('CEO'),
      name: 'Sumit Verma',
      role: 'CEO & Admin — Nyati Group',
      last_login_at: null,
      created_at: now
    };
    cache.adminUsers.set('admin', defaultAdmin);
    await AdminUserModel.updateOne(
      { userId: 'admin' },
      { $set: defaultAdmin },
      { upsert: true }
    ).catch(() => {});
    console.log('[MongoDB] Seeded Admin account ("admin") into Whatsapp_chatbot.admin_users.');
  }

  // Seed 6 realistic dummy Callback Requests once so the Call Back section has test/demo entries
  const existingCallbacksCount = Array.from(cache.tickets.values()).filter(
    (t) => t.category === 'Callback Request'
  ).length;
  if (!cache.settings.has('callbacks_demo_seeded') && existingCallbacksCount <= 1) {
    const baseMs = Date.now();
    const baseTicketCount = cache.tickets.size;
    const demoCallbacks = [
      {
        id: 'cb-demo-1',
        phone: '919822014510',
        customer_name: 'Aarav Deshmukh',
        project_name: 'Nyati Elysia',
        status: 'Open',
        resolution_notes: '',
        offsetMins: 15
      },
      {
        id: 'cb-demo-2',
        phone: '919823447821',
        customer_name: 'Priya Kulkarni',
        project_name: 'Nyati Exuberance IV',
        status: 'Open',
        resolution_notes: '',
        offsetMins: 42
      },
      {
        id: 'cb-demo-3',
        phone: '919765112390',
        customer_name: 'Rohan Joshi',
        project_name: 'Nyati Esteban II',
        status: 'Open',
        resolution_notes: '',
        offsetMins: 95
      },
      {
        id: 'cb-demo-4',
        phone: '919922334455',
        customer_name: 'Sneha Patil',
        project_name: 'Nyati Emerald III',
        status: 'Open',
        resolution_notes: '',
        offsetMins: 150
      },
      {
        id: 'cb-demo-5',
        phone: '919811223344',
        customer_name: 'Vikramaditya Mehta',
        project_name: 'Nyati Evoque',
        status: 'In Progress',
        resolution_notes: '[Sent template "End of Day Follow-up"]: Namaste Vikramaditya Mehta, kal subah 10:00 AM hamari team aapko priority par call karegi!',
        offsetMins: 210
      },
      {
        id: 'cb-demo-6',
        phone: '919890556677',
        customer_name: 'Ananya Gokhale',
        project_name: 'Nyati Equinox I',
        status: 'Resolved',
        resolution_notes: 'Spoke with customer on phone and shared 3 BHK floor plan details.',
        offsetMins: 320
      }
    ];

    for (let i = 0; i < demoCallbacks.length; i++) {
      const d = demoCallbacks[i];
      if (cache.tickets.has(d.id)) continue;
      const createdAt = new Date(baseMs - d.offsetMins * 60 * 1000).toISOString();
      const ticketNumber = 'TCK-' + String(baseTicketCount + i + 1).padStart(4, '0');
      const ticketDoc = {
        id: d.id,
        ticket_number: ticketNumber,
        phone: d.phone,
        customer_name: d.customer_name,
        project_name: d.project_name,
        category: 'Callback Request',
        priority: 'High',
        status: d.status,
        subject: `📞 Callback Request: ${d.customer_name}`,
        description: `Customer "${d.customer_name}" (${d.phone}) clicked "Request for Callback" on WhatsApp for ${d.project_name}.`,
        resolution_notes: d.resolution_notes,
        created_at: createdAt,
        updated_at: createdAt
      };
      cache.tickets.set(ticketDoc.id, ticketDoc);
      await TicketModel.updateOne({ id: ticketDoc.id }, { $set: ticketDoc }, { upsert: true }).catch(() => {});
    }

    cache.settings.set('callbacks_demo_seeded', 'true');
    await SystemSettingModel.updateOne(
      { key: 'callbacks_demo_seeded' },
      { $set: { key: 'callbacks_demo_seeded', value: 'true', updated_at: now } },
      { upsert: true }
    ).catch(() => {});
    console.log('[MongoDB] Seeded 6 sample Callback Requests for Call Back section.');
  }

  // Seed 5 dummy Site Visits & OTP + 4 Site Sales Contacts once
  if (!cache.settings.has('site_visits_demo_seeded') && cache.siteVisits.size === 0) {
    const baseMs = Date.now();
    const demoSalesContacts = [
      { id: 'sc-demo-1', name: 'Amit Kulkarni', phone: '919823011122', site_name: 'Nyati Elysia Luxury Towers', role: 'Senior Site Sales Manager' },
      { id: 'sc-demo-2', name: 'Neha Deshpande', phone: '919823022233', site_name: 'Nyati Exuberance IV', role: 'Site Sales Executive' },
      { id: 'sc-demo-3', name: 'Saurabh Patil', phone: '919823033344', site_name: 'Nyati Elenor', role: 'Site Relationship Manager' },
      { id: 'sc-demo-4', name: 'Kiran Joshi', phone: '919823044455', site_name: 'Nyati Emerald III', role: 'Site Sales Executive' }
    ];

    if (cache.salesContacts.size === 0) {
      for (const sc of demoSalesContacts) {
        const contactDoc = { ...sc, created_at: now, updated_at: now };
        cache.salesContacts.set(contactDoc.id, contactDoc);
        await SalesContactModel.updateOne({ id: contactDoc.id }, { $set: contactDoc }, { upsert: true }).catch(() => {});
      }
    }

    const demoVisits = [
      {
        id: 'visit-demo-1',
        visit_ref: 'SV-0001',
        otp: '482915',
        customer_name: 'Siddharth Rao',
        customer_phone: '919850123401',
        site_name: 'Nyati Elysia Luxury Towers',
        visit_date: 'Tomorrow, 11:00 AM',
        status: 'OTP Generated',
        assigned_sales_id: null,
        assigned_sales_name: null,
        assigned_sales_phone: null,
        sent_to_sales_at: null,
        verified_at: null,
        offsetMins: 20
      },
      {
        id: 'visit-demo-2',
        visit_ref: 'SV-0002',
        otp: '739204',
        customer_name: 'Meera Nair',
        customer_phone: '919850123402',
        site_name: 'Nyati Exuberance IV',
        visit_date: 'Saturday, 4:30 PM',
        status: 'OTP Generated',
        assigned_sales_id: null,
        assigned_sales_name: null,
        assigned_sales_phone: null,
        sent_to_sales_at: null,
        verified_at: null,
        offsetMins: 55
      },
      {
        id: 'visit-demo-3',
        visit_ref: 'SV-0003',
        otp: '615839',
        customer_name: 'Pranav Chavan',
        customer_phone: '919850123403',
        site_name: 'Nyati Elenor',
        visit_date: 'Sunday, 10:30 AM',
        status: 'OTP Generated',
        assigned_sales_id: null,
        assigned_sales_name: null,
        assigned_sales_phone: null,
        sent_to_sales_at: null,
        verified_at: null,
        offsetMins: 110
      },
      {
        id: 'visit-demo-4',
        visit_ref: 'SV-0004',
        otp: '904512',
        customer_name: 'Aditi Shah',
        customer_phone: '919850123404',
        site_name: 'Nyati Elysia Luxury Towers',
        visit_date: '26 Dec, 12:00 PM',
        status: 'Sent to Sales',
        assigned_sales_id: 'sc-demo-1',
        assigned_sales_name: 'Amit Kulkarni',
        assigned_sales_phone: '919823011122',
        sent_to_sales_at: new Date(baseMs - 90 * 60 * 1000).toISOString(),
        verified_at: null,
        offsetMins: 180
      },
      {
        id: 'visit-demo-5',
        visit_ref: 'SV-0005',
        otp: '358167',
        customer_name: 'Harshvardhan Bhosale',
        customer_phone: '919850123405',
        site_name: 'Nyati Emerald III',
        visit_date: 'Yesterday, 3:00 PM',
        status: 'Verified',
        assigned_sales_id: 'sc-demo-4',
        assigned_sales_name: 'Kiran Joshi',
        assigned_sales_phone: '919823044455',
        sent_to_sales_at: new Date(baseMs - 1500 * 60 * 1000).toISOString(),
        verified_at: new Date(baseMs - 1200 * 60 * 1000).toISOString(),
        offsetMins: 1600
      }
    ];

    for (const v of demoVisits) {
      const createdAt = new Date(baseMs - v.offsetMins * 60 * 1000).toISOString();
      const visitDoc = {
        id: v.id,
        visit_ref: v.visit_ref,
        otp: v.otp,
        customer_name: v.customer_name,
        customer_phone: v.customer_phone,
        site_name: v.site_name,
        visit_date: v.visit_date,
        status: v.status,
        assigned_sales_id: v.assigned_sales_id,
        assigned_sales_name: v.assigned_sales_name,
        assigned_sales_phone: v.assigned_sales_phone,
        sent_to_sales_at: v.sent_to_sales_at,
        verified_at: v.verified_at,
        created_at: createdAt,
        updated_at: createdAt
      };
      cache.siteVisits.set(visitDoc.id, visitDoc);
      await SiteVisitModel.updateOne({ id: visitDoc.id }, { $set: visitDoc }, { upsert: true }).catch(() => {});
    }

    cache.settings.set('site_visits_demo_seeded', 'true');
    await SystemSettingModel.updateOne(
      { key: 'site_visits_demo_seeded' },
      { $set: { key: 'site_visits_demo_seeded', value: 'true', updated_at: now } },
      { upsert: true }
    ).catch(() => {});
    console.log('[MongoDB] Seeded 5 sample Site Visits & OTP + 4 Site Sales Contacts.');
  }
}

// Trigger initial cache loading
if (mongoose.connection.readyState === 1) {
  loadCacheFromMongo();
} else {
  mongoose.connection.once('open', () => {
    loadCacheFromMongo();
  });
}

// Export Database Operations (100% Compatible with existing callers & async/sync)
const dbOperations = {
  mongoose,
  isMongoConnected: () => mongoose.connection.readyState === 1,

  // Users
  getAllUsers: () => {
    return Array.from(cache.users.values());
  },
  getUserByPhone: (phone) => {
    return cache.users.get(phone) || null;
  },
  upsertUser: (phone, name = 'Customer') => {
    const now = new Date().toISOString();
    let existing = cache.users.get(phone);
    if (!existing) {
      const id = 'usr-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
      existing = {
        id,
        phone,
        name,
        email: '',
        role: 'customer',
        status: 'active',
        is_human_takeover: 0,
        notes: '',
        created_at: now,
        updated_at: now
      };
      cache.users.set(phone, existing);
      UserModel.create(existing).catch(e => console.warn('[Mongo] Error creating user:', e.message));
    } else {
      if (name && name !== 'Customer' && existing.name !== name) {
        existing.name = name;
        existing.updated_at = now;
        cache.users.set(phone, existing);
        UserModel.updateOne({ phone }, { $set: { name, updated_at: now } }).catch(() => {});
      }
    }
    return existing;
  },
  updateUserTakeover: (phone, isTakeover) => {
    const now = new Date().toISOString();
    const existing = cache.users.get(phone);
    if (existing) {
      existing.is_human_takeover = isTakeover ? 1 : 0;
      existing.updated_at = now;
      UserModel.updateOne({ phone }, { $set: { is_human_takeover: existing.is_human_takeover, updated_at: now } }).catch(() => {});
      return existing;
    }
    return null;
  },
  setHumanTakeover: (phone, isTakeover) => {
    return dbOperations.updateUserTakeover(phone, isTakeover);
  },

  // Conversations
  addMessage: (data) => {
    const id = 'msg-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5);
    const now = new Date().toISOString();
    const newMsg = {
      id,
      phone: data.phone,
      user_name: data.userName || 'Customer',
      message: data.message,
      sender: data.sender || 'bot',
      msg_type: data.msgType || 'text',
      timestamp: now,
      raw_payload: data.rawPayload ? (typeof data.rawPayload === 'object' ? data.rawPayload : JSON.parse(data.rawPayload)) : null
    };

    cache.conversations.push(newMsg);
    ConversationModel.create(newMsg).catch(e => console.warn('[Mongo] Error creating conversation:', e.message));

    return newMsg;
  },
  getConversationHistory: (phone, limit = 50) => {
    const history = cache.conversations.filter(c => c.phone === phone);
    return history.slice(-limit);
  },
  clearConversationHistory: (phone) => {
    const cleanPhone = String(phone || '').replace(/[^0-9]/g, '');
    cache.conversations = cache.conversations.filter(c => c.phone !== cleanPhone && c.phone !== phone);
    ConversationModel.deleteMany({ phone: { $in: [cleanPhone, phone] } }).catch(e =>
      console.warn('[Mongo] Error clearing conversation history:', e.message)
    );
    return true;
  },
  getAllConversations: (limit = 100) => {
    return cache.conversations.slice(-limit).reverse();
  },
  getRecentChatsSummary: () => {
    const map = new Map();
    for (const c of cache.conversations) {
      map.set(c.phone, c);
    }
    const result = [];
    for (const [phone, lastMsg] of map.entries()) {
      const user = cache.users.get(phone) || { name: lastMsg.user_name || 'Customer', is_human_takeover: 0 };
      const unreadCount = cache.conversations.filter(c => c.phone === phone && c.sender === 'user').length;
      result.push({
        phone,
        name: user.name,
        lastMessage: lastMsg.message,
        lastTimestamp: lastMsg.timestamp,
        isHumanTakeover: user.is_human_takeover,
        unreadCount
      });
    }
    return result.sort((a, b) => b.lastTimestamp.localeCompare(a.lastTimestamp));
  },
  getRecentConversationsList: () => {
    const map = new Map();
    for (const c of cache.conversations) {
      map.set(c.phone, c);
    }
    const result = [];
    for (const [phone, lastMsg] of map.entries()) {
      const user = cache.users.get(phone) || { name: lastMsg.user_name || 'Customer', is_human_takeover: 0 };
      const unreadCount = cache.conversations.filter(c => c.phone === phone && c.sender === 'user').length;
      result.push({
        phone,
        name: user.name,
        last_message: lastMsg.message,
        last_sender: lastMsg.sender,
        last_timestamp: lastMsg.timestamp,
        is_human_takeover: user.is_human_takeover ? 1 : 0,
        unread_count: unreadCount
      });
    }
    return result.sort((a, b) => String(b.last_timestamp || '').localeCompare(String(a.last_timestamp || '')));
  },

  // Projects
  getAllProjects: () => {
    return Array.from(cache.projects.values());
  },
  getProjectById: (id) => {
    return cache.projects.get(id) || null;
  },
  getProjectByIdOrCode: (identifier) => {
    const lower = identifier.toLowerCase();
    for (const p of cache.projects.values()) {
      if (p.id.toLowerCase() === lower || p.code.toLowerCase() === lower || p.name.toLowerCase() === lower) {
        return p;
      }
    }
    return null;
  },
  createProject: (data) => {
    const id = data.id || ('proj-' + Date.now());
    const now = new Date().toISOString();
    const newProj = {
      id,
      name: data.name,
      code: data.code || ('NYATI-' + id.substring(5).toUpperCase()),
      category: data.category || 'Residential',
      location: data.location || '',
      progress: parseInt(data.progress || 0, 10),
      status: data.status || 'Under Construction',
      total_units: parseInt(data.total_units || 0, 10),
      handover_date: data.handover_date || '',
      rera_number: data.rera_number || '',
      budget: data.budget || '',
      description: data.description || '',
      milestones: Array.isArray(data.milestones) ? data.milestones : (typeof data.milestones === 'string' ? JSON.parse(data.milestones) : []),
      brochure_url: data.brochure_url || '',
      created_at: now,
      updated_at: now
    };

    cache.projects.set(id, newProj);
    ProjectModel.create(newProj).catch(e => console.warn('[Mongo] Error creating project:', e.message));
    return id;
  },
  updateProject: (id, data) => {
    const existing = cache.projects.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    const updated = {
      ...existing,
      name: data.name !== undefined ? data.name : existing.name,
      category: data.category !== undefined ? data.category : existing.category,
      location: data.location !== undefined ? data.location : existing.location,
      progress: data.progress !== undefined ? parseInt(data.progress, 10) : existing.progress,
      status: data.status !== undefined ? data.status : existing.status,
      total_units: data.total_units !== undefined ? parseInt(data.total_units, 10) : existing.total_units,
      handover_date: data.handover_date !== undefined ? data.handover_date : existing.handover_date,
      rera_number: data.rera_number !== undefined ? data.rera_number : existing.rera_number,
      budget: data.budget !== undefined ? data.budget : existing.budget,
      description: data.description !== undefined ? data.description : existing.description,
      milestones: data.milestones !== undefined ? (Array.isArray(data.milestones) ? data.milestones : JSON.parse(data.milestones)) : existing.milestones,
      brochure_url: data.brochure_url !== undefined ? data.brochure_url : existing.brochure_url,
      updated_at: now
    };

    cache.projects.set(id, updated);
    ProjectModel.updateOne({ id }, { $set: updated }).catch(e => console.warn('[Mongo] Error updating project:', e.message));
    return updated;
  },
  deleteProject: (id) => {
    const existing = cache.projects.get(id);
    cache.projects.delete(id);
    ProjectModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting project:', e.message));
    return existing;
  },

  // Tickets
  createTicket: (data) => {
    const id = data.id || ('ticket-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const count = cache.tickets.size + 1;
    const ticket_number = data.ticket_number || ('TCK-' + String(count).padStart(4, '0'));
    const now = new Date().toISOString();

    const newTicket = {
      id,
      ticket_number,
      phone: data.phone,
      customer_name: data.customer_name || 'Customer',
      project_name: data.project_name || '',
      category: data.category || 'General',
      priority: data.priority || 'Medium',
      status: 'Open',
      subject: data.subject || 'WhatsApp Inquiry',
      description: data.description || '',
      resolution_notes: '',
      created_at: now,
      updated_at: now
    };

    cache.tickets.set(id, newTicket);
    TicketModel.create(newTicket).catch(e => console.warn('[Mongo] Error creating ticket:', e.message));
    return { id, ticket_number };
  },
  getAllTickets: () => {
    return Array.from(cache.tickets.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  updateTicketStatus: (id, status, notes = '') => {
    const existing = cache.tickets.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    existing.status = status;
    if (notes) existing.resolution_notes = notes;
    existing.updated_at = now;

    cache.tickets.set(id, existing);
    TicketModel.updateOne({ id }, { $set: { status, resolution_notes: existing.resolution_notes, updated_at: now } }).catch(e => console.warn('[Mongo] Error updating ticket:', e.message));
    return existing;
  },
  deleteTicket: (id) => {
    const existing = cache.tickets.get(id);
    cache.tickets.delete(id);
    TicketModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting ticket:', e.message));
    return existing;
  },

  // Knowledge Base
  getAllKnowledgeBase: () => {
    return Array.from(cache.knowledgeBase.values()).filter(k => k.is_active === 1);
  },
  createKnowledgeDoc: (data) => {
    const id = 'kb-' + Date.now();
    const now = new Date().toISOString();
    const newDoc = {
      id,
      title: data.title,
      category: data.category || 'General',
      content: data.content,
      tags: data.tags || '',
      is_active: 1,
      created_at: now,
      updated_at: now
    };
    cache.knowledgeBase.set(id, newDoc);
    KnowledgeBaseModel.create(newDoc).catch(e => console.warn('[Mongo] Error creating knowledge doc:', e.message));
    return id;
  },
  updateKnowledgeDoc: (id, data) => {
    const existing = cache.knowledgeBase.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = {
      ...existing,
      title: data.title !== undefined ? data.title : existing.title,
      category: data.category !== undefined ? data.category : existing.category,
      content: data.content !== undefined ? data.content : existing.content,
      tags: data.tags !== undefined ? data.tags : existing.tags,
      updated_at: now
    };
    cache.knowledgeBase.set(id, updated);
    KnowledgeBaseModel.updateOne({ id }, { $set: updated }).catch(e => console.warn('[Mongo] Error updating knowledge doc:', e.message));
    return updated;
  },
  deleteKnowledgeDoc: (id) => {
    cache.knowledgeBase.delete(id);
    KnowledgeBaseModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting knowledge doc:', e.message));
  },

  // Project Knowledge Base Documents (PDF, DOCX, PPTX)
  getAllProjectDocuments: (projectId = null) => {
    const all = Array.from(cache.projectDocuments.values());
    if (projectId) {
      return all.filter(d => d.project_id === projectId);
    }
    return all.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  getProjectDocumentById: (id) => {
    return cache.projectDocuments.get(id) || null;
  },
  createProjectDocument: (data) => {
    const id = data.id || ('doc-' + Date.now());
    const now = new Date().toISOString();
    const newDoc = {
      id,
      project_id: data.project_id,
      project_name: data.project_name || 'General Project',
      filename: data.filename,
      original_name: data.original_name,
      file_path: data.file_path,
      file_type: data.file_type || 'application/octet-stream',
      file_size: data.file_size || 0,
      extracted_text: data.extracted_text || '',
      created_at: now,
      updated_at: now
    };
    cache.projectDocuments.set(id, newDoc);
    ProjectDocumentModel.create(newDoc).catch(e => console.warn('[Mongo] Error creating project document:', e.message));
    return id;
  },
  deleteProjectDocument: (id) => {
    const doc = cache.projectDocuments.get(id);
    cache.projectDocuments.delete(id);
    ProjectDocumentModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting project document:', e.message));
    return doc;
  },

  // System Settings
  getSetting: (key, defaultValue = '') => {
    const val = cache.settings.get(key);
    return val !== undefined ? val : defaultValue;
  },
  setSetting: (key, value) => {
    const now = new Date().toISOString();
    cache.settings.set(key, value);
    SystemSettingModel.updateOne(
      { key },
      { $set: { key, value, updated_at: now } },
      { upsert: true }
    ).catch(e => console.warn('[Mongo] Error saving setting:', e.message));
  },
  getAllSettings: () => {
    const result = {};
    for (const [key, value] of cache.settings.entries()) {
      try {
        result[key] = typeof value === 'string' ? JSON.parse(value) : value;
      } catch {
        result[key] = value;
      }
    }
    return result;
  },

  // Analytics Stats
  getAnalyticsStats: () => {
    const totalUsers = cache.users.size;
    const totalConversations = cache.conversations.length;
    let openTickets = 0;
    let inProgressTickets = 0;
    let resolvedTickets = 0;
    for (const t of cache.tickets.values()) {
      if (t.status === 'Open') openTickets++;
      else if (t.status === 'In Progress') inProgressTickets++;
      else if (t.status === 'Resolved') resolvedTickets++;
    }
    const totalProjects = cache.projects.size;
    let activeTakeovers = 0;
    for (const u of cache.users.values()) {
      if (u.is_human_takeover === 1) activeTakeovers++;
    }

    return {
      totalUsers,
      totalConversations,
      openTickets,
      inProgressTickets,
      resolvedTickets,
      totalProjects,
      activeTakeovers
    };
  },

  // Campaigns & Broadcasts
  createCampaign: ({ title, message, targetGroup, projectName = null, recipientCount = 0 }) => {
    const id = 'camp-' + Date.now();
    const now = new Date().toISOString();
    const newCamp = {
      id,
      title,
      message,
      target_group: targetGroup,
      project_name: projectName,
      recipient_count: recipientCount,
      status: 'Completed',
      created_at: now
    };
    cache.campaigns.unshift(newCamp);
    CampaignModel.create(newCamp).catch(e => console.warn('[Mongo] Error creating campaign:', e.message));
    return { id, title, recipientCount, created_at: now };
  },
  getAllCampaigns: () => {
    return cache.campaigns;
  },

  // Festivals & Auto-Greetings Calendar
  getAllFestivals: (year = null, month = null) => {
    const list = Array.from(cache.festivals.values());
    if (year && month) {
      return list.filter(f => f.year === parseInt(year, 10) && f.month === parseInt(month, 10)).sort((a, b) => a.date.localeCompare(b.date));
    }
    if (year) {
      return list.filter(f => f.year === parseInt(year, 10)).sort((a, b) => a.date.localeCompare(b.date));
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  },
  getFestivalById: (id) => {
    return cache.festivals.get(id) || null;
  },
  createFestival: (data) => {
    const id = data.id || ('fest-' + Date.now());
    const now = new Date().toISOString();
    const dateObj = new Date(data.date);
    const month = data.month || (dateObj.getMonth() + 1);
    const year = data.year || dateObj.getFullYear();

    const newFest = {
      id,
      name: data.name,
      date: data.date,
      month,
      year,
      category: data.category || 'Cultural',
      image_url: data.image_url || 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=80',
      greeting_message: data.greeting_message,
      is_active: data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1,
      status: data.status || 'Scheduled',
      scheduled_time: data.scheduled_time || '00:00',
      sent_at: null,
      sent_count: 0,
      created_at: now,
      updated_at: now
    };

    cache.festivals.set(id, newFest);
    FestivalModel.create(newFest).catch(e => console.warn('[Mongo] Error creating festival:', e.message));
    return newFest;
  },
  updateFestival: (id, data) => {
    const existing = cache.festivals.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    const dateObj = data.date ? new Date(data.date) : new Date(existing.date);
    const month = data.month || (dateObj.getMonth() + 1);
    const year = data.year || dateObj.getFullYear();

    const updated = {
      ...existing,
      name: data.name !== undefined ? data.name : existing.name,
      date: data.date !== undefined ? data.date : existing.date,
      month,
      year,
      category: data.category !== undefined ? data.category : existing.category,
      image_url: data.image_url !== undefined ? data.image_url : existing.image_url,
      greeting_message: data.greeting_message !== undefined ? data.greeting_message : existing.greeting_message,
      is_active: data.is_active !== undefined ? (data.is_active ? 1 : 0) : existing.is_active,
      status: data.status !== undefined ? data.status : existing.status,
      scheduled_time: data.scheduled_time !== undefined ? data.scheduled_time : existing.scheduled_time,
      updated_at: now
    };

    cache.festivals.set(id, updated);
    FestivalModel.updateOne({ id }, { $set: updated }).catch(e => console.warn('[Mongo] Error updating festival:', e.message));
    return updated;
  },
  deleteFestival: (id) => {
    const fest = cache.festivals.get(id);
    cache.festivals.delete(id);
    FestivalModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting festival:', e.message));
    return fest;
  },
  getPendingFestivalsForToday: (currentDate) => {
    return Array.from(cache.festivals.values()).filter(f => f.date === currentDate && f.is_active === 1 && f.status !== 'Sent');
  },
  markFestivalSent: (id, count = 0) => {
    const existing = cache.festivals.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    existing.status = 'Sent';
    existing.sent_at = now;
    existing.sent_count = count;
    existing.updated_at = now;

    cache.festivals.set(id, existing);
    FestivalModel.updateOne({ id }, { $set: { status: 'Sent', sent_at: now, sent_count: count, updated_at: now } }).catch(e => console.warn('[Mongo] Error marking festival sent:', e.message));
    return existing;
  },
  getAllCustomerPhones: () => {
    const map = new Map();
    for (const u of cache.users.values()) {
      if (u.phone && u.phone.trim()) {
        map.set(u.phone.trim(), { phone: u.phone.trim(), name: u.name || 'Customer' });
      }
    }
    for (const c of cache.conversations) {
      if (c.phone && c.phone.trim()) {
        if (!map.has(c.phone.trim())) {
          map.set(c.phone.trim(), { phone: c.phone.trim(), name: c.user_name || 'Customer' });
        }
      }
    }
    return Array.from(map.values());
  },

  // CSV Data Exports
  getTicketsCsv: () => {
    const tickets = Array.from(cache.tickets.values());
    const headers = ['Ticket ID', 'Customer Phone', 'Customer Name', 'Project', 'Category', 'Priority', 'Status', 'Subject', 'Resolution Notes', 'Created At'];
    const rows = tickets.map(t => [
      `"${t.ticket_number}"`,
      `"${t.phone}"`,
      `"${(t.customer_name || '').replace(/"/g, '""')}"`,
      `"${(t.project_name || '').replace(/"/g, '""')}"`,
      `"${t.category}"`,
      `"${t.priority}"`,
      `"${t.status}"`,
      `"${(t.subject || '').replace(/"/g, '""')}"`,
      `"${(t.resolution_notes || '').replace(/"/g, '""')}"`,
      `"${t.created_at}"`
    ].join(','));
    return [headers.join(','), ...rows].join('\n');
  },
  getConversationsCsv: () => {
    const convs = cache.conversations.slice(-500);
    const headers = ['Message ID', 'Phone', 'Sender', 'Type', 'Message', 'Timestamp'];
    const rows = convs.map(c => [
      `"${c.id}"`,
      `"${c.phone}"`,
      `"${c.sender}"`,
      `"${c.msg_type}"`,
      `"${(c.message || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
      `"${c.timestamp}"`
    ].join(','));
    return [headers.join(','), ...rows].join('\n');
  },

  // ==================== OLIVER AI DATABASE OPERATIONS (MongoDB) ====================
  getAllOliverFolders: () => {
    return Array.from(cache.oliverFolders.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  getOliverFolderById: (id) => {
    return cache.oliverFolders.get(id) || null;
  },
  createOliverFolder: async (data) => {
    const id = data.id || ('ofolder-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const now = new Date().toISOString();
    const folder = {
      id,
      name: String(data.name || 'New Project Folder').trim(),
      project_id: data.project_id || 'general',
      project_name: data.project_name || 'Custom Project Folder',
      description: data.description || '',
      created_at: now,
      updated_at: now
    };
    cache.oliverFolders.set(id, folder);
    await OliverFolderModel.create(folder);
    return folder;
  },
  deleteOliverFolder: async (id) => {
    const existing = cache.oliverFolders.get(id);
    if (!existing) return null;
    cache.oliverFolders.delete(id);

    // Move any documents inside this folder back to root so no data is lost
    for (const doc of cache.oliverDocuments.values()) {
      if (doc.folder_id === id) {
        doc.folder_id = 'root';
        doc.folder_name = 'General (Root)';
      }
    }
    await Promise.all([
      OliverFolderModel.deleteOne({ id }),
      OliverDocumentModel.updateMany({ folder_id: id }, { $set: { folder_id: 'root', folder_name: 'General (Root)' } })
    ]);
    return existing;
  },

  getAllOliverDocuments: () => {
    return Array.from(cache.oliverDocuments.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  getOliverDocumentById: (id) => {
    return cache.oliverDocuments.get(id) || null;
  },
  getOliverDocumentWithBinary: async (id) => {
    return await OliverDocumentModel.findOne({ id }).lean();
  },
  createOliverDocument: async (data) => {
    const id = data.id || ('odoc-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const now = new Date().toISOString();
    const docForMongo = {
      id,
      title: data.title || data.original_name,
      original_name: data.original_name,
      category: data.category || 'Construction Book',
      project_id: data.project_id || 'general',
      project_name: data.project_name || 'Nyati Group General',
      folder_id: data.folder_id || 'root',
      folder_name: data.folder_name || 'General (Root)',
      file_ext: data.file_ext || '',
      file_type: data.file_type || 'application/octet-stream',
      file_size: data.file_size || 0,
      extracted_text: data.extracted_text || '',
      file_base64: data.file_base64 || '',
      chunk_count: data.chunk_count || 0,
      word_count: data.word_count || 0,
      is_active: 1,
      created_at: now,
      updated_at: now
    };

    const docForCache = { ...docForMongo };
    delete docForCache.file_base64; // Keep binary in MongoDB, metadata+text in memory cache

    cache.oliverDocuments.set(id, docForCache);
    await OliverDocumentModel.create(docForMongo);
    return docForCache;
  },
  updateOliverDocumentMeta: async (id, updates) => {
    const existing = cache.oliverDocuments.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = { ...existing, ...updates, updated_at: now };
    cache.oliverDocuments.set(id, updated);
    await OliverDocumentModel.updateOne({ id }, { $set: { ...updates, updated_at: now } });
    return updated;
  },
  deleteOliverDocument: async (id) => {
    const existing = cache.oliverDocuments.get(id);
    cache.oliverDocuments.delete(id);
    cache.oliverChunks = cache.oliverChunks.filter(c => c.source_id !== id);
    await Promise.all([
      OliverDocumentModel.deleteOne({ id }),
      OliverChunkModel.deleteMany({ source_id: id })
    ]);
    return existing;
  },

  // Oliver Websites (Nyati Portal & Site Pages)
  getAllOliverWebsites: () => {
    return Array.from(cache.oliverWebsites.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  getOliverWebsiteById: (id) => {
    return cache.oliverWebsites.get(id) || null;
  },
  upsertOliverWebsite: async (data) => {
    const now = new Date().toISOString();
    const existingByUrl = Array.from(cache.oliverWebsites.values()).find(w => w.url === data.url);
    const id = data.id || existingByUrl?.id || ('oweb-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const doc = {
      id,
      url: data.url,
      title: data.title || data.url,
      domain: data.domain || '',
      category: data.category || 'Nyati Website Portal',
      extracted_text: data.extracted_text || '',
      chunk_count: data.chunk_count || 0,
      word_count: data.word_count || 0,
      status: data.status || 'Indexed',
      is_active: data.is_active !== undefined ? data.is_active : 1,
      last_crawled_at: now,
      created_at: existingByUrl?.created_at || now
    };
    cache.oliverWebsites.set(id, doc);
    await OliverWebsiteModel.updateOne({ id }, { $set: doc }, { upsert: true });
    return doc;
  },
  deleteOliverWebsite: async (id) => {
    const existing = cache.oliverWebsites.get(id);
    cache.oliverWebsites.delete(id);
    cache.oliverChunks = cache.oliverChunks.filter(c => c.source_id !== id);
    await Promise.all([
      OliverWebsiteModel.deleteOne({ id }),
      OliverChunkModel.deleteMany({ source_id: id })
    ]);
    return existing;
  },

  // Oliver Chunks (Custom Algorithm Index in MongoDB)
  getAllOliverChunks: () => {
    return cache.oliverChunks;
  },
  replaceAllOliverChunks: async (chunks) => {
    cache.oliverChunks = chunks;
    await OliverChunkModel.deleteMany({});
    if (chunks.length > 0) {
      await OliverChunkModel.insertMany(chunks);
    }
    return chunks.length;
  },

  // Oliver Custom Training Examples (Supervised Q&A & Rules)
  getAllOliverTrainingExamples: () => {
    return Array.from(cache.oliverTrainingExamples.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  createOliverTrainingExample: async (data) => {
    const id = data.id || ('otrain-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const now = new Date().toISOString();
    const doc = {
      id,
      question: data.question,
      ideal_answer: data.ideal_answer,
      intent_tag: data.intent_tag || 'General',
      priority_weight: Number(data.priority_weight || 5),
      source_note: data.source_note || 'Admin Trainer',
      is_active: 1,
      created_at: now,
      updated_at: now
    };
    cache.oliverTrainingExamples.set(id, doc);
    await OliverTrainingExampleModel.create(doc);
    return doc;
  },
  updateOliverTrainingExample: async (id, data) => {
    const existing = cache.oliverTrainingExamples.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = { ...existing, ...data, updated_at: now };
    cache.oliverTrainingExamples.set(id, updated);
    await OliverTrainingExampleModel.updateOne({ id }, { $set: updated });
    return updated;
  },
  deleteOliverTrainingExample: async (id) => {
    const existing = cache.oliverTrainingExamples.get(id);
    cache.oliverTrainingExamples.delete(id);
    await OliverTrainingExampleModel.deleteOne({ id });
    return existing;
  },

  // Oliver Chat History (Admin testing / training chat in MongoDB)
  getOliverChatHistory: (limit = 100) => {
    return cache.oliverChatHistory.slice(-limit);
  },
  addOliverChatMessage: async (data) => {
    const id = 'ochat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
    const now = new Date().toISOString();
    const msg = {
      id,
      role: data.role, // 'admin' | 'oliver'
      message: data.message,
      citations: data.citations || [],
      algorithm_metrics: data.algorithm_metrics || null,
      timestamp: now
    };
    cache.oliverChatHistory.push(msg);
    await OliverChatHistoryModel.create(msg);
    return msg;
  },
  clearOliverChatHistory: async () => {
    cache.oliverChatHistory = [];
    await OliverChatHistoryModel.deleteMany({});
  },

  // ==================== ADMIN AUTH OPERATIONS (MongoDB) ====================
  verifyAdminCredentials: async (userId, password) => {
    const cleanId = String(userId || '').trim();
    const user = cache.adminUsers.get(cleanId) || await AdminUserModel.findOne({ userId: cleanId }).lean();
    if (!user) return null;
    const incomingHash = hashAdminPassword(password);
    if (user.passwordHash !== incomingHash) return null;

    const now = new Date().toISOString();
    user.last_login_at = now;
    cache.adminUsers.set(cleanId, user);
    await AdminUserModel.updateOne({ userId: cleanId }, { $set: { last_login_at: now } }).catch(() => {});
    return { userId: user.userId, name: user.name, role: user.role };
  },
  createAdminSession: async (user) => {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days
    const session = {
      token,
      userId: user.userId,
      name: user.name,
      role: user.role,
      created_at: now.toISOString(),
      expires_at: expires.toISOString()
    };
    cache.adminSessions.set(token, session);
    await AdminSessionModel.create(session);
    return session;
  },
  verifyAdminToken: async (token) => {
    if (!token) return null;
    const session = cache.adminSessions.get(token) || await AdminSessionModel.findOne({ token }).lean();
    if (!session) return null;
    if (new Date(session.expires_at) < new Date()) {
      cache.adminSessions.delete(token);
      await AdminSessionModel.deleteOne({ token }).catch(() => {});
      return null;
    }
    return { userId: session.userId, name: session.name, role: session.role };
  },
  deleteAdminSession: async (token) => {
    if (!token) return;
    cache.adminSessions.delete(token);
    await AdminSessionModel.deleteOne({ token }).catch(() => {});
  },

  // ==================== OLIVER DATA SECTIONS (Algorithm: Sales/Human, Technical) ====================
  getAllOliverDataItems: (section = null) => {
    const all = Array.from(cache.oliverDataItems.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (section) return all.filter(i => i.section === section);
    return all;
  },
  createOliverDataItem: async (data) => {
    const id = data.id || ('odata-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const now = new Date().toISOString();
    const sec = String(data.section || 'sales').toLowerCase();
    const item = {
      id,
      section: sec,
      parent_group: sec === 'technical' ? 'technical' : 'algorithm',
      item_type: data.item_type === 'context' ? 'context' : 'instruction',
      title: String(data.title || 'Untitled Prompt').trim(),
      content: String(data.content || '').trim(),
      priority_keywords: String(data.priority_keywords || '').trim(),
      file_name: data.file_name || '',
      file_ext: data.file_ext || '',
      file_size: Number(data.file_size || 0),
      is_active: data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1,
      created_at: now,
      updated_at: now
    };
    cache.oliverDataItems.set(id, item);
    await OliverDataItemModel.create(item);
    return item;
  },
  updateOliverDataItem: async (id, updates) => {
    const existing = cache.oliverDataItems.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = { ...existing, ...updates, updated_at: now };
    cache.oliverDataItems.set(id, updated);
    await OliverDataItemModel.updateOne({ id }, { $set: updated });
    return updated;
  },
  deleteOliverDataItem: async (id) => {
    const existing = cache.oliverDataItems.get(id);
    cache.oliverDataItems.delete(id);
    await OliverDataItemModel.deleteOne({ id });
    return existing;
  },

  // ==================== SITE VISITS & OTP + SALES TEAM CONTACTS ====================
  getAllSiteVisits: () => {
    return Array.from(cache.siteVisits.values()).sort((a, b) =>
      String(b.created_at || '').localeCompare(String(a.created_at || ''))
    );
  },
  getSiteVisitById: (id) => {
    return cache.siteVisits.get(id) || null;
  },
  createSiteVisit: (data) => {
    const id = data.id || ('visit-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const count = cache.siteVisits.size + 1;
    const visit_ref = data.visit_ref || ('SV-' + String(count).padStart(4, '0'));
    const otp = data.otp || String(Math.floor(100000 + Math.random() * 900000));
    const now = new Date().toISOString();

    const visit = {
      id,
      visit_ref,
      otp,
      customer_name: data.customer_name || 'Customer',
      customer_phone: String(data.customer_phone || '').replace(/[^0-9]/g, ''),
      site_name: data.site_name || 'General Site Visit',
      visit_date: data.visit_date || 'Date Pending',
      status: data.status || 'OTP Generated',
      assigned_sales_id: null,
      assigned_sales_name: null,
      assigned_sales_phone: null,
      sent_to_sales_at: null,
      verified_at: null,
      created_at: now,
      updated_at: now
    };

    cache.siteVisits.set(id, visit);
    SiteVisitModel.create(visit).catch(e => console.warn('[Mongo] Error creating site visit:', e.message));
    return visit;
  },
  updateSiteVisit: (id, updates = {}) => {
    const existing = cache.siteVisits.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated = { ...existing, ...updates, updated_at: now };
    cache.siteVisits.set(id, updated);
    SiteVisitModel.updateOne({ id }, { $set: updated }).catch(e => console.warn('[Mongo] Error updating site visit:', e.message));
    return updated;
  },
  deleteSiteVisit: (id) => {
    const existing = cache.siteVisits.get(id);
    cache.siteVisits.delete(id);
    SiteVisitModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting site visit:', e.message));
    return existing;
  },

  getAllSalesContacts: () => {
    return Array.from(cache.salesContacts.values()).sort((a, b) =>
      String(b.created_at || '').localeCompare(String(a.created_at || ''))
    );
  },
  createSalesContact: (data) => {
    const id = data.id || ('sc-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4));
    const now = new Date().toISOString();
    const contact = {
      id,
      name: String(data.name || '').trim(),
      phone: String(data.phone || '').replace(/[^0-9]/g, ''),
      site_name: String(data.site_name || '').trim(),
      role: String(data.role || 'Site Sales Executive').trim() || 'Site Sales Executive',
      created_at: now,
      updated_at: now
    };
    cache.salesContacts.set(id, contact);
    SalesContactModel.create(contact).catch(e => console.warn('[Mongo] Error creating sales contact:', e.message));
    return contact;
  },
  deleteSalesContact: (id) => {
    const existing = cache.salesContacts.get(id);
    cache.salesContacts.delete(id);
    SalesContactModel.deleteOne({ id }).catch(e => console.warn('[Mongo] Error deleting sales contact:', e.message));
    return existing;
  }
};

module.exports = dbOperations;
