# Open Questions Clarification: Real-Time Leaderboard System

**Date**: 2025-12-30  
**Status**: RESOLVED ✅  
**Related**: [spec.md](spec.md) | [analysis.md](analysis.md)

**Purpose**: This document provides clarified answers to all 7 open questions identified in spec.md. These decisions are based on best practices, scalability requirements, and alignment with constitution principles.

---

## Q1: Authentication Method ✅ DECISION MADE

**Original Question**: What authentication mechanism should be used for WebSocket connections? (JWT tokens recommended for stateless scaling, but need confirmation)

### ✅ DECISION: Use JWT (JSON Web Tokens)

**Selected Approach**: HS256 or RS256 JWT tokens

**Implementation Details**:

- **Token Location**: JWT passed in WebSocket connection handshake (query parameter `?token=xxx` or custom header)
- **Validation**: Validate JWT signature and expiration on connection establishment
- **Payload**: Extract `playerId`, `region`, optional `roles` from JWT claims
- **Library**: `jsonwebtoken` npm package for Node.js
- **Expiration**: 24-hour token lifetime, refresh tokens for long-lived sessions

**Rationale**:

- ✅ Stateless authentication - no session storage required, scales horizontally
- ✅ Standard protocol - widely supported by game clients and SDKs
- ✅ Secure - cryptographic signatures prevent token forgery
- ✅ Multi-instance compatible - no need for sticky sessions for auth (though WebSocket needs sticky for connection)

**Impact**:

- Update **SEC-003** from "NEEDS CLARIFICATION" to: "System MUST authenticate WebSocket connections using JWT tokens (HS256 or RS256), validated on connection establishment"
- Task T108: Implement JWT validation middleware with `jsonwebtoken` library

---

## Q2: Data Retention Policy ✅ DECISION MADE

**Original Question**: How long should historical leaderboard snapshots be retained in MongoDB? (suggest: 90 days for performance, archive to cold storage after)

### ✅ DECISION: 90-Day Retention with MongoDB TTL Indexes

**Selected Approach**: Automatic deletion after 90 days using MongoDB TTL indexes

**Implementation Details**:

- **TTL Index**: Create index on `createdAt` field in `leaderboard_snapshots` collection with 90-day expiry
- **Automatic Deletion**: MongoDB automatically removes documents older than 90 days
- **Query Performance**: Recent data (last 90 days) remains fast, older data unavailable
- **Cold Storage**: Optional extension - archive to AWS S3/Azure Blob before deletion for compliance/analytics
- **Storage Costs**: ~90 snapshots per leaderboard variant × 9 variants = 810 snapshots max

**Rationale**:

- ✅ Performance - keeps MongoDB lean, queries remain fast
- ✅ Cost-effective - automatic cleanup prevents unbounded storage growth
- ✅ Sufficient for analytics - 90 days covers quarterly reporting needs
- ✅ Extensible - can add cold storage archival later if compliance requires

**Impact**:

- Update **FR-007** to: "System MUST implement TTL-based daily reset logic, expiring Redis leaderboard data at configurable time (default: midnight UTC) and archiving to MongoDB with 90-day retention via TTL indexes"
- Task T093: Add MongoDB TTL index creation: `db.leaderboard_snapshots.createIndex({ createdAt: 1 }, { expireAfterSeconds: 7776000 })` (90 days in seconds)

---

## Q3: Score Validation Rules ✅ DECISION MADE

**Original Question**: What are the valid score ranges per game mode? Are negative scores allowed? (need game design input)

### ✅ DECISION: Game-Mode-Specific Score Ranges, No Negative Scores

**Selected Approach**: Different valid ranges per game mode

**Implementation Details**:

| Game Mode | Min Score | Max Score | Rationale |
|-----------|-----------|-----------|-----------|
| **Competitive** | 0 | 100,000 | Typical competitive FPS/MOBA scoring |
| **Casual** | 0 | 10,000 | Lower ceiling for casual play sessions |
| **Ranked** | 0 | 1,000,000 | High ceiling for long-term ranked progression |

**Additional Rules**:

- ❌ **Negative scores REJECTED** - validation returns `INVALID_SCORE` error
- ✅ **Zero scores ALLOWED** - valid for games where player didn't score
- ✅ **Integer scores only** - decimals/floats rejected
- ✅ **Score must be >= previous score** - only improvements allowed (no score decrease)

