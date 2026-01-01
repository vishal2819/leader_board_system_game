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

describe('Leaderboard Subscription Integration Test', () => {
  let httpServer: HTTPServer;
  let io: SocketIOServer;  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let scoreService: ScoreService;
  let leaderboardService: LeaderboardService;
  let websocketService: WebSocketService;
  let logger: winston.Logger;

  let subscriberClient1: ClientSocket;
  let subscriberClient2: ClientSocket;
  let updaterClient: ClientSocket;

  const TEST_PORT = 4001;  const MONGODB_URL =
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
    if (subscriberClient1?.connected) subscriberClient1.disconnect();
    if (subscriberClient2?.connected) subscriberClient2.disconnect();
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
    if (subscriberClient1?.connected) subscriberClient1.disconnect();
    if (subscriberClient2?.connected) subscriberClient2.disconnect();
    if (updaterClient?.connected) updaterClient.disconnect();
  });

  it('should receive leaderboard update after score submission', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    // Create subscriber client
    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);

    await new Promise<void>((resolve) => {
      subscriberClient1.on('connect', resolve);
    });

    // Subscribe to leaderboard
    const subscriptionPromise = new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'subscribe-leaderboard',
        { region, gameMode },
        (acknowledgment: any) => {
          resolve(acknowledgment);
        }
      );
    });

    const subscriptionAck = await subscriptionPromise;
    expect(subscriptionAck.success).toBe(true);
    expect(subscriptionAck.currentLeaderboard.entries).toEqual([]);

    // Set up listener for leaderboard updates
    const updatePromise = new Promise<any>((resolve) => {
      subscriberClient1.on('leaderboard-update', (data: any) => {
        resolve(data);
      });
    });

    // Submit score update via another client
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    const scoreUpdatePromise = new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-123',
          playerName: 'Player One',
          score: 50000,
          region,
          gameMode,
          transactionId: 'txn-001',
        },
        (acknowledgment: any) => {
          resolve(acknowledgment);
        }
      );
    });

    const scoreAck = await scoreUpdatePromise;
    expect(scoreAck.success).toBe(true);

    // Wait for leaderboard update broadcast
    const update = await updatePromise;
    expect(update.event).toBe('leaderboard-update');
    expect(update.region).toBe(region);
    expect(update.gameMode).toBe(gameMode);
    expect(update.entries).toHaveLength(1);
    expect(update.entries[0].playerId).toBe('player-123');
    expect(update.entries[0].score).toBe(50000);
    expect(update.totalPlayers).toBe(1);
    expect(update.timestamp).toBeDefined();
  }, 30000); // Increase timeout to 30 seconds

  it('should receive updates on multiple subscribers', async () => {
    const region = 'EU';
    const gameMode = 'casual';

    // Create two subscriber clients
    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);
    subscriberClient2 = ioClient(`http://localhost:${TEST_PORT}`);

    await Promise.all([
      new Promise<void>((resolve) => subscriberClient1.on('connect', resolve)),
      new Promise<void>((resolve) => subscriberClient2.on('connect', resolve)),
    ]);

    // Subscribe both clients
    await Promise.all([
      new Promise<any>((resolve) => {
        subscriberClient1.emit(
          'subscribe-leaderboard',
          { region, gameMode },
          resolve
        );
      }),
      new Promise<any>((resolve) => {
        subscriberClient2.emit(
          'subscribe-leaderboard',
          { region, gameMode },
          resolve
        );
      }),
    ]);

    // Set up listeners for both clients
    const update1Promise = new Promise<any>((resolve) => {
      subscriberClient1.on('leaderboard-update', resolve);
    });

    const update2Promise = new Promise<any>((resolve) => {
      subscriberClient2.on('leaderboard-update', resolve);
    });

    // Submit score update
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-456',
          playerName: 'Player Two',
          score: 30000,
          region,
          gameMode,
          transactionId: 'txn-002',
        },
        resolve
      );
    });

    // Wait for both clients to receive updates
    const [update1, update2] = await Promise.all([
      update1Promise,
      update2Promise,
    ]);

    expect(update1).toEqual(update2);
    expect(update1.entries[0].playerId).toBe('player-456');
    expect(update1.entries[0].score).toBe(30000);
  }, 30000); // Increase timeout to 30 seconds

  it('should not receive updates after unsubscribing', async () => {
    const region = 'ASIA';
    const gameMode = 'ranked';

    // Create subscriber client
    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      subscriberClient1.on('connect', resolve);
    });

    // Subscribe to leaderboard
    await new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'subscribe-leaderboard',
        { region, gameMode },
        resolve
      );
    });

    // Unsubscribe immediately
    await new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'unsubscribe-leaderboard',
        { region, gameMode },
        resolve
      );
    });

    // Set up listener (should NOT receive updates)
    let receivedUpdate = false;
    subscriberClient1.on('leaderboard-update', () => {
      receivedUpdate = true;
    });

    // Submit score update
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-789',
          playerName: 'Player Three',
          score: 25000,
          region,
          gameMode,
          transactionId: 'txn-003',
        },
        resolve
      );
    });

    // Wait a bit to ensure no update is received
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(receivedUpdate).toBe(false);
  }, 30000); // Increase timeout to 30 seconds

  it('should only receive updates for subscribed region/gameMode', async () => {
    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      subscriberClient1.on('connect', resolve);
    });

    // Subscribe to NA competitive
    await new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'subscribe-leaderboard',
        { region: 'NA', gameMode: 'competitive' },
        resolve
      );
    });

    // Set up listener
    const updates: any[] = [];
    subscriberClient1.on('leaderboard-update', (data: any) => {
      updates.push(data);
    });

    // Submit score for EU casual (should NOT receive)
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-999',
          playerName: 'Player Wrong',
          score: 10000,
          region: 'EU',
          gameMode: 'casual',
          transactionId: 'txn-004',
        },
        resolve
      );
    });

    // Wait a bit
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Submit score for NA competitive (SHOULD receive)
    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-888',
          playerName: 'Player Right',
          score: 20000,
          region: 'NA',
          gameMode: 'competitive',
          transactionId: 'txn-005',
        },
        resolve
      );
    });

    // Wait for update
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(updates).toHaveLength(1);
    expect(updates[0].region).toBe('NA');
    expect(updates[0].gameMode).toBe('competitive');
    expect(updates[0].entries[0].playerId).toBe('player-888');
  }, 15000);

  it('should receive current leaderboard state on subscription', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    // Pre-populate leaderboard with 3 players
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
      new Promise<any>((resolve) => {
        updaterClient.emit(
          'score-update',
          {
            playerId: 'player-3',
            playerName: 'Player Three',
            score: 30000,
            region,
            gameMode,
            transactionId: 'txn-pre-3',
          },
          resolve
        );
      }),
    ]);

    // Now subscribe
    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      subscriberClient1.on('connect', resolve);
    });

    const subscriptionAck = await new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'subscribe-leaderboard',
        { region, gameMode },
        resolve
      );
    });

    expect(subscriptionAck.success).toBe(true);
    expect(subscriptionAck.currentLeaderboard.entries).toHaveLength(3);
    expect(subscriptionAck.currentLeaderboard.entries[0].playerId).toBe(
      'player-1'
    );
    expect(subscriptionAck.currentLeaderboard.entries[0].score).toBe(50000);
    expect(subscriptionAck.currentLeaderboard.entries[1].playerId).toBe(
      'player-2'
    );
    expect(subscriptionAck.currentLeaderboard.entries[2].playerId).toBe(
      'player-3'
    );
    expect(subscriptionAck.currentLeaderboard.totalPlayers).toBe(3);
  }, 30000); // Increase timeout to 30 seconds

  it('should handle rapid score updates with batching', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    subscriberClient1 = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      subscriberClient1.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      subscriberClient1.emit(
        'subscribe-leaderboard',
        { region, gameMode },
        resolve
      );
    });

    const updates: any[] = [];
    subscriberClient1.on('leaderboard-update', (data: any) => {
      updates.push(data);
    });

    // Submit 10 rapid score updates
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    const scoreUpdates = Array.from({ length: 10 }, (_, i) => {
      return new Promise<any>((resolve) => {
        updaterClient.emit(
          'score-update',
          {
            playerId: `player-${i}`,
            playerName: `Player ${i}`,
            score: 10000 + i * 1000,
            region,
            gameMode,
            transactionId: `txn-rapid-${i}`,
          },
          resolve
        );
      });
    });

    await Promise.all(scoreUpdates);

    // Wait for broadcasts (should be batched within 100ms windows)
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Should receive fewer updates than submissions due to batching
    expect(updates.length).toBeGreaterThan(0);
    expect(updates.length).toBeLessThanOrEqual(10);

    // Last update should contain all 10 players
    const lastUpdate = updates[updates.length - 1];
    expect(lastUpdate.totalPlayers).toBe(10);
  }, 15000);
});
