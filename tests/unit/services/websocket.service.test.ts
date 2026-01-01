import { WebSocketService } from '../../../src/services/websocket.service';
import { LeaderboardService } from '../../../src/services/leaderboard.service';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { createServer } from 'http';
// MongoDB client not needed
import winston from 'winston';

// Mock dependencies
jest.mock('data-access/mongo-leaderboard.repository');
jest.mock('../../../src/services/leaderboard.service');
jest.mock('ioredis');

describe('WebSocketService Unit Tests', () => {
  let websocketService: WebSocketService;
  let mockSocketIOServer: SocketIOServer;
  let mockMongoLeaderboardRepository: jest.Mocked<MongoLeaderboardRepository>;
  let mockLeaderboardService: jest.Mocked<LeaderboardService>;
  let mockSocket: Partial<Socket>;
  let mockLogger: winston.Logger;

  beforeEach(() => {
    // Create HTTP server and Socket.IO instance
    const httpServer = createServer();
    mockSocketIOServer = new SocketIOServer(httpServer);

    // Create mock logger
    mockLogger = winston.createLogger({
      silent: true,
    });

    // Create mock MongoDB
    const mockRedisClient = new MongoDB() as jest.Mocked<MongoDB>;

    // Create mock MongoDB repository
    const mockMongoDBRepository = new MongoDBRepository(
      mockLogger
    ) as jest.Mocked<MongoDBRepository>;

    // Create mock MongoDB repository
    mockMongoLeaderboardRepository = new MongoLeaderboardRepository(
      // mockRedisClient,
      mockLogger
    ) as jest.Mocked<MongoLeaderboardRepository>;

    // Create mock Leaderboard service
    mockLeaderboardService = new LeaderboardService(
      mockMongoLeaderboardRepository,
      mockMongoDBRepository,
      mockLogger
    ) as jest.Mocked<LeaderboardService>;

    // Create WebSocket service instance
    websocketService = new WebSocketService(
      mockSocketIOServer,
      mockLeaderboardService,
      mockLogger
    );

    // Create mock socket
    mockSocket = {
      id: 'socket-123',
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
      rooms: new Set(['socket-123']),
    };

    // Set default mock for getTopN
    mockLeaderboardService.getTopN = jest.fn().mockResolvedValue({
      entries: [],
      totalPlayers: 0,
      timestamp: new Date(),
      region: 'NA',
      gameMode: 'competitive',
      topN: 10,
    });
  });

  describe('subscribeToLeaderboard', () => {
    it('should subscribe socket to leaderboard room', async () => {
      const region = 'NA';
      const gameMode = 'competitive';
      const expectedRoom = 'leaderboard:NA:competitive';

      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [
          {
            rank: 1,
            playerId: 'player-123',
            playerName: 'Player One',
            score: 50000,
          },
        ],
        totalPlayers: 100,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      expect(mockSocket.join).toHaveBeenCalledWith(expectedRoom);
      expect(mockLeaderboardService.getTopN).toHaveBeenCalledWith(
        region,
        gameMode,
        10,
        'websocket'
      );
    });

    it('should return current leaderboard on subscription', async () => {
      const region = 'EU';
      const gameMode = 'casual';
      const mockLeaderboard = {
        entries: [
          {
            rank: 1,
            playerId: 'player-456',
            playerName: 'Player Two',
            score: 30000,
          },
        ],
        totalPlayers: 50,
        timestamp: new Date().toISOString(),
      };

      mockLeaderboardService.getTopN.mockResolvedValue(mockLeaderboard);

      const result = await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      expect(result).toEqual(mockLeaderboard);
    });

    it('should handle empty leaderboard on subscription', async () => {
      const region = 'ASIA';
      const gameMode = 'ranked';
      const emptyLeaderboard = {
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      };

      mockLeaderboardService.getTopN.mockResolvedValue(emptyLeaderboard);

      const result = await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      expect(result).toEqual(emptyLeaderboard);
    });

    it('should throw error for invalid region', async () => {
      const invalidRegion = 'INVALID' as any;
      const gameMode = 'competitive';

      await expect(
        websocketService.subscribeToLeaderboard(
          mockSocket as Socket,
          invalidRegion,
          gameMode
        )
      ).rejects.toThrow();
    });

    it('should throw error for invalid gameMode', async () => {
      const region = 'NA';
      const invalidGameMode = 'invalid' as any;

      await expect(
        websocketService.subscribeToLeaderboard(
          mockSocket as Socket,
          region,
          invalidGameMode
        )
      ).rejects.toThrow();
    });

    it('should track subscription in internal state', async () => {
      const region = 'NA';
      const gameMode = 'competitive';

      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      const subscriptions = websocketService.getSubscriptions(mockSocket.id!);
      expect(subscriptions).toContain('leaderboard:NA:competitive');
    });
  });

  describe('unsubscribeFromLeaderboard', () => {
    it('should unsubscribe socket from leaderboard room', async () => {
      const region = 'NA';
      const gameMode = 'competitive';
      const room = 'leaderboard:NA:competitive';

      // First subscribe
      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      // Then unsubscribe
      await websocketService.unsubscribeFromLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      expect(mockSocket.leave).toHaveBeenCalledWith(room);
    });

    it('should remove subscription from internal state', async () => {
      const region = 'EU';
      const gameMode = 'casual';

      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      await websocketService.unsubscribeFromLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      const subscriptions = websocketService.getSubscriptions(mockSocket.id!);
      expect(subscriptions).not.toContain('leaderboard:EU:casual');
    });

    it('should handle unsubscribe from non-subscribed room', async () => {
      const region = 'ASIA';
      const gameMode = 'ranked';

      await expect(
        websocketService.unsubscribeFromLeaderboard(
          mockSocket as Socket,
          region,
          gameMode
        )
      ).resolves.not.toThrow();
    });
  });

  describe('broadcastLeaderboardUpdate', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
    });

    it('should broadcast update to all subscribers in room', async () => {
      const region = 'NA';
      const gameMode = 'competitive';
      const room = 'leaderboard:NA:competitive';
      const mockEntries = [
        {
          rank: 1,
          playerId: 'player-123',
          playerName: 'Player One',
          score: 50000,
        },
      ];
      const totalPlayers = 100;

      // First, subscribe a socket to ensure there are subscribers
      mockSocket.join = jest.fn();
      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      const mockEmit = jest.fn();
      mockSocketIOServer.to = jest.fn().mockReturnValue({
        emit: mockEmit,
      });

      websocketService.broadcastLeaderboardUpdate(
        region,
        gameMode,
        mockEntries,
        totalPlayers
      );

      // Advance timers to trigger the broadcast
      jest.advanceTimersByTime(100);

      expect(mockSocketIOServer.to).toHaveBeenCalledWith(room);
      expect(mockEmit).toHaveBeenCalledWith(
        'leaderboard-update',
        expect.objectContaining({
          event: 'leaderboard-update',
          region,
          gameMode,
          entries: mockEntries,
          totalPlayers,
          timestamp: expect.any(String),
        })
      );
    });

    it('should broadcast empty update when no entries', async () => {
      const region = 'EU';
      const gameMode = 'casual';
      const room = 'leaderboard:EU:casual';
      const mockEntries: any[] = [];
      const totalPlayers = 0;

      // First, subscribe a socket to ensure there are subscribers
      mockSocket.join = jest.fn();
      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      const mockEmit = jest.fn();
      mockSocketIOServer.to = jest.fn().mockReturnValue({
        emit: mockEmit,
      });

      websocketService.broadcastLeaderboardUpdate(
        region,
        gameMode,
        mockEntries,
        totalPlayers
      );

      // Advance timers to trigger the broadcast
      jest.advanceTimersByTime(100);

      expect(mockSocketIOServer.to).toHaveBeenCalledWith(room);
      expect(mockEmit).toHaveBeenCalledWith(
        'leaderboard-update',
        expect.objectContaining({
          entries: [],
          totalPlayers: 0,
        })
      );
    });

    it('should include timestamp in broadcast', async () => {
      const region = 'ASIA';
      const gameMode = 'ranked';
      const mockEntries: any[] = [];
      const totalPlayers = 0;

      // First, subscribe a socket to ensure there are subscribers
      mockSocket.join = jest.fn();
      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        region,
        gameMode
      );

      const mockEmit = jest.fn();
      mockSocketIOServer.to = jest.fn().mockReturnValue({
        emit: mockEmit,
      });

      const beforeTime = new Date().toISOString();
      websocketService.broadcastLeaderboardUpdate(
        region,
        gameMode,
        mockEntries,
        totalPlayers
      );
      const afterTime = new Date().toISOString();

      // Advance timers to trigger the broadcast
      jest.advanceTimersByTime(100);

      expect(mockEmit).toHaveBeenCalledWith(
        'leaderboard-update',
        expect.objectContaining({
          timestamp: expect.any(String),
        })
      );

      const callArgs = mockEmit.mock.calls[0][1];
      const timestamp = callArgs.timestamp;
      // Just verify it's a valid ISO string
      expect(() => new Date(timestamp)).not.toThrow();
      expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });
  });

  describe('getSubscriptions', () => {
    it('should return empty array for socket with no subscriptions', () => {
      const subscriptions = websocketService.getSubscriptions('socket-999');
      expect(subscriptions).toEqual([]);
    });

    it('should return all subscriptions for a socket', async () => {
      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        'NA',
        'competitive'
      );
      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        'EU',
        'casual'
      );

      const subscriptions = websocketService.getSubscriptions(mockSocket.id!);
      expect(subscriptions).toHaveLength(2);
      expect(subscriptions).toContain('leaderboard:NA:competitive');
      expect(subscriptions).toContain('leaderboard:EU:casual');
    });
  });

  describe('unsubscribeAll', () => {
    it('should unsubscribe from all rooms for a socket', async () => {
      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        'NA',
        'competitive'
      );
      await websocketService.subscribeToLeaderboard(
        mockSocket as Socket,
        'EU',
        'casual'
      );

      await websocketService.unsubscribeAll(mockSocket as Socket);

      const subscriptions = websocketService.getSubscriptions(mockSocket.id!);
      expect(subscriptions).toHaveLength(0);
      expect(mockSocket.leave).toHaveBeenCalledTimes(2);
    });

    it('should handle unsubscribeAll for socket with no subscriptions', async () => {
      await expect(
        websocketService.unsubscribeAll(mockSocket as Socket)
      ).resolves.not.toThrow();
    });
  });

  describe('getActiveSubscriberCount', () => {
    it('should return 0 for room with no subscribers', () => {
      const count = websocketService.getActiveSubscriberCount(
        'NA',
        'competitive'
      );
      expect(count).toBe(0);
    });

    it('should return correct count after subscriptions', async () => {
      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      const mockSocket1 = { ...mockSocket, id: 'socket-1' };
      const mockSocket2 = { ...mockSocket, id: 'socket-2' };

      await websocketService.subscribeToLeaderboard(
        mockSocket1 as Socket,
        'NA',
        'competitive'
      );
      await websocketService.subscribeToLeaderboard(
        mockSocket2 as Socket,
        'NA',
        'competitive'
      );

      const count = websocketService.getActiveSubscriberCount(
        'NA',
        'competitive'
      );
      expect(count).toBe(2);
    });

    it('should decrement count after unsubscription', async () => {
      mockLeaderboardService.getTopN.mockResolvedValue({
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      });

      const mockSocket1 = { ...mockSocket, id: 'socket-1' };

      await websocketService.subscribeToLeaderboard(
        mockSocket1 as Socket,
        'NA',
        'competitive'
      );

      let count = websocketService.getActiveSubscriberCount('NA', 'competitive');
      expect(count).toBe(1);

      await websocketService.unsubscribeFromLeaderboard(
        mockSocket1 as Socket,
        'NA',
        'competitive'
      );

      count = websocketService.getActiveSubscriberCount('NA', 'competitive');
      expect(count).toBe(0);
    });
  });
});
