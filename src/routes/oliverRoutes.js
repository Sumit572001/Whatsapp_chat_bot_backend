const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const db = require('../database/db');
const OliverService = require('../services/oliverService');

// Store uploaded files in memory so we save raw binary + extracted text directly into MongoDB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max for MongoDB document safety
  fileFilter: (req, file, cb) => {
    const allowedExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.txt', '.md', '.csv', '.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file format (${ext}). Supported: PDF, Word (.doc/.docx), PPT (.ppt/.pptx), TXT, CSV, Images.`));
    }
  }
});

/**
 * GET /api/oliver/overview
 * Returns complete Oliver AI Studio state from MongoDB
 */
router.get('/overview', (req, res) => {
  try {
    const folders = db.getAllOliverFolders();
    const documents = db.getAllOliverDocuments();
    const websites = db.getAllOliverWebsites();
    const trainingExamples = db.getAllOliverTrainingExamples();
    const chatHistory = db.getOliverChatHistory(100);
    const algorithmConfig = OliverService.getAlgorithmConfig();
    const chunks = db.getAllOliverChunks();
    const dataItems = db.getAllOliverDataItems();
    const tokenPolicy = OliverService.getTokenPolicy();

    res.json({
      aiName: algorithmConfig.aiName || 'Oliver',
      folders,
      documents,
      websites,
      trainingExamples,
      chatHistory,
      algorithmConfig,
      dataItems,
      tokenPolicy,
      stats: {
        totalFolders: folders.length,
        totalDocuments: documents.length,
        totalWebsites: websites.length,
        totalTrainingPairs: trainingExamples.length,
        totalDataItems: dataItems.length,
        totalChunks: chunks.length,
        vocabularySize: algorithmConfig.vocabularySize || 0,
        readinessScore: algorithmConfig.readinessScore || 0,
        trainingEpochs: algorithmConfig.trainingEpochs || 0,
        lastTrainedAt: algorithmConfig.lastTrainedAt
      }
    });
  } catch (error) {
    console.error('[Oliver Overview Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/oliver/folders
 * List all project folders in MongoDB
 */
router.get('/folders', (req, res) => {
  try {
    res.json(db.getAllOliverFolders());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/folders
 * Create a dedicated project folder in MongoDB
 */
router.post('/folders', async (req, res) => {
  try {
    const { name, project_id, project_name, description } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Folder name is required.' });
    }
    const created = await db.createOliverFolder({
      name: name.trim(),
      project_id: project_id || 'general',
      project_name: project_name || 'Custom Project Folder',
      description: description || ''
    });
    res.status(201).json({ success: true, folder: created });
  } catch (error) {
    console.error('[Oliver Folder Create Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/folders/:id
 * Delete a folder (moves contained documents to Root)
 */
router.delete('/folders/:id', async (req, res) => {
  try {
    const deleted = await db.deleteOliverFolder(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Folder not found.' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/documents/upload
 * Upload Construction Book, Brochure, PDF, Word, or PPT directly into MongoDB + Train Oliver
 */
router.post('/documents/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a file to upload (PDF, DOCX, PPTX, TXT).' });
    }

    const { title, category, project_id, project_name, folder_id, folder_name } = req.body;
    const ext = path.extname(req.file.originalname).toLowerCase();

    // Resolve target folder if folder_id is provided
    let resolvedFolderId = folder_id || 'root';
    let resolvedFolderName = folder_name || 'General (Root)';
    let resolvedProjectId = project_id || 'general';
    let resolvedProjectName = project_name || 'Nyati Group General';

    if (resolvedFolderId !== 'root') {
      const folderObj = db.getOliverFolderById(resolvedFolderId);
      if (folderObj) {
        resolvedFolderName = folderObj.name;
        if (folderObj.project_id && folderObj.project_id !== 'general' && (!project_id || project_id === 'general')) {
          resolvedProjectId = folderObj.project_id;
          resolvedProjectName = folderObj.project_name;
        }
      }
    }

    // Extract clean text from buffer (PDF, Word, PPTX slides, etc.)
    const extractedText = await OliverService.extractTextFromBuffer(req.file.buffer, req.file.originalname);
    const wordCount = extractedText ? extractedText.split(/\s+/).filter(Boolean).length : 0;

    // Persist file metadata, extracted text, and raw binary base64 in MongoDB
    const savedDoc = await db.createOliverDocument({
      title: title && title.trim() ? title.trim() : req.file.originalname,
      original_name: req.file.originalname,
      category: category || 'Construction Book',
      project_id: resolvedProjectId,
      project_name: resolvedProjectName,
      folder_id: resolvedFolderId,
      folder_name: resolvedFolderName,
      file_ext: ext,
      file_type: req.file.mimetype,
      file_size: req.file.size,
      extracted_text: extractedText,
      file_base64: req.file.buffer.toString('base64'),
      word_count: wordCount
    });

    // Automatically train/re-index Oliver after adding document
    const trainReport = await OliverService.trainOliverModel();

    res.status(201).json({
      success: true,
      message: `"${req.file.originalname}" saved in MongoDB and trained into Oliver!`,
      document: savedDoc,
      trainReport
    });
  } catch (error) {
    console.error('[Oliver Document Upload Error]:', error);
    res.status(500).json({ error: error.message || 'Failed to upload and parse document.' });
  }
});

/**
 * GET /api/oliver/documents/:id/download
 * Stream stored file directly from MongoDB
 */
router.get('/documents/:id/download', async (req, res) => {
  try {
    const doc = await db.getOliverDocumentWithBinary(req.params.id);
    if (!doc || !doc.file_base64) {
      return res.status(404).json({ error: 'Document binary not found in MongoDB.' });
    }
    const buffer = Buffer.from(doc.file_base64, 'base64');
    res.setHeader('Content-Type', doc.file_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.original_name)}"`);
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/documents/:id
 */
