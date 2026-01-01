# Implementation Plan: Real-Time Leaderboard System

**Branch**: `1-realtime-leaderboard` | **Date**: 2025-12-30 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/1-realtime-leaderboard/spec.md`

## Summary

Design and implement a real-time leaderboard backend service using Node.js and Socket.io that tracks players' game scores with sub-100ms query latency and supports 1,000+ concurrent WebSocket connections. The system uses Redis sorted sets for hot data storage (active leaderboards) and MongoDB for persistent backup and historical archival. Core features include instant score updates via WebSocket (<50ms p95), top N player queries, regional/game mode filtering, TTL-based daily resets, and comprehensive observability with structured logging and Prometheus metrics.

## Technical Context

**Language/Version**: Node.js v18 LTS (v18.19.0+) with TypeScript 5.x for type safety  
**Primary Dependencies**: Socket.io v4.x (WebSocket), Express.js v4.x (REST API), ioredis v5.x (Redis client), Mongoose v8.x (MongoDB ODM)  
**Storage**: Redis v7.x (in-memory sorted sets for leaderboards), MongoDB v6.x (persistent player data & historical snapshots)  
**Testing**: Jest v29.x (unit/integration tests), Artillery v2.x (load testing), Supertest (API testing)  
**Target Platform**: Linux server (Ubuntu 22.04 LTS or container: Node.js Alpine image)  
**Project Type**: Single backend service (no frontend in this phase)  
**Performance Goals**: <50ms p95 score updates, <100ms p95 leaderboard queries, 10k updates/sec throughput, 1k concurrent connections  
**Constraints**: <200ms WebSocket connection establishment, >95% Redis cache hit rate, <1MB memory per connection  
**Scale/Scope**: Support 1M active players, 9 leaderboard variants (3 regions × 3 game modes), daily reset automation

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### ✅ I. Real-Time Performance First
- **Status**: PASS
- **Verification**: Spec defines explicit performance targets (<50ms score updates, <100ms queries) with load testing requirements (1k connections, 10k updates/sec). Performance benchmarks will be established in Phase 0 research and validated in Phase 2 implementation.

### ✅ II. Database Optimization & NoSQL Best Practices
- **Status**: PASS
- **Verification**: Spec mandates Redis sorted sets for O(log N) insertion/query, MongoDB compound indexes on (region, gameMode, date). Index strategy will be documented in Phase 1 data-model.md. Redis schema uses key patterns `leaderboard:{region}:{gameMode}` for efficient filtering.

### ✅ III. Test-Driven Development (NON-NEGOTIABLE)
- **Status**: PASS
- **Verification**: Spec provides 20+ acceptance scenarios across 5 user stories that will be converted to Jest test cases. TDD workflow enforced: write tests → user approval → tests fail (Red) → implement (Green) → refactor. Test coverage target: 80%+ for business logic.

### ✅ IV. Modular Architecture & Separation of Concerns
- **Status**: PASS
- **Verification**: NFR-008 mandates layered architecture: WebSocket handlers → services → data access → models. Phase 1 will define module boundaries and interfaces. Dependency flow: handlers depend on services, services depend on data access, no circular dependencies.

### ✅ V. Observability & Monitoring
- **Status**: PASS
- **Verification**: FR-008 requires structured logging with correlation IDs (Winston library). FR-009 mandates health checks (/health endpoint) and Prometheus metrics (prom-client library). Phase 1 will define log schema and metric dimensions.

**Overall Status**: ✅ ALL GATES PASSED - Proceed to Phase 0 research

## Project Structure

### Documentation (this feature)

```text
specs/1-realtime-leaderboard/
├── plan.md              # This file (implementation strategy)
├── spec.md              # Feature specification (COMPLETE)
├── research.md          # Phase 0: Technology research & performance analysis
├── data-model.md        # Phase 1: Entity schemas, Redis/MongoDB data structures
├── quickstart.md        # Phase 1: Setup instructions, env config, local dev guide
├── contracts/           # Phase 1: API contracts directory
│   ├── websocket-events.md   # Socket.io event schemas (score-update, query-leaderboard)
│   └── rest-endpoints.md     # REST API specs (GET /health, GET /api/leaderboard/:region/:mode)
└── tasks.md             # Phase 2: Actionable task breakdown (created by /speckit.tasks)
```

### Source Code (repository root)

```text
src/
├── config/
│   ├── redis.config.ts       # Redis connection, sorted set config
│   ├── mongodb.config.ts     # MongoDB connection, index definitions
│   ├── logger.config.ts      # Winston logger with correlation IDs
│   └── metrics.config.ts     # Prometheus metrics registry
├── models/
│   ├── player.model.ts       # Player entity schema (Mongoose)
│   ├── score.model.ts        # Score submission schema
│   └── leaderboard-snapshot.model.ts  # Historical snapshot schema
├── services/
│   ├── score.service.ts      # Score validation, update logic, ranking calculation
│   ├── leaderboard.service.ts # Top N queries, filtering, cache warming
│   ├── websocket.service.ts  # WebSocket connection management, event routing
│   └── reset.service.ts      # Daily TTL reset, archival to MongoDB
├── data-access/
│   ├── redis.repository.ts   # Redis operations: ZADD, ZREVRANGE, ZRANK
│   └── mongodb.repository.ts # MongoDB operations: insert, findOne, aggregate
├── handlers/
│   ├── websocket.handler.ts  # Socket.io event handlers (score-update, subscribe)
│   └── rest.handler.ts       # Express.js REST route handlers
├── middleware/
│   ├── auth.middleware.ts    # JWT validation (future: SEC-003)
│   ├── validation.middleware.ts # Input sanitization (Joi schemas)
│   └── rate-limit.middleware.ts  # Rate limiting per playerId
├── utils/
│   ├── correlation-id.util.ts # Generate/propagate correlation IDs
│   └── error.util.ts          # Structured error responses
├── app.ts                     # Express app initialization
└── server.ts                  # Entry point: start HTTP + WebSocket servers

