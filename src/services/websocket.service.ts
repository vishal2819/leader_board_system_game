import { Server as SocketIOServer, Socket } from 'socket.io';
import { LeaderboardService } from './leaderboard.service';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import winston from 'winston';
import {
  subscriptionsActiveGauge,
  leaderboardUpdatesBroadcastCounter,
} from '../config/metrics.config';

interface ILeaderboardEntry {
  rank: number;
  playerId: string;
  playerName: string | null;
  score: number;
}

interface ISubscription {
  socketId: string;
  region: Region;
  gameMode: GameMode;
  room: string;
}

export class WebSocketService {
  private subscriptions: Map<string, ISubscription[]>; // socketId -> subscriptions[]
  private roomSubscribers: Map<string, Set<string>>; // room -> Set of socketIds
  private broadcastTimers: Map<string, NodeJS.Timeout>; // room -> timeout handle
  private pendingBroadcasts: Map<
    string,
    {
      region: Region;
      gameMode: GameMode;
      entries: ILeaderboardEntry[];
      totalPlayers: number;
    }
  >; // room -> latest broadcast data

  constructor(
    private io: SocketIOServer,
    private leaderboardService: LeaderboardService,
    private logger: winston.Logger
  ) {
    this.subscriptions = new Map();
    this.roomSubscribers = new Map();
    this.broadcastTimers = new Map();
    this.pendingBroadcasts = new Map();
  }

  /**
   * Subscribe a socket to leaderboard updates for a specific region/gameMode
   */
  async subscribeToLeaderboard(
    socket: Socket,
    region: Region,
    gameMode: GameMode
  ): Promise<{
    entries: ILeaderboardEntry[];
    totalPlayers: number;
    timestamp: string;
  }> {
    // Validate region and gameMode
    const validRegions = ['NA', 'EU', 'ASIA'];
    const validGameModes = ['competitive', 'casual', 'ranked'];
    
    if (!validRegions.includes(region)) {
      throw new Error(`Invalid region: ${region}`);
    }
    
    if (!validGameModes.includes(gameMode)) {
      throw new Error(`Invalid gameMode: ${gameMode}`);
    }

    const room = this.getRoomName(region, gameMode);
    const socketId = socket.id;

    this.logger.info('Subscribing to leaderboard', {
      socketId,
      region,
      gameMode,
      room,
    });

    // Join Socket.io room
    await socket.join(room);

    // Track subscription internally
    if (!this.subscriptions.has(socketId)) {
      this.subscriptions.set(socketId, []);
    }

    const socketSubscriptions = this.subscriptions.get(socketId)!;
    const existingSubscription = socketSubscriptions.find(
      (sub) => sub.room === room
    );

    if (!existingSubscription) {
      socketSubscriptions.push({
        socketId,
        region,
        gameMode,
        room,
      });

      // Track room subscribers
      if (!this.roomSubscribers.has(room)) {
        this.roomSubscribers.set(room, new Set());
      }
      this.roomSubscribers.get(room)!.add(socketId);

      // Update metrics
      subscriptionsActiveGauge.inc({ region, gameMode });

      this.logger.info('Subscription added', {
        socketId,
        room,
        subscriberCount: this.roomSubscribers.get(room)!.size,
      });
    }

    // Get current leaderboard state
    const currentLeaderboard = await this.leaderboardService.getTopN(
      region,
      gameMode,
      10,
      'websocket'
    );

    return {
      ...currentLeaderboard,
      timestamp: currentLeaderboard.timestamp instanceof Date 
        ? currentLeaderboard.timestamp.toISOString()
        : (currentLeaderboard.timestamp || new Date().toISOString()),
    };
  }

  /**
   * Unsubscribe a socket from leaderboard updates
   */
  async unsubscribeFromLeaderboard(
    socket: Socket,
    region: Region,
    gameMode: GameMode
  ): Promise<void> {
    const room = this.getRoomName(region, gameMode);
    const socketId = socket.id;

    this.logger.info('Unsubscribing from leaderboard', {
      socketId,
      region,
      gameMode,
      room,
    });

    // Leave Socket.io room
    await socket.leave(room);

    // Remove from internal tracking
    const socketSubscriptions = this.subscriptions.get(socketId);
    if (socketSubscriptions) {
      const filteredSubs = socketSubscriptions.filter(
        (sub) => sub.room !== room
      );

      if (filteredSubs.length === 0) {
        this.subscriptions.delete(socketId);
      } else {
        this.subscriptions.set(socketId, filteredSubs);
      }
    }

    // Remove from room subscribers
    const roomSubs = this.roomSubscribers.get(room);
    if (roomSubs) {
      roomSubs.delete(socketId);

      if (roomSubs.size === 0) {
        this.roomSubscribers.delete(room);
      }

      // Update metrics
      subscriptionsActiveGauge.dec({ region, gameMode });

      this.logger.info('Subscription removed', {
        socketId,
        room,
        subscriberCount: roomSubs.size,
      });
    }
  }

