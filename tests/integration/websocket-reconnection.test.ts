import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { Server as SocketIOServer } from 'socket.io';
import { createServer, Server as HTTPServer } from 'http';
import mongoose from 'mongoose';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { ScoreService } from '../../src/services/score.service';
import { LeaderboardService } from '../../src/services/leaderboard.service';
import { WebSocketService } from '../../src/services/websocket.service';
import { setupWebSocketHandlers } from '../../src/handlers/websocket.handler';
import winston from 'winston';

describe('WebSocket Reconnection Integration Test', () => {
  let httpServer: HTTPServer;
  let io: SocketIOServer;  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let scoreService: ScoreService;
  let leaderboardService: LeaderboardService;
  let websocketService: WebSocketService;
  let logger: winston.Logger;

  let client: ClientSocket;
  let updaterClient: ClientSocket;

  const TEST_PORT = 4003;  const MONGODB_URL =
    process.env.MONGODB_URL || 'mongodb://localhost:27017/leaderboard-test';

  beforeAll(async () => {
    // Create logger
    logger = winston.createLogger({ silent: true });

    // Connect to MongoDB
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URL);
    await mongoose.connection.dropDatabase();

    // Initialize repositories
    MongoLeaderboardRepository = new MongoLeaderboardRepository(logger);
    mongoDBRepository = new MongoDBRepository(logger);

    // Initialize services
    scoreService = new ScoreService(
      leaderboardRepository,
      mongoDBRepository,
      logger
    );
    leaderboardService = new LeaderboardService(
      leaderboardRepository,
      mongoDBRepository,
      logger
    );

    // Initialize HTTP and WebSocket servers
    httpServer = createServer();
    io = new SocketIOServer(httpServer, {
      cors: {
        origin: '*',
      },
      pingTimeout: 5000,
      pingInterval: 2000,
    });

    websocketService = new WebSocketService(
      io,
      MongoLeaderboardRepository,
      leaderboardService,
      logger
    );

    setupWebSocketHandlers(
      io,
      scoreService,
      leaderboardService,
      websocketService,
      logger
    );

    // Start server
    await new Promise<void>((resolve) => {
      httpServer.listen(TEST_PORT, resolve);
    });
  });

  afterAll(async () => {
    // Close all clients
    if (client?.connected) client.disconnect();
    if (updaterClient?.connected) updaterClient.disconnect();

    // Close servers
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    // Close database connections    await mongoose.connection.close();
  });

  beforeEach(async () => {
    // Clean up MongoDB
    // Clean up MongoDB
    await mongoose.connection.dropDatabase();
  });

  afterEach(() => {
    if (client?.connected) client.disconnect();
    if (updaterClient?.connected) updaterClient.disconnect();
  });

  it('should automatically reconnect after disconnect', async () => {
    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: true,
      reconnectionDelay: 100,
      reconnectionAttempts: 5,
    });

    // Wait for initial connection
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    expect(client.connected).toBe(true);
    const initialSocketId = client.id;

    // Disconnect
    client.disconnect();
    expect(client.connected).toBe(false);

    // Wait for reconnection
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    expect(client.connected).toBe(true);
    expect(client.id).not.toBe(initialSocketId); // New socket ID after reconnect
  }, 30000); // Increase timeout to 30 seconds

  it('should resume subscription after reconnection', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: true,
      reconnectionDelay: 100,
      reconnectionAttempts: 5,
    });

    // Initial connection and subscription
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
    });

    // Disconnect
    client.disconnect();

    // Wait for reconnection
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    // Re-subscribe after reconnect
    const resubscribeAck = await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
    });

    expect(resubscribeAck.success).toBe(true);

    // Verify updates are received after reconnect
    const updatePromise = new Promise<any>((resolve) => {
      client.on('leaderboard-update', resolve);
    });

    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-reconnect-test',
          playerName: 'Reconnect Test',
          score: 50000,
          region,
          gameMode,
          transactionId: 'txn-reconnect-1',
        },
        resolve
      );
    });

    const update = await updatePromise;
    expect(update.entries[0].playerId).toBe('player-reconnect-test');
  }, 30000); // Increase timeout to 30 seconds

  it('should receive current leaderboard state on reconnect subscription', async () => {
    const region = 'EU';
    const gameMode = 'casual';

    // Pre-populate leaderboard
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await Promise.all([
      new Promise<any>((resolve) => {
        updaterClient.emit(
          'score-update',
          {
            playerId: 'player-1',
            playerName: 'Player One',
            score: 50000,
            region,
            gameMode,
            transactionId: 'txn-pre-1',
          },
          resolve
        );
      }),
      new Promise<any>((resolve) => {
        updaterClient.emit(
          'score-update',
          {
            playerId: 'player-2',
            playerName: 'Player Two',
            score: 40000,
            region,
            gameMode,
            transactionId: 'txn-pre-2',
          },
          resolve
        );
      }),
    ]);

    // Connect client
    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: true,
      reconnectionDelay: 100,
      reconnectionAttempts: 5,
    });

    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    // Subscribe
    await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
    });

    // Disconnect
    client.disconnect();

    // Submit new score while disconnected
    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-3',
          playerName: 'Player Three',
          score: 60000,
          region,
          gameMode,
          transactionId: 'txn-during-disconnect',
        },
        resolve
      );
    });

    // Reconnect
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    // Re-subscribe and get current state
    const resubscribeAck = await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
    });

    expect(resubscribeAck.success).toBe(true);
    expect(resubscribeAck.currentLeaderboard.entries).toHaveLength(3);
    expect(resubscribeAck.currentLeaderboard.entries[0].playerId).toBe(
      'player-3'
    ); // New top player
    expect(resubscribeAck.currentLeaderboard.entries[0].score).toBe(60000);
  }, 30000); // Increase timeout to 30 seconds

  it('should handle multiple reconnect cycles', async () => {
    const region = 'ASIA';
    const gameMode = 'ranked';

    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: true,
      reconnectionDelay: 100,
      reconnectionAttempts: 10,
    });

    // Initial connection
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    // Perform 5 disconnect/reconnect cycles
    for (let i = 0; i < 5; i++) {
      // Disconnect
      client.disconnect();
      expect(client.connected).toBe(false);

      // Wait for reconnection
      await new Promise<void>((resolve) => {
        client.on('connect', resolve);
      });

      expect(client.connected).toBe(true);

      // Verify subscription works after each reconnect
      const subscribeAck = await new Promise<any>((resolve) => {
        client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
      });

      expect(subscribeAck.success).toBe(true);
    }
  }, 30000);

  it('should clean up subscriptions on disconnect', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: false, // Disable reconnection for this test
    });

    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
    });

    // Verify subscription exists
    let count = websocketService.getActiveSubscriberCount(region, gameMode);
    expect(count).toBe(1);

    // Disconnect
    client.disconnect();

    // Wait for disconnect to be processed
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Verify subscription is cleaned up
    count = websocketService.getActiveSubscriberCount(region, gameMode);
    expect(count).toBe(0);
  }, 30000); // Increase timeout to 30 seconds

  it('should handle reconnect with different subscription', async () => {
    const region1 = 'NA';
    const gameMode1 = 'competitive';
    const region2 = 'EU';
    const gameMode2 = 'casual';

    client = ioClient(`http://localhost:${TEST_PORT}`, {
      reconnection: true,
      reconnectionDelay: 100,
      reconnectionAttempts: 5,
    });

    // Initial connection and subscription
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region: region1, gameMode: gameMode1 }, resolve);
    });

    // Disconnect
    client.disconnect();

    // Wait for reconnection
    await new Promise<void>((resolve) => {
      client.on('connect', resolve);
    });

    // Subscribe to different region/gameMode
    const resubscribeAck = await new Promise<any>((resolve) => {
      client.emit('subscribe-leaderboard', { region: region2, gameMode: gameMode2 }, resolve);
    });

    expect(resubscribeAck.success).toBe(true);
    expect(resubscribeAck.region).toBe(region2);
    expect(resubscribeAck.gameMode).toBe(gameMode2);

    // Verify only receives updates for new subscription
    const updates: any[] = [];
    client.on('leaderboard-update', (data: any) => {
      updates.push(data);
    });

    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    // Submit score for old subscription (should NOT receive)
    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-old',
          playerName: 'Old Player',
          score: 10000,
          region: region1,
          gameMode: gameMode1,
          transactionId: 'txn-old',
        },
        resolve
      );
    });

    // Wait a bit
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Submit score for new subscription (SHOULD receive)
    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-new',
          playerName: 'New Player',
          score: 20000,
          region: region2,
          gameMode: gameMode2,
          transactionId: 'txn-new',
        },
        resolve
      );
    });

    // Wait for update
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(updates).toHaveLength(1);
    expect(updates[0].region).toBe(region2);
    expect(updates[0].gameMode).toBe(gameMode2);
  }, 30000); // Increase timeout to 30 seconds
});
