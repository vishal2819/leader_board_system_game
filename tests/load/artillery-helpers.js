/**
 * Artillery helper functions for load testing
 * Provides random data generation for filter combinations
 */

module.exports = {
  /**
   * Select random region, game mode, and topN for queries
   */
  selectRandomFilters: function (context, events, done) {
    const regions = ['NA', 'EU', 'ASIA'];
    const gameModes = ['competitive', 'casual', 'ranked'];
    const topNValues = [10, 20, 50, 100];

    context.vars.region = regions[Math.floor(Math.random() * regions.length)];
    context.vars.gameMode = gameModes[Math.floor(Math.random() * gameModes.length)];
    context.vars.topN = topNValues[Math.floor(Math.random() * topNValues.length)];
    context.vars.$randomRegion = regions[Math.floor(Math.random() * regions.length)];
    context.vars.$randomGameMode = gameModes[Math.floor(Math.random() * gameModes.length)];

    return done();
  },

  /**
   * Log response time for debugging
   */
  logResponseTime: function (requestParams, response, context, ee, next) {
    if (response.timings) {
      console.log(`Response time: ${response.timings.response}ms`);
    }
    return next();
  },

  /**
   * Generate random player data for score submissions
   */
  generateScoreUpdate: function (context, events, done) {
    const regions = ['NA', 'EU', 'ASIA'];
    const gameModes = ['competitive', 'casual', 'ranked'];

    context.vars.playerId = `player_${Math.floor(Math.random() * 10000)}`;
    context.vars.playerName = `Player ${Math.floor(Math.random() * 10000)}`;
    context.vars.region = regions[Math.floor(Math.random() * regions.length)];
    context.vars.gameMode = gameModes[Math.floor(Math.random() * gameModes.length)];
    
    // Generate score based on game mode
    let maxScore;
    switch (context.vars.gameMode) {
      case 'competitive':
        maxScore = 100000;
        break;
      case 'casual':
        maxScore = 10000;
        break;
      case 'ranked':
        maxScore = 1000000;
        break;
      default:
        maxScore = 10000;
    }
    
    context.vars.score = Math.floor(Math.random() * maxScore);
    context.vars.transactionId = `txn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    return done();
  }
};