**Validation Logic** (pseudocode):

```typescript
function validateScore(score: number, gameMode: string, previousScore: number): boolean {
  const maxScores = { competitive: 100000, casual: 10000, ranked: 1000000 };
  
  if (score < 0) return false; // No negative scores
  if (score > maxScores[gameMode]) return false; // Exceeds max for mode
  if (score < previousScore) return false; // Score decreased (suspicious)
  if (!Number.isInteger(score)) return false; // Decimals not allowed
  
  return true;
}
```

**Rationale**:

- ✅ Prevents score manipulation - rejects obviously invalid values
- ✅ Game-specific logic - aligns with typical game scoring systems
- ✅ Simple validation - easy to implement and test
- ✅ Extensible - can adjust ranges per mode without architectural changes

**Impact**:

- Update **FR-011** to: "System MUST validate all score submissions: playerId (non-empty string), score (integer, 0-100k for competitive, 0-10k for casual, 0-1M for ranked, no negatives), region (enum: NA/EU/ASIA), gameMode (enum: competitive/casual/ranked)"
- Task T020: Implement Joi validation schema with game-mode-specific ranges
- Task T031: Add unit tests for all edge cases (negative, decimal, exceeds max, score decrease)

---

## Q4: Tiebreaker Logic ✅ RESOLVED (Already in Plan)

**Original Question**: When two players have the same score, how should ranking be determined? (suggest: earliest submission timestamp wins higher rank)

### ✅ RESOLUTION: Timestamp-Based Tiebreaker (Already Designed)

**Approach**: Store composite score in Redis: `score + (timestamp / 1e10)`

**Implementation Details** (from plan.md Phase 1.1):

- **Redis Score Format**: `score + (timestamp / 1e10)` to preserve insertion order
- **Example**: Player A: score=1000, timestamp=1703980800000 → Redis score = 1000.17039808
- **Example**: Player B: score=1000, timestamp=1703980900000 → Redis score = 1000.17039809
- **Result**: Player A ranks higher (earlier timestamp, lower composite score)

**Rationale**:

- ✅ Fair - rewards players who achieve score first
- ✅ Deterministic - consistent ranking across queries
- ✅ Efficient - no additional Redis operations needed
- ✅ Precise - timestamp in milliseconds prevents collisions

**Impact**:

- No changes needed - already documented in plan.md
- Task T043: Implement tiebreaker logic in redis.repository.ts `addScore` method

**Status**: ✅ CLARIFIED (No action required)

---

## Q5: Geographic Regions ✅ DECISION MADE

**Original Question**: Are the three regions (NA, EU, ASIA) sufficient, or do we need sub-regions? (suggest: start with 3, add sub-regions if needed)

### ✅ DECISION: Start with 3 Regions, Design for Extensibility

**Selected Approach**: Initial 3 regions with extensible architecture

**Implementation Details**:

- **Initial Regions**: NA (North America), EU (Europe), ASIA (Asia-Pacific)
- **Redis Key Pattern**: `leaderboard:{region}:{gameMode}` - supports arbitrary regions
- **Validation**: Enum validation in middleware, easily extended
- **Future Sub-Regions**: Can add NA-EAST, NA-WEST, EU-NORTH, EU-SOUTH, ASIA-JAPAN, etc. without code changes

**Extension Example**:

```typescript
// Initial
enum Region { NA = 'NA', EU = 'EU', ASIA = 'ASIA' }

// Future (no breaking changes)
enum Region { 
  NA = 'NA', NA_EAST = 'NA_EAST', NA_WEST = 'NA_WEST',
  EU = 'EU', EU_NORTH = 'EU_NORTH', EU_SOUTH = 'EU_SOUTH',
  ASIA = 'ASIA', ASIA_JAPAN = 'ASIA_JAPAN', ASIA_KOREA = 'ASIA_KOREA'
}
```

**Rationale**:

- ✅ YAGNI principle - start simple, add complexity when needed
- ✅ Covers major markets - NA, EU, ASIA represent 90%+ of game traffic
- ✅ Extensible design - adding regions requires only config changes
- ✅ Cost-effective - fewer Redis keys, lower memory usage

**Impact**:

