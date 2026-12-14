const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const db = require('../database/db');

// Ensure upload directory exists
const uploadDir = path.resolve(__dirname, '../../data/uploads/project_docs');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const cleanBase = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `${Date.now()}_${cleanBase}${ext}`);
  }
});

// File filter for supported formats
const fileFilter = (req, file, cb) => {
  const allowedExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.txt', '.png', '.jpg', '.jpeg'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${ext} is not supported. Please upload PDF, Word (DOC/DOCX), PPT/PPTX, or Brochure images.`));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 30 * 1024 * 1024 } // 30 MB max
});

/**
 * Helper to extract plain text from uploaded files
 */
async function extractTextFromFile(filePath, originalName) {
  const ext = path.extname(originalName).toLowerCase();
  try {
    if (ext === '.pdf') {
      const dataBuffer = fs.readFileSync(filePath);
      const data = await pdfParse(dataBuffer);
      return (data.text || '').trim();
    }

    if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      return (result.value || '').trim();
    }

    if (ext === '.txt' || ext === '.md') {
      return fs.readFileSync(filePath, 'utf-8').trim();
    }

    if (ext === '.pptx' || ext === '.ppt' || ext === '.doc') {
      // Basic buffer text extraction for binary presentations
      const raw = fs.readFileSync(filePath, 'utf-8');
      const textMatches = raw.match(/[\x20-\x7E]{4,}/g);
      if (textMatches && textMatches.length > 0) {
        return textMatches.join(' ').replace(/\s+/g, ' ').substring(0, 15000);
      }
      return `Document: ${originalName} (Presentation / Slide Deck)`;
    }

    if (['.png', '.jpg', '.jpeg'].includes(ext)) {
      return `Visual Project Brochure / Elevation Sheet: ${originalName}`;
    }
  } catch (err) {
    console.warn(`[Document Text Extraction Error] Failed on ${originalName}:`, err.message);
  }
  return `Document: ${originalName}`;
}

/**
 * GET /api/project-documents
 * Returns all documents or documents for a specific project
 */
router.get('/', (req, res) => {
  try {
    const { projectId } = req.query;
    const docs = db.getAllProjectDocuments(projectId || null);
    res.json(docs);
  } catch (error) {
    console.error('[Project Documents GET Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/project-documents/upload
 * Upload a document linked to a project_id
 */
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No document file uploaded' });
    }

    const { project_id, project_name } = req.body;
    if (!project_id) {
      // Remove uploaded file if missing project_id
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'project_id is required' });
    }

    // Resolve project name if not provided
    let finalProjectName = project_name;
    if (!finalProjectName) {
      const proj = db.getProjectById(project_id);
      finalProjectName = proj?.name || 'Project ' + project_id;
    }

    // Extract text from the document
    const extractedText = await extractTextFromFile(req.file.path, req.file.originalname);

    const docId = 'doc-' + Date.now();
    const docData = {
      id: docId,
      project_id,
      project_name: finalProjectName,
      filename: req.file.filename,
      original_name: req.file.originalname,
      file_path: `uploads/project_docs/${req.file.filename}`,
      file_type: req.file.mimetype,
      file_size: req.file.size,
      extracted_text: extractedText
    };

    db.createProjectDocument(docData);

    console.log(`[Project Document Uploaded] ${req.file.originalname} for ${finalProjectName} (${(extractedText || '').length} chars extracted)`);

    res.status(201).json({
      success: true,
      message: `Document "${req.file.originalname}" uploaded and indexed successfully!`,
      document: docData
    });
  } catch (error) {
    console.error('[Project Document Upload Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/project-documents/:id
 * Delete a document from DB and filesystem
 */
router.delete('/:id', (req, res) => {
  try {
    const doc = db.getProjectDocumentById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    db.deleteProjectDocument(req.params.id);

    // Also delete physical file if on disk
    const absolutePath = path.resolve(__dirname, '../../data', doc.file_path);
    if (fs.existsSync(absolutePath)) {
      try {
        fs.unlinkSync(absolutePath);
      } catch (e) {
        console.warn('Could not delete file from disk:', e.message);
      }
    }

    res.json({ success: true, message: `Document "${doc.original_name}" deleted.` });
  } catch (error) {
    console.error('[Project Document Delete Error]:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/project-documents/:id/download
 * Download or view a project document
 */
router.get('/:id/download', (req, res) => {
  try {
    const doc = db.getProjectDocumentById(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const absolutePath = path.resolve(__dirname, '../../data', doc.file_path);
    if (!fs.existsSync(absolutePath)) {
      return res.status(404).json({ error: 'File not found on server disk' });
    }

    res.download(absolutePath, doc.original_name);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