tests/
├── unit/
│   ├── services/
│   │   ├── score.service.test.ts
│   │   └── leaderboard.service.test.ts
│   └── utils/
│       └── correlation-id.util.test.ts
├── integration/
│   ├── websocket-score-update.test.ts
│   ├── leaderboard-query.test.ts
│   └── redis-mongodb-sync.test.ts
├── contract/
│   ├── websocket-events.contract.test.ts
│   └── rest-endpoints.contract.test.ts
├── load/
│   └── artillery-load-test.yml  # Load test: 1k connections, 10k updates/sec
└── fixtures/
    └── test-data.ts             # Mock players, scores for tests

config/
└── default.json        # Default config: Redis URL, MongoDB URL, log level

scripts/
├── setup-dev.sh        # Install deps, start Redis/MongoDB via Docker Compose
└── warm-cache.ts       # Script to pre-load Redis with top 1000 players

docker-compose.yml      # Local dev: Redis, MongoDB containers
package.json            # Dependencies, scripts (npm run dev, test, load-test)
tsconfig.json           # TypeScript compiler config
jest.config.js          # Jest test configuration
.env.example            # Environment variables template
```

**Structure Decision**: Selected **Option 1: Single Project** because this is a backend-only service with no frontend or mobile components in the current phase. All code resides in `src/` with clear module boundaries: config, models, services, data-access, handlers, middleware, utils. The layered architecture (handlers → services → data-access) enforces separation of concerns as mandated by Constitution Principle IV. Tests are organized by type (unit, integration, contract, load) to support TDD workflow.

## Complexity Tracking

> No constitution violations detected. All principles satisfied by the proposed architecture.

---

## Phase 0: Research & Technical Validation

**Objective**: Validate technology choices, establish performance baselines, identify risks

### 0.1 Redis Performance Analysis

**Research Questions**:
- What is the time complexity of ZADD and ZREVRANGE operations on sorted sets with 1M members?
- How much memory does a sorted set with 1M entries consume?
- Can Redis handle 10k ZADD operations per second on a single instance?
- What is the optimal key pattern for 9 leaderboard variants (3 regions × 3 game modes)?

**Expected Deliverables**:
- Redis sorted set performance benchmarks (ops/sec, latency p50/p95/p99)
- Memory usage projections for 1M players across 9 leaderboards
- Redis cluster vs single-instance trade-offs
- Key expiration strategy for daily TTL resets

**References**:
- Redis documentation: Sorted Sets (https://redis.io/docs/data-types/sorted-sets/)
- Redis benchmarking tools: redis-benchmark
- ioredis library documentation for Node.js integration

### 0.2 Socket.io Scalability Research

**Research Questions**:
- How many concurrent WebSocket connections can a single Node.js process handle (CPU/memory constraints)?
- What is the message throughput for Socket.io broadcast operations (1k subscribers)?
- How does Socket.io handle reconnection storms (1k clients reconnecting simultaneously)?
- What are the sticky session requirements for Socket.io with load balancers?

**Expected Deliverables**:
- Socket.io connection limits per Node.js process
- Message broadcast latency benchmarks
- Horizontal scaling strategy (Redis adapter for Socket.io rooms)
- Load balancer configuration (sticky sessions, WebSocket upgrade handling)

**References**:
- Socket.io documentation: Performance Tuning (https://socket.io/docs/v4/performance-tuning/)
- Socket.io Redis adapter for multi-instance scaling
- Artillery load testing examples for WebSocket

### 0.3 MongoDB Indexing Strategy

**Research Questions**:
- What compound indexes are needed for efficient queries on (region, gameMode, date)?
- What is the query latency for retrieving historical snapshots with 1M entries?
- How does index size affect query performance (index must fit in RAM)?
- What is the optimal schema for player documents vs embedded scores?

**Expected Deliverables**:
- MongoDB index definitions for players, leaderboard_snapshots collections
- Query execution plans (explain analysis) for common queries
- Index size projections for 1M players
- Archival strategy: TTL indexes for auto-deletion after 90 days

**References**:
- MongoDB documentation: Compound Indexes (https://www.mongodb.com/docs/manual/core/index-compound/)
- Mongoose ODM index syntax
- MongoDB explain() for query analysis

### 0.4 Node.js Concurrency Model

**Research Questions**:
- How does Node.js event loop handle 1k concurrent WebSocket connections?
- What are the CPU/memory bottlenecks for high-throughput score processing?
- Should we use worker threads for score validation or Redis operations?
- What is the optimal Node.js process count for 4-core / 8-core servers?

**Expected Deliverables**:
- Node.js event loop profiling under load
- CPU/memory usage projections for 1k connections + 10k updates/sec
- Recommendations for clustering (PM2, cluster module) vs single process
- Profiling tool setup (Node.js --inspect, clinic.js)

**References**:
- Node.js documentation: Event Loop, Timers, and process.nextTick()
- PM2 process manager for clustering
- clinic.js for performance profiling

### 0.5 Testing Strategy & Tools

**Research Questions**:
- How to write contract tests for Socket.io event schemas?
- What tools best support WebSocket integration testing (Jest + socket.io-client)?
- How to simulate 1k concurrent connections for load testing (Artillery, k6)?
- What is the optimal test data generation strategy for 1M player datasets?

**Expected Deliverables**:
- Jest configuration for unit, integration, contract tests
- Artillery load test script template (WebSocket + HTTP)
- Test fixture generation strategy (faker.js for realistic player names)
- CI/CD pipeline integration (GitHub Actions, test execution time < 5min)

**References**:
- Jest documentation: Testing Asynchronous Code
- Artillery documentation: WebSocket Load Testing
- socket.io-client for test clients

**Output**: Document findings in `specs/1-realtime-leaderboard/research.md` with performance benchmarks, tool recommendations, and risk mitigation strategies.

---

## Phase 1: Design & Contracts

**Objective**: Define data models, API contracts, and system architecture

### 1.1 Data Model Design

**Tasks**:
1. Define Redis data structures:
   - Sorted set schema: `leaderboard:{region}:{gameMode}` → {playerId: score}
   - Hash schema: `player:{playerId}` → {playerName, region, lastScoreTimestamp}
   - TTL key patterns for daily resets
   
2. Define MongoDB schemas:
   - Player collection: {playerId, playerName, region, createdAt}
   - LeaderboardSnapshot collection: {snapshotId, date, region, gameMode, entries[], createdAt}
   - Indexes: compound on (region, gameMode, date), unique on playerId
   
3. Document data access patterns:
   - Write: score update → Redis ZADD + MongoDB insert (async)
   - Read: top N query → Redis ZREVRANGE (O(log N + M))
   - Reset: Redis EXPIRE + MongoDB insert snapshot
   
4. Define tiebreaker logic:
   - Use Redis score precision: store `score + (timestamp / 1e10)` to preserve insertion order
   - Example: score=1000, timestamp=1703980800000 → Redis score = 1000.17039808

**Output**: `specs/1-realtime-leaderboard/data-model.md` with schemas, indexes, and access patterns

### 1.2 API Contract Definition

**Tasks**:
1. Define WebSocket events (Socket.io):
   - **Client → Server**:
     - `score-update`: {playerId, score, region, gameMode, transactionId}
     - `query-leaderboard`: {region, gameMode, topN}
     - `subscribe-leaderboard`: {region, gameMode}
   - **Server → Client**:
     - `score-ack`: {success, rank, transactionId}
     - `leaderboard-response`: {entries: [{rank, playerId, playerName, score}]}
     - `leaderboard-update`: {entries: [...]} (push notification)
     - `error`: {code, message, correlationId}
   
2. Define REST endpoints:
   - `GET /health` → {status: "ok", uptime, connections, redisStatus, mongoStatus}
   - `GET /metrics` → Prometheus format (query_latency_ms, cache_hit_rate, connection_count)
   - `GET /api/leaderboard/:region/:mode?topN=10` → {entries: [...]}
   
3. Define error codes:
   - `INVALID_SCORE`: Score validation failed
   - `DUPLICATE_TRANSACTION`: Duplicate transactionId detected
   - `RATE_LIMIT_EXCEEDED`: Too many score updates
   - `REDIS_UNAVAILABLE`: Redis connection lost

**Output**: 
- `specs/1-realtime-leaderboard/contracts/websocket-events.md`
- `specs/1-realtime-leaderboard/contracts/rest-endpoints.md`

### 1.3 Architecture Diagram

**Tasks**:
1. Create system component diagram:
   - Client (WebSocket) ↔ Socket.io Server ↔ Score Service ↔ Redis Repository → Redis
   - Score Service ↔ MongoDB Repository → MongoDB
   - REST API ↔ Leaderboard Service ↔ Redis/MongoDB Repositories
   
2. Document data flow:
   - Score update: Client → WebSocket Handler → Score Service → Redis (ZADD) + MongoDB (async insert)
   - Query: Client → WebSocket/REST Handler → Leaderboard Service → Redis (ZREVRANGE) → Response
   - Daily reset: Cron Job → Reset Service → Redis (EXPIRE) + MongoDB (snapshot insert)
   
3. Define error handling paths:
   - Redis failure → queue writes to MongoDB, serve stale cache, emit errors
   - MongoDB failure → continue serving Redis, disable archival, alert monitoring

**Output**: Diagram in `specs/1-realtime-leaderboard/architecture.md` (Mermaid or ASCII)

### 1.4 Quickstart Guide

**Tasks**:
1. Document local development setup:
   - Prerequisites: Node.js 18+, Docker, npm/yarn
   - Steps: `npm install`, `docker-compose up` (Redis + MongoDB), `npm run dev`
   
2. Environment variables:
   - `REDIS_URL=redis://localhost:6379`
   - `MONGODB_URL=mongodb://localhost:27017/leaderboard`
   - `PORT=3000`
   - `LOG_LEVEL=info`
   - `DAILY_RESET_TIME=00:00` (UTC)
   
