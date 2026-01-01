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

describe('Leaderboard Broadcast 1000 Subscribers Integration Test', () => {
  let httpServer: HTTPServer;
  let io: SocketIOServer;  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let scoreService: ScoreService;
  let leaderboardService: LeaderboardService;
  let websocketService: WebSocketService;
  let logger: winston.Logger;

  let subscribers: ClientSocket[] = [];
  let updaterClient: ClientSocket;

  const TEST_PORT = 4002;
  const SUBSCRIBER_COUNT = 1000;  const MONGODB_URL =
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
      maxHttpBufferSize: 1e8, // 100MB for large message handling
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
    // Close all subscribers
    subscribers.forEach((client) => {
      if (client?.connected) client.disconnect();
    });

    // Close updater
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

    // Reset subscribers array
    subscribers = [];
  });

  afterEach(() => {
    subscribers.forEach((client) => {
      if (client?.connected) client.disconnect();
    });
    if (updaterClient?.connected) updaterClient.disconnect();
  });

  it('should broadcast to 1000 subscribers without message loss', async () => {
    const region = 'NA';
    const gameMode = 'competitive';

    // Create 1000 subscriber clients
    console.log(`Creating ${SUBSCRIBER_COUNT} subscribers...`);
    const connectionPromises: Promise<void>[] = [];

    for (let i = 0; i < SUBSCRIBER_COUNT; i++) {
      const client = ioClient(`http://localhost:${TEST_PORT}`, {
        transports: ['websocket'],
        reconnection: false,
      });

      subscribers.push(client);

      connectionPromises.push(
        new Promise<void>((resolve) => {
          client.on('connect', resolve);
        })
      );
    }

    await Promise.all(connectionPromises);
    console.log(`All ${SUBSCRIBER_COUNT} subscribers connected`);

    // Subscribe all clients
    console.log('Subscribing all clients...');
    const subscriptionPromises = subscribers.map((client) => {
      return new Promise<any>((resolve) => {
        client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
      });
    });

    await Promise.all(subscriptionPromises);
    console.log('All clients subscribed');

    // Set up listeners to track received updates
    const updateReceivedFlags = new Array(SUBSCRIBER_COUNT).fill(false);
    const updatePromises = subscribers.map((client, index) => {
      return new Promise<any>((resolve) => {
        client.on('leaderboard-update', (data: any) => {
          updateReceivedFlags[index] = true;
          resolve(data);
        });
      });
    });

    // Submit score update
    console.log('Submitting score update...');
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-broadcast-test',
          playerName: 'Broadcast Test Player',
          score: 100000,
          region,
          gameMode,
          transactionId: 'txn-broadcast-1000',
        },
        resolve
      );
    });

    // Wait for all subscribers to receive updates (with timeout)
    console.log('Waiting for broadcasts...');
    const timeout = new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('Broadcast timeout after 30s')),
        30000
      )
    );

    try {
      await Promise.race([Promise.all(updatePromises), timeout]);
    } catch (error) {
      // Check how many received updates before timeout
      const receivedCount = updateReceivedFlags.filter(Boolean).length;
      console.log(
        `Received updates: ${receivedCount}/${SUBSCRIBER_COUNT} (${((receivedCount / SUBSCRIBER_COUNT) * 100).toFixed(2)}%)`
      );
      throw error;
    }

    // Verify all subscribers received the update
    const receivedCount = updateReceivedFlags.filter(Boolean).length;
    console.log(
      `Final count: ${receivedCount}/${SUBSCRIBER_COUNT} subscribers received updates`
    );

    expect(receivedCount).toBe(SUBSCRIBER_COUNT);
  }, 120000); // Increase timeout to 120 seconds

  it('should handle 1000 subscribers with acceptable latency', async () => {
    const region = 'EU';
    const gameMode = 'casual';

    // Create 1000 subscriber clients
    console.log(`Creating ${SUBSCRIBER_COUNT} subscribers...`);
    const connectionPromises: Promise<void>[] = [];

    for (let i = 0; i < SUBSCRIBER_COUNT; i++) {
      const client = ioClient(`http://localhost:${TEST_PORT}`, {
        transports: ['websocket'],
        reconnection: false,
      });

      subscribers.push(client);

      connectionPromises.push(
        new Promise<void>((resolve) => {
          client.on('connect', resolve);
        })
      );
    }

    await Promise.all(connectionPromises);

    // Subscribe all clients
    const subscriptionPromises = subscribers.map((client) => {
      return new Promise<any>((resolve) => {
        client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
      });
    });

    await Promise.all(subscriptionPromises);

    // Track latencies for each subscriber
    const latencies: number[] = [];
    let scoreSubmitTime: number;

    const updatePromises = subscribers.map((client) => {
      return new Promise<void>((resolve) => {
        client.on('leaderboard-update', () => {
          const receiveTime = Date.now();
          const latency = receiveTime - scoreSubmitTime;
          latencies.push(latency);
          resolve();
        });
      });
    });

    // Submit score update
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    scoreSubmitTime = Date.now();
    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-latency-test',
          playerName: 'Latency Test Player',
          score: 50000,
          region,
          gameMode,
          transactionId: 'txn-latency-1000',
        },
        resolve
      );
    });

    // Wait for all updates
    await Promise.all(updatePromises);

    // Calculate latency statistics
    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.5)];
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    const p99 = latencies[Math.floor(latencies.length * 0.99)];
    const max = latencies[latencies.length - 1];

    console.log(`Latency stats for ${SUBSCRIBER_COUNT} subscribers:`);
    console.log(`  p50: ${p50}ms`);
    console.log(`  p95: ${p95}ms`);
    console.log(`  p99: ${p99}ms`);
    console.log(`  max: ${max}ms`);

    // Assert acceptable latencies
    expect(p95).toBeLessThan(500); // p95 < 500ms
    expect(p99).toBeLessThan(1000); // p99 < 1s
  }, 120000); // Increase timeout to 120 seconds

  it('should maintain correct subscriber count metrics', async () => {
    const region = 'ASIA';
    const gameMode = 'ranked';

    // Create 100 subscribers (smaller test for metrics)
    const smallCount = 100;
    const connectionPromises: Promise<void>[] = [];

    for (let i = 0; i < smallCount; i++) {
      const client = ioClient(`http://localhost:${TEST_PORT}`, {
        transports: ['websocket'],
        reconnection: false,
      });

      subscribers.push(client);

      connectionPromises.push(
        new Promise<void>((resolve) => {
          client.on('connect', resolve);
        })
      );
    }

    await Promise.all(connectionPromises);

    // Subscribe all clients
    const subscriptionPromises = subscribers.map((client) => {
      return new Promise<any>((resolve) => {
        client.emit('subscribe-leaderboard', { region, gameMode }, resolve);
      });
    });

    await Promise.all(subscriptionPromises);

    // Check subscriber count
    const count = websocketService.getActiveSubscriberCount(region, gameMode);
    expect(count).toBe(smallCount);

    // Unsubscribe half the clients
    const unsubscribePromises = subscribers.slice(0, smallCount / 2).map((client) => {
      return new Promise<any>((resolve) => {
        client.emit('unsubscribe-leaderboard', { region, gameMode }, resolve);
      });
    });

    await Promise.all(unsubscribePromises);

    // Check updated count
    const newCount = websocketService.getActiveSubscriberCount(region, gameMode);
    expect(newCount).toBe(smallCount / 2);
  }, 30000);

  it('should handle mixed subscriptions across different regions/gameModes', async () => {
    const configs = [
      { region: 'NA', gameMode: 'competitive' },
      { region: 'EU', gameMode: 'casual' },
      { region: 'ASIA', gameMode: 'ranked' },
    ];

    // Create 300 subscribers (100 per config)
    const subscribersPerConfig = 100;
    const connectionPromises: Promise<void>[] = [];

    for (let configIndex = 0; configIndex < configs.length; configIndex++) {
      for (let i = 0; i < subscribersPerConfig; i++) {
        const client = ioClient(`http://localhost:${TEST_PORT}`, {
          transports: ['websocket'],
          reconnection: false,
        });

        subscribers.push(client);

        connectionPromises.push(
          new Promise<void>((resolve) => {
            client.on('connect', resolve);
          })
        );
      }
    }

    await Promise.all(connectionPromises);

    // Subscribe clients to their respective configs
    const subscriptionPromises = subscribers.map((client, index) => {
      const configIndex = Math.floor(index / subscribersPerConfig);
      const config = configs[configIndex];

      return new Promise<any>((resolve) => {
        client.emit('subscribe-leaderboard', config, resolve);
      });
    });

    await Promise.all(subscriptionPromises);

    // Verify subscriber counts for each config
    for (const config of configs) {
      const count = websocketService.getActiveSubscriberCount(
        config.region as any,
        config.gameMode as any
      );
      expect(count).toBe(subscribersPerConfig);
    }

    // Submit score update for NA competitive
    updaterClient = ioClient(`http://localhost:${TEST_PORT}`);
    await new Promise<void>((resolve) => {
      updaterClient.on('connect', resolve);
    });

    const updateReceivedCounts = [0, 0, 0];

    // Set up listeners for all subscribers
    subscribers.forEach((client, index) => {
      const configIndex = Math.floor(index / subscribersPerConfig);
      client.on('leaderboard-update', () => {
        updateReceivedCounts[configIndex]++;
      });
    });

    await new Promise<any>((resolve) => {
      updaterClient.emit(
        'score-update',
        {
          playerId: 'player-mixed-test',
          playerName: 'Mixed Test Player',
          score: 75000,
          region: 'NA',
          gameMode: 'competitive',
          transactionId: 'txn-mixed-1',
        },
        resolve
      );
    });

    // Wait for broadcasts
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Only NA competitive subscribers should receive update
    expect(updateReceivedCounts[0]).toBe(subscribersPerConfig); // NA competitive
    expect(updateReceivedCounts[1]).toBe(0); // EU casual
    expect(updateReceivedCounts[2]).toBe(0); // ASIA ranked
  }, 120000); // Increase timeout to 120 seconds
});