- No spec changes needed - proceed with 3 regions (NA, EU, ASIA)
- Document extension pattern in `docs/architecture.md` (Task T115)
- Monitor regional player distribution in production, add sub-regions if >100k players per region

**Status**: ✅ CLARIFIED (Proceed with 3 regions)

---

## Q6: Deployment Architecture ✅ DECISION MADE

**Original Question**: Single-instance or multi-instance with load balancing? (suggest: multi-instance behind load balancer for HA and horizontal scaling)

### ✅ DECISION: Multi-Instance with Load Balancer + Socket.io Redis Adapter

**Selected Approach**: Horizontally scaled architecture with sticky sessions

**Implementation Details**:

**Architecture**:

```
         ┌─────────────────┐
         │  Load Balancer  │ (AWS ALB / Nginx)
         │ (Sticky Sessions)│
         └────────┬────────┘
                  │
       ┌──────────┴──────────┐
       │                     │
   ┌───▼────┐           ┌───▼────┐
   │ Node.js│           │ Node.js│
   │Instance│           │Instance│
   │   #1   │           │   #2   │
   └───┬────┘           └───┬────┘
       │                     │
       └──────────┬──────────┘
                  │
         ┌────────▼────────┐
         │ Redis (shared)  │ (Socket.io adapter + leaderboard data)
         └─────────────────┘
         ┌─────────────────┐
         │ MongoDB (shared)│ (Persistent storage)
         └─────────────────┘
```

**Key Components**:

1. **Load Balancer**: AWS ALB or Nginx with sticky sessions (IP-based affinity)
2. **Sticky Sessions**: Ensure WebSocket connections route to same instance
3. **Socket.io Redis Adapter**: Enables cross-instance pub/sub for broadcasts
4. **Shared Redis**: Single Redis instance (or cluster) for data + pub/sub
5. **Shared MongoDB**: Single MongoDB instance (or replica set) for persistence

**Socket.io Redis Adapter** (critical for multi-instance):

```typescript
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';

const io = new Server();
const pubClient = createClient({ host: 'redis', port: 6379 });
const subClient = pubClient.duplicate();

io.adapter(createAdapter(pubClient, subClient));
```

**Rationale**:

- ✅ High availability - one instance fails, others handle traffic
- ✅ Horizontal scaling - add instances to handle >1k connections
- ✅ WebSocket support - sticky sessions + Redis adapter maintain connections
- ✅ Production-ready - standard pattern for Socket.io scaling

**Impact**:

- Add **NEW TASK T122**: Setup Socket.io Redis adapter in `src/services/websocket.service.ts`
  - Install `@socket.io/redis-adapter` npm package
  - Configure Redis pub/sub clients
  - Attach adapter to Socket.io server
  - Test cross-instance broadcasts
- Update **Task T065**: Modify broadcast logic to use Socket.io rooms (works with Redis adapter)
- Update **Task T119**: Kubernetes manifests should deploy 2+ replicas with LoadBalancer service

**Status**: ✅ CLARIFIED (Multi-instance required, add T122)

---

## Q7: WebSocket Reconnection Strategy ✅ DECISION MADE

**Original Question**: How should clients handle disconnections and reconnections? (suggest: exponential backoff with max 5 retries)

### ✅ DECISION: Exponential Backoff (Client-Side) + State Restoration (Server-Side)

**Client-Side Strategy** (Recommended for client SDK documentation):

**Reconnection Algorithm**:

```typescript
let retryCount = 0;
const maxRetries = 5;
const baseDelay = 1000; // 1 second

function reconnect() {
  if (retryCount >= maxRetries) {
    console.error('Max reconnection attempts reached');
    return; // Give up after 5 retries
  }
  
  const delay = Math.min(baseDelay * Math.pow(2, retryCount), 30000); // Max 30s
  setTimeout(() => {
    socket.connect();
    retryCount++;
  }, delay);
}

socket.on('disconnect', () => {
  reconnect();
});

socket.on('connect', () => {
  retryCount = 0; // Reset on successful connection
});
```

**Retry Schedule**:

- Attempt 1: 1 second
- Attempt 2: 2 seconds
- Attempt 3: 4 seconds
- Attempt 4: 8 seconds
- Attempt 5: 16 seconds
- After 5 failures: Give up (total ~31 seconds)

**Server-Side Handling** (Already in Tasks):

