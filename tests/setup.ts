// Global test setup
beforeAll(() => {
  // Set test environment variables
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error';
  process.env.MONGODB_URL = 'mongodb://localhost:27017/leaderboard-test';
});

afterAll(() => {
  // Cleanup can be added here
});
