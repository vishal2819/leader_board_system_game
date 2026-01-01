# Real-Time Leaderboard System

A high-performance, real-time leaderboard backend service built with Node.js, Socket.io, Redis, and MongoDB. Designed to handle 1,000+ concurrent WebSocket connections with sub-100ms query latency and 10,000+ score updates per second.

## 🎯 Features

- **Real-Time Score Updates**: Instant score broadcasts via WebSocket (<50ms p95 latency)
- **Top N Player Queries**: Fast leaderboard queries with Redis sorted sets (<100ms p95 latency)
- **Multi-Region Support**: NA, EU, ASIA regions with independent leaderboards
- **Game Mode Filtering**: Competitive, Casual, and Ranked game modes
- **Daily Reset Automation**: TTL-based daily leaderboard resets with historical archival
- **Rate Limiting**: Redis-backed rate limiter (100 requests/minute per player)
- **Observability**: Structured logging (Winston) + Prometheus metrics
- **90-Day Data Retention**: Automatic data cleanup via MongoDB TTL indexes

## 🏗️ Architecture

```
┌─────────────────┐     WebSocket      ┌──────────────────┐
│   Game Client   │ ←───────────────→  │  Express.js +    │
│  (Socket.io)    │                    │   Socket.io      │
└─────────────────┘                    │                  │
                                       │  ┌────────────┐  │
                                       │  │  Handlers  │  │
                                       │  │     ↓      │  │
                                       │  │  Services  │  │
                                       │  │     ↓      │  │
                                       │  │ Data Access│  │
                                       │  └────────────┘  │
                                       └──────┬───────────┘
                                              │
                        ┌─────────────────────┴───────────────────┐
                        ↓                                         ↓
                ┌──────────────┐                          ┌──────────────┐
                │   Redis 7.x  │                          │ MongoDB 6.x  │
                │              │                          │              │
                │ • Sorted Sets│                          │ • Player DB  │
                │ • Hot Data   │                          │ • Snapshots  │
                │ • Rate Limit │                          │ • History    │
                └──────────────┘                          └──────────────┘
```

## 📋 Prerequisites

- **Node.js**: v18.19.0 or higher
- **npm**: v9.0.0 or higher
- **Docker & Docker Compose**: For running Redis and MongoDB containers
- **Redis**: v7.x (via Docker)
- **MongoDB**: v6.x (via Docker)

## 🚀 Quick Start

### 1. Clone the Repository

```bash
git clone <repository-url>
cd leader_board_system_game
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment

```bash
cp .env.example .env
# Edit .env with your configuration
```

### 4. Start Infrastructure (Redis + MongoDB)

```bash
docker-compose up -d redis mongodb
```

### 5. Run Development Server

```bash
npm run dev
```

The server will start on `http://localhost:3000`

### 6. Verify Health

```bash
curl http://localhost:3000/health
```

Expected response:
```json
{
  "status": "ok",
  "timestamp": "2025-12-30T12:00:00.000Z",
  "uptime": 5.123,
  "redis": "connected",
  "mongodb": "connected",
  "memory": { "used": 45, "total": 100 },
  "cpu": { "user": 123456, "system": 78910 }
}
```

## 🧪 Testing

### Run All Tests

```bash
npm test
```

### Run Tests with Coverage

```bash
npm run test:coverage
```

### Run Tests in Watch Mode

```bash
npm run test:watch
```

### Run Load Tests

```bash
npm run test:load
```

## 📚 API Documentation

### REST Endpoints

#### Health Check
```
GET /health
```
Returns server health status, uptime, and database connectivity.

#### Metrics
```
GET /metrics
```
Returns Prometheus-formatted metrics for monitoring.

### WebSocket Events

#### Connect
```javascript
const socket = io('http://localhost:3000', {
  auth: { token: '<JWT-TOKEN>' } // Future: SEC-003
});
```

#### Score Update (Client → Server)
```javascript
socket.emit('score-update', {
  playerId: 'player-123',
  score: 50000,
  region: 'NA',
  gameMode: 'competitive',
  transactionId: 'txn-uuid-123'
});
```