3. Testing commands:
   - `npm test` → run unit + integration tests
   - `npm run test:load` → run Artillery load test
   - `npm run test:watch` → TDD mode (watch tests)
   
4. Debugging tips:
   - Enable debug logs: `LOG_LEVEL=debug npm run dev`
   - Redis CLI: `docker exec -it redis redis-cli`
   - MongoDB shell: `docker exec -it mongo mongosh`

**Output**: `specs/1-realtime-leaderboard/quickstart.md`

---

## Phase 2: Task Breakdown (Defer to /speckit.tasks command)

This phase generates the actionable task list in `specs/1-realtime-leaderboard/tasks.md`. Do NOT create tasks.md manually—use the `/speckit.tasks` command to auto-generate tasks based on user stories in spec.md.

**Expected Task Groups**:
- Phase 1: Setup (project init, dependencies, Docker Compose)
- Phase 2: Foundational (Redis/MongoDB config, logger, metrics, base models)
- Phase 3: User Story 1 (Real-Time Score Updates) - P1 MVP
- Phase 4: User Story 2 (Top N Leaderboard Query) - P1 MVP
- Phase 5: User Story 3 (Real-Time Subscription) - P2
- Phase 6: User Story 4 (Leaderboard Filtering) - P2
- Phase 7: User Story 5 (Daily Reset) - P3