router.delete('/documents/:id', async (req, res) => {
  try {
    const deleted = await db.deleteOliverDocument(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Document not found' });
    const trainReport = await OliverService.trainOliverModel();
    res.json({ success: true, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/websites/crawl
 * Crawl & index Nyati Group website / portal URL into MongoDB
 */
router.post('/websites/crawl', async (req, res) => {
  try {
    const { url, category, manualTitle, manualText } = req.body;
    const result = await OliverService.crawlAndIndexWebsite({
      url,
      category: category || 'Nyati Website Portal',
      manualTitle,
      manualText
    });
    res.status(201).json({
      success: true,
      message: `Indexed "${result.website.title}" into MongoDB and updated Oliver!`,
      ...result
    });
  } catch (error) {
    console.error('[Oliver Website Crawl Error]:', error);
    res.status(400).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/websites/:id
 */
router.delete('/websites/:id', async (req, res) => {
  try {
    const deleted = await db.deleteOliverWebsite(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Website entry not found' });
    const trainReport = await OliverService.trainOliverModel();
    res.json({ success: true, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/training-examples
 * Add supervised training pair / domain rule for Oliver
 */
router.post('/training-examples', async (req, res) => {
  try {
    const { question, ideal_answer, intent_tag, priority_weight, source_note } = req.body;
    if (!question || !ideal_answer) {
      return res.status(400).json({ error: 'Both Question / Trigger and Ideal Answer are required.' });
    }
    const created = await db.createOliverTrainingExample({
      question,
      ideal_answer,
      intent_tag,
      priority_weight,
      source_note
    });
    const trainReport = await OliverService.trainOliverModel();
    res.status(201).json({ success: true, example: created, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/training-examples/:id
 */
router.delete('/training-examples/:id', async (req, res) => {
  try {
    const deleted = await db.deleteOliverTrainingExample(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Training example not found' });
    const trainReport = await OliverService.trainOliverModel();
    res.json({ success: true, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/oliver/algorithm
 * Update Custom Training Algorithm Hyperparameters & Instructions
 */
router.put('/algorithm', async (req, res) => {
  try {
    const updated = OliverService.saveAlgorithmConfig(req.body);
    const trainReport = await OliverService.trainOliverModel();
    res.json({ success: true, algorithmConfig: updated, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/train
 * Manually run Oliver's Custom Training Algorithm & BM25/TF-IDF Indexer
 */
router.post('/train', async (req, res) => {
  try {
    const trainReport = await OliverService.trainOliverModel();
    res.json(trainReport);
  } catch (error) {
    console.error('[Oliver Train Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/chat
 * Chat directly with Oliver inside the Admin Studio
 */
router.post('/chat', async (req, res) => {
  try {
    const { message, projectId } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const cleanMessage = message.trim();
    const recentHistory = db.getOliverChatHistory(8);

    // Save admin message to MongoDB
    const adminMsg = await db.addOliverChatMessage({
      role: 'admin',
      message: cleanMessage
    });

    // Query Oliver (Custom Algorithm + MongoDB Trained Corpus + Gemini)
    const result = await OliverService.askOliver(cleanMessage, {
      history: recentHistory,
      activeProjectId: projectId || null,
      channel: 'admin_studio'
    });

    // Save Oliver's reply to MongoDB
    const oliverMsg = await db.addOliverChatMessage({
      role: 'oliver',
      message: result.reply,
      citations: result.citations,
      algorithm_metrics: result.algorithmMetrics
    });

    res.json({
      adminMessage: adminMsg,
      oliverMessage: oliverMsg,
      ...result
    });
  } catch (error) {
    console.error('[Oliver Chat Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/chat
 * Clear Oliver studio test chat history
 */
router.delete('/chat', async (req, res) => {
  try {
    await db.clearOliverChatHistory();
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== DATA SECTION ROUTES (Algorithm: Sales/Human, Technical & 60% Token Policy) ====================

/**
 * GET /api/oliver/data
 */
router.get('/data', (req, res) => {
  try {
    const items = db.getAllOliverDataItems();
    const tokenPolicy = OliverService.getTokenPolicy();
    res.json({ items, tokenPolicy });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/data/:section/instructions
 * Add a behavioral instruction prompt to 'sales' | 'human' | 'technical'
 */
router.post('/data/:section/instructions', async (req, res) => {
  try {
    const section = String(req.params.section || '').toLowerCase();
    if (!['sales', 'human', 'technical'].includes(section)) {
      return res.status(400).json({ error: 'Invalid section. Must be sales, human, or technical.' });
    }
    const { title, content, priority_keywords } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Instruction prompt content is required.' });
    }

    const item = await db.createOliverDataItem({
      section,
      item_type: 'instruction',
      title: title && title.trim() ? title.trim() : `${section.toUpperCase()} Instruction`,
      content: content.trim(),
      priority_keywords: priority_keywords || ''
    });

    res.status(201).json({ success: true, item });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PATCH /api/oliver/data/items/:id
 * Toggle active/inactive or edit instruction/context content
 */
router.patch('/data/items/:id', async (req, res) => {
  try {
    const updated = await db.updateOliverDataItem(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: 'Data item not found' });
    if (updated.item_type === 'context') {
      await OliverService.trainOliverModel();
    }
    res.json({ success: true, item: updated });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/oliver/data/items/:id
 */
router.delete('/data/items/:id', async (req, res) => {
  try {
    const deleted = await db.deleteOliverDataItem(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Data item not found' });
    if (deleted.item_type === 'context') {
      await OliverService.trainOliverModel();
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/oliver/data/:section/context
 * Attach text or upload PDF/Word/PPT/TXT context directly to 'sales' | 'human' | 'technical'
 */
router.post('/data/:section/context', upload.single('file'), async (req, res) => {
  try {
    const section = String(req.params.section || '').toLowerCase();
    if (!['sales', 'human', 'technical'].includes(section)) {
      return res.status(400).json({ error: 'Invalid section. Must be sales, human, or technical.' });
    }

    const { title, content, priority_keywords } = req.body;
    let finalContent = content ? content.trim() : '';
    let fileName = '';
    let fileExt = '';
    let fileSize = 0;

    if (req.file) {
      fileName = req.file.originalname;
      fileExt = path.extname(req.file.originalname).toLowerCase();
      fileSize = req.file.size;
      const extracted = await OliverService.extractTextFromBuffer(req.file.buffer, req.file.originalname);
      finalContent = finalContent ? `${finalContent}\n\n${extracted}` : extracted;
    }

    if (!finalContent) {
      return res.status(400).json({ error: 'Please provide context text or upload a file.' });
    }

    const item = await db.createOliverDataItem({
      section,
      item_type: 'context',
      title: (title && title.trim()) || fileName || `${section.toUpperCase()} Context`,
      content: finalContent,
      priority_keywords: priority_keywords || '',
      file_name: fileName,
      file_ext: fileExt,
      file_size: fileSize
    });

    const trainReport = await OliverService.trainOliverModel();
    res.status(201).json({ success: true, item, trainReport });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/oliver/data/token-policy
 * Update Gemini Token Budget & 60% Auto-Shift Rules (or reset counter)
 */
router.put('/data/token-policy', (req, res) => {
  try {
    const updated = OliverService.saveTokenPolicy(req.body || {});
    res.json({ success: true, tokenPolicy: updated });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