#### Leaderboard Query (Client → Server)
```javascript
socket.emit('query-leaderboard', {
  region: 'NA',
  gameMode: 'competitive',
  limit: 100
});
```

#### Leaderboard Update (Server → Client)
```javascript
socket.on('leaderboard-update', (data) => {
  console.log(data.entries); // Array of { playerId, playerName, score, rank }
});
```

## 🗂️ Project Structure

```
.
├── src/
│   ├── config/           # Configuration (Redis, MongoDB, Logger, Metrics)
│   ├── models/           # Mongoose schemas (Player, Score, Snapshot)
│   ├── services/         # Business logic layer
│   ├── data-access/      # Database repositories
│   ├── handlers/         # REST & WebSocket handlers
│   ├── middleware/       # Express middleware (auth, validation, rate-limit)
│   ├── utils/            # Utilities (correlation ID, error handling)
│   ├── app.ts            # Express app initialization
│   └── server.ts         # Server entry point
├── tests/
│   ├── unit/             # Unit tests
│   ├── integration/      # Integration tests
│   ├── contract/         # Contract tests
│   └── load/             # Load tests (Artillery)
├── specs/                # Feature specifications
├── .env.example          # Environment variables template
├── docker-compose.yml    # Docker Compose for Redis + MongoDB
├── jest.config.js        # Jest configuration
├── tsconfig.json         # TypeScript configuration
└── package.json          # Dependencies and scripts
```

## 🔧 Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment (development/production) | `development` |
| `PORT` | HTTP server port | `3000` |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379` |
| `MONGODB_URL` | MongoDB connection URL | `mongodb://localhost:27017/leaderboard` |
| `LOG_LEVEL` | Winston log level (error/warn/info/debug) | `info` |
| `DAILY_RESET_TIME` | Daily reset time (HH:mm UTC) | `00:00` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window | `100` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window (milliseconds) | `60000` |

## 📊 Performance Targets

- **Score Update Latency**: <50ms (p95)
- **Leaderboard Query Latency**: <100ms (p95)
- **WebSocket Connection Establishment**: <200ms
- **Concurrent Connections**: 1,000+
- **Throughput**: 10,000 score updates/second
- **Cache Hit Rate**: >95%
- **Memory per Connection**: <1MB

## 🔐 Security

- **Input Validation**: Joi schemas for all inputs
- **Rate Limiting**: 100 requests/minute per player (Redis-backed)
- **CORS**: Configurable allowed origins
- **Helmet**: Security headers
- **Authentication**: JWT (planned - SEC-003)

## 📈 Monitoring

### Prometheus Metrics

Available at `/metrics`:
- `leaderboard_query_latency_ms` - Query latency histogram
- `leaderboard_score_update_latency_ms` - Score update latency histogram
- `leaderboard_cache_hits_total` - Cache hit counter
- `leaderboard_cache_misses_total` - Cache miss counter
- `leaderboard_active_connections` - Active WebSocket connections gauge
- `leaderboard_errors_total` - Error counter by type
- `leaderboard_rate_limit_exceeded_total` - Rate limit violations

### Structured Logging

All logs include:
- `timestamp` - ISO 8601 format
- `level` - error/warn/info/debug
- `message` - Log message
- `correlationId` - Request correlation ID
- `metadata` - Context-specific data

## 🤝 Contributing

1. Follow TDD workflow: Write tests → Run tests (Red) → Implement (Green) → Refactor
2. Run `npm run lint` before committing
3. Ensure test coverage remains above 80%
4. Follow the existing code structure and patterns

## 📜 License

MIT

## 🏆 Constitution Principles

This project follows 5 core principles:

1. **Real-Time Performance First**: <50ms updates, <100ms queries
2. **Database Optimization**: Redis sorted sets, MongoDB indexes
3. **TDD Non-Negotiable**: 80%+ coverage, Red-Green-Refactor
4. **Modular Architecture**: Layered design, separation of concerns
5. **Observability**: Structured logs, Prometheus metrics

---

**Version**: 1.0.0  
**Last Updated**: 2025-12-30