---

## Implementation Strategy

### MVP Delivery (User Stories 1 & 2)

**Scope**: Focus on P1 user stories only for initial release
- User Story 1: Real-Time Score Updates (WebSocket score submission, Redis persistence)
- User Story 2: Top N Leaderboard Query (global leaderboard, no filtering)

**Success Criteria**:
- All P1 acceptance scenarios passing
- Performance benchmarks met: <50ms score updates, <100ms queries
- Load tests passing: 1k connections, 10k updates/sec
- Unit test coverage >80%
- Integration tests for WebSocket + Redis operations

**Timeline Estimate**: 2-3 weeks (based on 1 developer, full-time)

### Incremental Enhancements (P2/P3 Stories)

**Phase 2 (Post-MVP)**:
- User Story 3: Real-Time Leaderboard Subscription (WebSocket push notifications)
- User Story 4: Leaderboard Filtering (region/game mode segmentation)

**Phase 3 (Future)**:
- User Story 5: Daily Leaderboard Reset (TTL logic, archival)
- Advanced features: friend leaderboards, percentile rankings

### Risk Mitigation

**Risk 1: Redis Performance Degradation**
- **Mitigation**: Benchmark Redis sorted set operations in Phase 0, establish baselines, monitor p95 latencies in production
- **Fallback**: Horizontal scaling with Redis Cluster (sharding by region/game mode)