- **Task T071**: Implement reconnection handling in `src/handlers/websocket.handler.ts`
  - On reconnect, send current leaderboard state to client
  - Resume subscriptions to previous rooms (region/gameMode)
  - Emit `reconnected` event with sync data

**Rationale**:

- ✅ Exponential backoff prevents server overload during outages
- ✅ Max retries prevent infinite loops
- ✅ State restoration ensures clients don't miss updates
- ✅ Standard pattern for WebSocket resilience

**Impact**:

- Document client reconnection strategy in **Task T113**: `docs/websocket-api.md`
- Server-side already covered in **Task T071** (no changes needed)
- Add example client code to quickstart guide

**Status**: ✅ CLARIFIED (Client: exponential backoff, Server: T071)

---

## Summary of Decisions

| Question | Decision | Impact |
|----------|----------|--------|
| **Q1: Authentication** | ✅ JWT tokens (HS256/RS256) | Update SEC-003, Task T108 |
| **Q2: Data Retention** | ✅ 90-day TTL indexes | Update FR-007, Task T093 |
| **Q3: Score Ranges** | ✅ Game-mode-specific (0-100k/0-10k/0-1M) | Update FR-011, Tasks T020, T031 |
| **Q4: Tiebreaker** | ✅ Timestamp-based (already in plan) | No changes needed |
| **Q5: Regions** | ✅ Start with 3 (NA, EU, ASIA), extensible | No spec changes, proceed |
| **Q6: Deployment** | ✅ Multi-instance + Socket.io Redis adapter | Add Task T122, update T119 |
| **Q7: Reconnection** | ✅ Exponential backoff (client) + state restore (server) | Document in T113, T071 done |

---

## Required Actions Before Implementation

### 1. Update spec.md

Update the following sections in [spec.md](spec.md):

**Security Requirements Section**:

- Change SEC-003 from: "System MUST authenticate WebSocket connections using JWT tokens or session-based auth (authentication method: NEEDS CLARIFICATION - JWT preferred for stateless scaling)"
- To: "System MUST authenticate WebSocket connections using JWT tokens (HS256 or RS256), validated on connection establishment, with playerId extracted from JWT claims"

**Functional Requirements Section**:

- Change FR-007 from: "System MUST implement TTL-based daily reset logic, expiring Redis leaderboard data at configurable time (default: midnight UTC) and archiving to MongoDB"
- To: "System MUST implement TTL-based daily reset logic, expiring Redis leaderboard data at configurable time (default: midnight UTC) and archiving to MongoDB with 90-day retention via TTL indexes"

- Change FR-011 from: "System MUST validate all score submissions: playerId (non-empty string), score (positive integer), region (enum: NA/EU/ASIA), gameMode (enum: competitive/casual/ranked)"
- To: "System MUST validate all score submissions: playerId (non-empty string), score (integer, 0-100k for competitive, 0-10k for casual, 0-1M for ranked, no negatives), region (enum: NA/EU/ASIA), gameMode (enum: competitive/casual/ranked)"

**Open Questions Section**:

- Mark Q1, Q2, Q3, Q6, Q7 as "✅ RESOLVED" with references to this clarification document

### 2. Update tasks.md

Add new tasks to [tasks.md](tasks.md):

**After T120, add Phase 8 enhancements**:

- **T121** [P] Integration test for Redis failure handling in `tests/integration/redis-failure-simulation.test.ts` (disconnect Redis, verify graceful degradation, MongoDB fallback, error responses)
- **T122** [P] Setup Socket.io Redis adapter in `src/services/websocket.service.ts` (install `@socket.io/redis-adapter`, configure pub/sub clients, attach adapter, test cross-instance broadcasts)

### 3. Update plan.md (Optional)

Add clarifications to Phase 1.2 API Contract Definition:

- Document JWT authentication flow in contracts/rest-endpoints.md
- Document WebSocket handshake with JWT token in contracts/websocket-events.md

---

## Implementation Ready ✅

**All open questions resolved**. Project is ready for `/speckit.implement` command.

**Next Steps**:

1. Review and approve decisions above
2. Update spec.md with clarified requirements (3 edits)
3. Update tasks.md with new tasks T121-T122 (2 additions)
4. Run `/speckit.implement` to begin Phase 1 (Setup)

**Confidence Level**: 🟢 **HIGH** - All ambiguities eliminated, implementation can proceed without blockers.
