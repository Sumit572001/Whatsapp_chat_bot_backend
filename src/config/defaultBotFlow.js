/**
 * Default Bot Flow Configuration (Visual Tree Flow starting from Hi / Hello)
 */
const defaultBotFlow = {
  flowTree: {
    triggers: ['hi', 'hii', 'hello', 'hey', 'namaste', 'start', 'menu'],
    rootNode: null
  }
};

module.exports = defaultBotFlow;