**Risk 2: WebSocket Connection Limits**
- **Mitigation**: Load test Socket.io with 1k connections in Phase 0, identify bottlenecks (CPU/memory)
- **Fallback**: Multi-instance deployment with Socket.io Redis adapter for sticky sessions

**Risk 3: MongoDB Write Throughput Bottleneck**
- **Mitigation**: Async MongoDB writes (fire-and-forget), batch inserts for historical snapshots
- **Fallback**: Use MongoDB replica set with write concern=1 (acknowledge primary only)

**Risk 4: Daily Reset Downtime**
- **Mitigation**: Graceful reset with dual-buffer strategy (new leaderboard starts before old expires)
- **Fallback**: Blue-green deployment for zero-downtime resets

---

## Next Steps

1. **Review Plan**: Validate technical context and architecture with team/stakeholders
2. **Run Research (Phase 0)**: Execute benchmarks, document findings in `research.md`
3. **Design Phase (Phase 1)**: Create data-model.md, contracts/, quickstart.md, architecture.md
4. **Optional Quality Check**: Run `/speckit.checklist` to generate quality validation checklist
5. **Generate Tasks**: Run `/speckit.tasks` to create actionable task breakdown
6. **Optional Analysis**: Run `/speckit.analyze` to verify cross-artifact consistency
7. **Implementation**: Run `/speckit.implement` to execute tasks with TDD workflow

**Ready to proceed**: Plan approved ✅ | Next command: Begin Phase 0 research or run `/speckit.tasks`
