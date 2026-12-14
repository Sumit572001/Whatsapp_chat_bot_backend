/**
 * Default Bot Flow and Automated Responses Template
 * Dynamic, extensible sections that admin can customize, add, or delete.
 */
const defaultBotFlow = {
  welcome: {
    triggers: ['hi', 'hello', 'hey', 'namaste', 'start', 'restart', 'menu', 'help'],
    header: '🏗️ Nyati Real Estate Services',
    mediaUrl: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1000&q=80',
    message: 'Namaste {name}! Welcome to *Nyati Group*! 🏗️\n\nI am your 24/7 AI-Powered Construction & Real Estate Assistant.\n\nPlease choose an option below or type any question in Hindi or English:',
    footer: 'Select an option or type your query',
    buttons: [
      { id: 'sec_projects', title: '🏢 Our Projects' },
      { id: 'sec_status', title: '📊 Project Status' },
      { id: 'btn_menu_more', title: '📋 Main Menu' }
    ]
  },
  sections: [
    {
      id: 'sec_projects',
      title: '🏢 Our Projects',
      description: 'Explore luxury residential, commercial & infrastructure',
      keywords: ['project', 'projects', 'flats', 'flat', 'apartment', 'apartments', 'towers', 'units'],
      replyType: 'projects_list',
      reply: 'Here are our premier ongoing projects. Select any project to view live milestones, RERA number, and brochure.',
      buttons: [
        { id: 'btn_menu_more', title: '📋 Main Menu' },
        { id: 'sec_visit', title: '🚗 Book Site Visit' }
      ]
    },
    {
      id: 'sec_status',
      title: '📊 Project Status',
      description: 'Live construction progress & handover dates',
      keywords: ['status', 'progress', 'handover', 'completion', 'update', 'work progress'],
      replyType: 'status_overview',
      reply: 'Real-time construction monitoring reports from site engineers.',
      buttons: [
        { id: 'sec_projects', title: '🏢 View Projects' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_pricing',
      title: '💰 Pricing & Budget',
      description: '2 BHK, 3 BHK starting prices & payment plans',
      keywords: ['price', 'pricing', 'rate', 'cost', 'budget', 'bhav', 'kimat', 'cost sheet', 'payment plan'],
      replyType: 'text',
      reply: '💰 *Nyati Pricing & Payment Plans:*\n\n• Premium 2 BHK Residences starting from ₹85 Lakhs*\n• Ultra-Luxury 3 & 4 BHK Sky Suites from ₹1.65 Crores*\n\n✅ Construction-Linked Payment Plans (CLP)\n✅ Pre-approved loans from SBI, HDFC, ICICI, Axis Bank\n\nWhich project pricing would you like to know more about: *Nyati Elysia* or *Nyati Emerald*?',
      buttons: [
        { id: 'sec_projects', title: '🏢 View Projects' },
        { id: 'sec_visit', title: '🚗 Book Site Visit' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_visit',
      title: '🚗 Book Site Visit',
      description: 'Schedule site tour with complimentary chauffeur',
      keywords: ['visit', 'site visit', 'appointment', 'tour', 'inspection', 'sample flat', 'dekha'],
      replyType: 'site_visit',
      reply: '📅 *Schedule a Project Site Visit*\n\nPlease reply with your preferred project name and suitable date & time.\n\n_Example: "Nyati Elysia, Saturday 11 AM, 2 persons"_\n\nOur sales relationship team will confirm your gate pass and complimentary chauffeur service!',
      buttons: [
        { id: 'sec_projects', title: '🏢 View Projects' },
        { id: 'sec_query', title: '📝 Support Help' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_about',
      title: 'ℹ️ About Company',
      description: '25+ years experience, ISO accreditations',
      keywords: ['about company', 'about us', 'company profile', 'history', 'experience', 'who is nyati', 'director'],
      replyType: 'text',
      reply: '🏢 *About Nyati Group*\n\nNyati Group is a premier real estate, engineering, and infrastructure enterprise with 25+ years of excellence across residential, commercial IT hubs, and public infrastructure.\n\n🏆 Landmark Developments Delivered\n🌱 Sustainable IGBC Platinum Green Building Certified\n📐 5D BIM & Digital Engineering Execution\n📜 ISO 9001, ISO 14001, and ISO 45001 Accredited\n\n📍 *Head Office:* Nyati Unitree, Nagar Road, Yerwada, Pune, Maharashtra 411006.\n📞 *Helpline:* +91 98765 43210\n✉️ *Email:* sales@nyatigroup.com',
      buttons: [
        { id: 'sec_projects', title: '🏢 Our Projects' },
        { id: 'sec_contact', title: '📞 Contact Us' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_services',
      title: '🛠️ Our Services',
      description: 'EPC contracting, BIM architecture & development',
      keywords: ['service', 'services', 'contracting', 'epc', 'engineering', 'bim'],
      replyType: 'text',
      reply: '🛠️ *Our Core Services & Developments*\n\n1. 🏢 *Luxury Residential Towers:* Ultra-premium sky residences with world-class clubhouse & wellness amenities.\n2. 🏬 *Commercial & IT Parks:* Grade-A green office parks with advanced IoT HVAC & smart building automation.\n3. 🌉 *EPC Infrastructure:* Elevated corridors, roads, and civil infrastructure delivered on time.\n4. 📑 *Transparent Customer Experience:* Live milestone-based progress tracking and digitised handover.',
      buttons: [
        { id: 'sec_projects', title: '🏢 View Projects' },
        { id: 'sec_visit', title: '🚗 Schedule Visit' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_loans',
      title: '🏦 Home Loans & Banks',
      description: 'Pre-approved banking partners & low interest',
      keywords: ['loan', 'home loan', 'bank', 'banks', 'emi', 'finance', 'interest', 'sbi', 'hdfc'],
      replyType: 'text',
      reply: '🏦 *Pre-Approved Home Loan Partners:*\n\n• State Bank of India (SBI)\n• HDFC Bank\n• ICICI Bank\n• Axis Bank\n\nSpecial festive interest rates starting @ 8.35% with zero processing fee. Reply with "Loan Help" to connect with our banking executive.',
      buttons: [
        { id: 'sec_pricing', title: '💰 Pricing Info' },
        { id: 'sec_query', title: '📝 Loan Query' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_contact',
      title: '📞 Contact Us',
      description: 'Office addresses, helplines & operating hours',
      keywords: ['contact', 'office', 'phone', 'address', 'call', 'location', 'where', 'kaha'],
      replyType: 'text',
      reply: '📞 *Get In Touch With Nyati Group*\n\n🏢 *Head Office:*\nNyati Unitree, Nagar Road, Yerwada, Pune, Maharashtra 411006.\n\n☎️ *Helpline:* +91 98765 43210\n✉️ *Official Email:* sales@nyatigroup.com / support@nyatigroup.com\n⏰ *Operating Hours:* Monday - Sunday (10:00 AM - 6:30 PM)',
      buttons: [
        { id: 'sec_visit', title: '🚗 Book Visit' },
        { id: 'sec_query', title: '📝 Raise Query' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    },
    {
      id: 'sec_query',
      title: '📝 Raise a Query',
      description: 'Log ticket or customer grievance with tracking ID',
      keywords: ['query', 'complaint', 'ticket', 'shikayat', 'issue', 'problem', 'help me'],
      replyType: 'raise_query',
      reply: '📝 *Raise a Query / Customer Grievance*\n\nPlease type your question, issue, or complaint below in one message.\n\nOur system will instantly generate a verified Ticket ID for you.',
      buttons: [
        { id: 'sec_projects', title: '🏢 Our Projects' },
        { id: 'btn_menu_more', title: '📋 Main Menu' }
      ]
    }
  ]
};

module.exports = defaultBotFlow;
