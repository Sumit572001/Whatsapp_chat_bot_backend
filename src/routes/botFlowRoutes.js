const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../database/db');
const defaultBotFlow = require('../config/defaultBotFlow');

// Ensure upload directory exists for Bot Flow photos
const botFlowUploadDir = path.resolve(__dirname, '../../public/uploads/bot-flow');
if (!fs.existsSync(botFlowUploadDir)) {
  fs.mkdirSync(botFlowUploadDir, { recursive: true });
}

const photoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, botFlowUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const cleanBase = path.basename(file.originalname, path.extname(file.originalname)).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `bot_${Date.now()}_${cleanBase}${ext}`);
  }
});

const photoFilter = (req, file, cb) => {
  const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.includes(ext) || (file.mimetype && file.mimetype.startsWith('image/'))) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (.jpg, .jpeg, .png, .webp, .gif) are supported.'));
  }
};

const uploadPhoto = multer({
  storage: photoStorage,
  fileFilter: photoFilter,
  limits: { fileSize: 10 * 1024 * 1024 }
});

function buildMergedFlowConfig(parsed) {
  const defaultSectionsMap = new Map((defaultBotFlow.sections || []).map(s => [s.id, s]));
  const mergedSections = (Array.isArray(parsed.sections) ? parsed.sections : defaultBotFlow.sections).map(s => {
    const defSec = defaultSectionsMap.get(s.id);
    const defaultBtns = defSec?.buttons || [
      { id: 'sec_projects', title: '🏢 Our Projects' },
      { id: 'btn_menu_more', title: '📋 Main Menu' }
    ];
    return {
      ...s,
      buttons: Array.isArray(s.buttons) && s.buttons.length > 0 ? s.buttons : defaultBtns
    };
  });

  const parsedMainMenu = parsed.mainMenu && typeof parsed.mainMenu === 'object' ? parsed.mainMenu : {};
  return {
    welcome: { ...defaultBotFlow.welcome, ...(parsed.welcome || {}) },
    mainMenu: {
      ...defaultBotFlow.mainMenu,
      ...parsedMainMenu,
      items: Array.isArray(parsedMainMenu.items) ? parsedMainMenu.items : defaultBotFlow.mainMenu.items
    },
    sections: mergedSections
  };
}

// POST upload a photo directly for Bot Flow messages
router.post('/upload-photo', (req, res) => {
  uploadPhoto.single('photo')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message || 'Photo upload failed' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Please choose an image file to upload' });
    }
    const mediaUrl = `/api/bot-flow/media/${req.file.filename}`;
    res.json({
      success: true,
      url: mediaUrl,
      filename: req.file.filename,
      originalName: req.file.originalname
    });
  });
});

// GET serve uploaded Bot Flow photo
router.get('/media/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  if (!safeName) {
    return res.status(400).json({ success: false, error: 'Invalid filename' });
  }
  const filePath = path.join(botFlowUploadDir, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, error: 'Photo not found' });
  }
  res.sendFile(filePath);
});

// GET current bot flow configuration
router.get('/', (req, res) => {
  try {
    const rawSetting = db.getSetting('bot_flows_config');
    let flowConfig = defaultBotFlow;
    if (rawSetting) {
      try {
        const parsed = JSON.parse(rawSetting);
        if (parsed && typeof parsed === 'object') {
          flowConfig = buildMergedFlowConfig(parsed);
        }
      } catch (e) {
        console.error('[BotFlow Route] Failed to parse custom bot flow config:', e);
      }
    }
    res.json({
      success: true,
      data: flowConfig,
      isCustomized: !!rawSetting
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST update bot flow configuration
router.post('/', (req, res) => {
  try {
    const newConfig = req.body;
    if (!newConfig || typeof newConfig !== 'object') {
      return res.status(400).json({ success: false, error: 'Invalid configuration data' });
    }

    const mergedConfig = {
      welcome: { ...defaultBotFlow.welcome, ...(newConfig.welcome || {}) },
      mainMenu: {
        ...defaultBotFlow.mainMenu,
        ...(newConfig.mainMenu || {}),
        items: Array.isArray(newConfig.mainMenu?.items) ? newConfig.mainMenu.items : defaultBotFlow.mainMenu.items
      },
      sections: Array.isArray(newConfig.sections) ? newConfig.sections : defaultBotFlow.sections
    };

    db.setSetting('bot_flows_config', JSON.stringify(mergedConfig));
    console.log('[BotFlow Route] Successfully updated bot flows configuration in database.');

    res.json({
      success: true,
      message: 'Bot flow and automated messages updated successfully!',
      data: mergedConfig
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST reset bot flow configuration to factory default
router.post('/reset', (req, res) => {
  try {
    db.setSetting('bot_flows_config', JSON.stringify(defaultBotFlow));
    console.log('[BotFlow Route] Reset bot flows to company default template.');
    res.json({
      success: true,
      message: 'Bot flow reset to company default settings.',
      data: defaultBotFlow
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