  /**
   * Unsubscribe a socket from all leaderboards (used on disconnect)
   */
  async unsubscribeAll(socket: Socket): Promise<void> {
    const socketId = socket.id;
    const socketSubscriptions = this.subscriptions.get(socketId);

    if (!socketSubscriptions) {
      return;
    }

    this.logger.info('Unsubscribing from all leaderboards', {
      socketId,
      subscriptionCount: socketSubscriptions.length,
    });

    // Unsubscribe from each room
    for (const subscription of socketSubscriptions) {
      await socket.leave(subscription.room);

      // Remove from room subscribers
      const roomSubs = this.roomSubscribers.get(subscription.room);
      if (roomSubs) {
        roomSubs.delete(socketId);

        if (roomSubs.size === 0) {
          this.roomSubscribers.delete(subscription.room);
        }
      }

      // Update metrics
      subscriptionsActiveGauge.dec({
        region: subscription.region,
        gameMode: subscription.gameMode,
      });
    }

    // Remove all subscriptions for this socket
    this.subscriptions.delete(socketId);
  }

  /**
   * Broadcast leaderboard update to all subscribers in a room
   * Uses batching with 100ms window to avoid spamming subscribers
   */
  broadcastLeaderboardUpdate(
    region: Region,
    gameMode: GameMode,
    entries: ILeaderboardEntry[],
    totalPlayers: number
  ): void {
    const room = this.getRoomName(region, gameMode);
    const subscriberCount = this.roomSubscribers.get(room)?.size || 0;

    if (subscriberCount === 0) {
      // No subscribers, skip broadcast
      return;
    }

    // Store the latest broadcast data (overwrites previous pending broadcast)
    this.pendingBroadcasts.set(room, {
      region,
      gameMode,
      entries,
      totalPlayers,
    });

    // If timer already exists, clear it (we'll send only the latest update)
    const existingTimer = this.broadcastTimers.get(room);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Schedule broadcast after 100ms (batching window)
    const timer = setTimeout(() => {
      this.executeBroadcast(room);
    }, 100);

    this.broadcastTimers.set(room, timer);
  }

  /**
   * Execute the actual broadcast (called after batching window expires)
   */
  private executeBroadcast(room: string): void {
    const startTime = Date.now();
    const broadcastInfo = this.pendingBroadcasts.get(room);

    if (!broadcastInfo) {
      return;
    }

    const { region, gameMode, entries, totalPlayers } = broadcastInfo;

    const broadcastData = {
      event: 'leaderboard-update',
      region,
      gameMode,
      entries,
      totalPlayers,
      timestamp: new Date().toISOString(),
    };

    this.io.to(room).emit('leaderboard-update', broadcastData);

    const latencyMs = Date.now() - startTime;
    const subscriberCount = this.roomSubscribers.get(room)?.size || 0;

    // Update metrics
    leaderboardUpdatesBroadcastCounter.inc({ region, gameMode });

    this.logger.info('Leaderboard update broadcasted', {
      region,
      gameMode,
      room,
      subscriberCount,
      entryCount: entries.length,
      totalPlayers,
      latencyMs,
    });

    // Clean up after broadcast
    this.pendingBroadcasts.delete(room);
    this.broadcastTimers.delete(room);
  }

  /**
   * Notify a specific player of their rank change
   * Emits rank-update event to the player's socket
   */
  notifyRankChange(
    playerId: string,
    oldRank: number,
    newRank: number,
    region: Region,
    gameMode: GameMode
  ): void {
    const rankUpdateData = {
      event: 'rank-update',
      playerId,
      oldRank,
      newRank,
      region,
      gameMode,
      timestamp: new Date().toISOString(),
    };

    // Emit to the player's personal room (player must join their own playerId room on connect)
    this.io.to(playerId).emit('rank-update', rankUpdateData);

    this.logger.info('Rank update notification sent', {
      playerId,
      oldRank,
      newRank,
      region,
      gameMode,
      rankChange: newRank - oldRank,
    });
  }

  /**
   * Get all subscriptions for a socket
   */
  getSubscriptions(socketId: string): string[] {
    const socketSubscriptions = this.subscriptions.get(socketId);
    if (!socketSubscriptions) {
      return [];
    }

    return socketSubscriptions.map((sub) => sub.room);
  }

  /**
   * Get active subscriber count for a specific region/gameMode
   */
  getActiveSubscriberCount(region: Region, gameMode: GameMode): number {
    const room = this.getRoomName(region, gameMode);
    return this.roomSubscribers.get(room)?.size || 0;
  }

  /**
   * Generate room name from region and gameMode
   */
  private getRoomName(region: Region, gameMode: GameMode): string {
    return `leaderboard:${region}:${gameMode}`;
  }
}
