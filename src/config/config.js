const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const config = {
  port: process.env.PORT || 5000,
  env: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/Whatsapp_chatbot',
  whatsapp: {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || 'nyati_whatsapp_webhook_secret_2026',
    publicBaseUrl: process.env.PUBLIC_BASE_URL || '',
    graphApiUrl: process.env.WHATSAPP_GRAPH_API_URL || 'https://graph.facebook.com/v25.0'
  },
  ai: {
    provider: process.env.AI_PROVIDER || 'gemini',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    openaiApiKey: process.env.OPENAI_API_KEY || ''
  },
  company: {
    name: process.env.COMPANY_NAME || 'Nyati Group',
    phone: process.env.COMPANY_SUPPORT_PHONE || '+91 98765 43210',
    email: process.env.COMPANY_EMAIL || 'support@nyatigroup.com',
    address: 'Nyati Unitree, Nagar Road, Yerwada, Pune, Maharashtra 411006',
    workingHours: 'Monday - Saturday: 9:00 AM to 7:00 PM IST'
  }
};

module.exports = config;

