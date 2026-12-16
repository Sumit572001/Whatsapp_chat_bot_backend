const express = require('express');
const router = express.Router();
const db = require('../database/db');
const config = require('../config/config');

router.get('/', (req, res) => {
  try {
    const saved = db.getAllSettings();
    res.json({
      whatsapp: {
        phoneNumberId: saved.whatsapp_phone_number_id || config.whatsapp.phoneNumberId,
        hasAccessToken: !!(saved.whatsapp_access_token || config.whatsapp.accessToken),
        businessAccountId: saved.whatsapp_business_account_id || config.whatsapp.businessAccountId,
        verifyToken: saved.whatsapp_verify_token || config.whatsapp.verifyToken,
        publicBaseUrl: saved.whatsapp_public_base_url || config.whatsapp.publicBaseUrl || ''
      },
      ai: {
        provider: saved.ai_provider || config.ai.provider || 'gemini',
        hasGeminiKey: !!(saved.gemini_api_key || config.ai.geminiApiKey),
        hasOpenaiKey: !!(saved.openai_api_key || config.ai.openaiApiKey)
      },
      company: {
        name: saved.company_name || config.company.name,
        phone: saved.company_phone || config.company.phone,
        email: saved.company_email || config.company.email,
        address: saved.company_address || config.company.address,
        workingHours: saved.company_working_hours || config.company.workingHours
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', (req, res) => {
  try {
    const { whatsapp, ai, company } = req.body;

    if (whatsapp) {
      if (whatsapp.phoneNumberId !== undefined) {
        db.setSetting('whatsapp_phone_number_id', whatsapp.phoneNumberId);
        config.whatsapp.phoneNumberId = whatsapp.phoneNumberId;
      }
      if (whatsapp.accessToken !== undefined && whatsapp.accessToken.trim() !== '') {
        db.setSetting('whatsapp_access_token', whatsapp.accessToken);
        config.whatsapp.accessToken = whatsapp.accessToken;
      }
      if (whatsapp.businessAccountId !== undefined) {
        db.setSetting('whatsapp_business_account_id', whatsapp.businessAccountId);
        config.whatsapp.businessAccountId = whatsapp.businessAccountId;
      }
      if (whatsapp.verifyToken !== undefined) {
        db.setSetting('whatsapp_verify_token', whatsapp.verifyToken);
        config.whatsapp.verifyToken = whatsapp.verifyToken;
      }
      if (whatsapp.publicBaseUrl !== undefined) {
        const cleanUrl = String(whatsapp.publicBaseUrl || '').trim().replace(/\/+$/, '');
        db.setSetting('whatsapp_public_base_url', cleanUrl);
        config.whatsapp.publicBaseUrl = cleanUrl;
      }
    }

    if (ai) {
      if (ai.provider !== undefined) {
        db.setSetting('ai_provider', ai.provider);
        config.ai.provider = ai.provider;
      }
      if (ai.geminiApiKey !== undefined && ai.geminiApiKey.trim() !== '') {
        db.setSetting('gemini_api_key', ai.geminiApiKey);
        config.ai.geminiApiKey = ai.geminiApiKey;
      }
      if (ai.openaiApiKey !== undefined && ai.openaiApiKey.trim() !== '') {
        db.setSetting('openai_api_key', ai.openaiApiKey);
        config.ai.openaiApiKey = ai.openaiApiKey;
      }
    }

    if (company) {
      if (company.name !== undefined) {
        db.setSetting('company_name', company.name);
        config.company.name = company.name;
      }
      if (company.phone !== undefined) {
        db.setSetting('company_phone', company.phone);
        config.company.phone = company.phone;
      }
      if (company.email !== undefined) {
        db.setSetting('company_email', company.email);
        config.company.email = company.email;
      }
      if (company.address !== undefined) {
        db.setSetting('company_address', company.address);
        config.company.address = company.address;
      }
    }

    res.json({ success: true, message: 'Settings saved successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

