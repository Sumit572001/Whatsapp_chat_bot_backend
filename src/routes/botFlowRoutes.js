const express = require('express');
const router = express.Router();
const db = require('../database/db');
const defaultBotFlow = require('../config/defaultBotFlow');

// GET current bot flow configuration
router.get('/', (req, res) => {
  try {
    const rawSetting = db.getSetting('bot_flows_config');
    let flowConfig = defaultBotFlow;
    if (rawSetting) {
      try {
        const parsed = JSON.parse(rawSetting);
        if (parsed && typeof parsed === 'object') {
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

          flowConfig = {
            welcome: { ...defaultBotFlow.welcome, ...(parsed.welcome || {}) },
            sections: mergedSections
          };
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
