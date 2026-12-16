/**
 * Default Bot Flow and Automated Responses Template
 * Dynamic, extensible sections that admin can customize, add, or delete.
 */
const defaultBotFlow = {
  welcome: {
    triggers: ['hi', 'hello', 'hey', 'namaste', 'start', 'restart', 'menu', 'help'],
    header: '🏗️ Nyati Real Estate Services',
    mediaUrl: '',
    message: 'Namaste {name}! Welcome to *Nyati Group*! 🏗️\n\nI am your 24/7 AI-Powered Construction & Real Estate Assistant.\n\nPlease choose an option below or type any question in Hindi or English:',
    footer: 'Select an option or type your query',
    buttons: [
      { id: 'sec_projects', title: '🏢 Our Projects' },
      { id: 'sec_status', title: '📊 Project Status' },
      { id: 'btn_menu_more', title: '📋 Main Menu' }
    ]
  },
  mainMenu: {
    header: '🏗️ Nyati Main Directory',
    body: 'Explore our projects below (scroll horizontally) and click View Project for details:',
    buttonText: 'Explore Options',
    sectionTitle: 'Nyati Directory & Services',
    footer: 'Select any option to continue',
    items: []
  },
  sections: []
};

module.exports = defaultBotFlow;
