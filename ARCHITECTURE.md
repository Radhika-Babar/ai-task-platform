# AI Task Processing Platform — Architecture Document

## System Overview

The platform processes text transformation tasks asynchronously using a decoupled
MERN + Python worker architecture with Redis as the message queue.

```
User → React Frontend → Node.js API → Redis Queue → Python Worker → MongoDB
                    ↑                                      ↓
                    └────────── Task status polling ───────┘
```

---

## 1. Worker Scaling Strategy

### How it works
Each Python worker runs a blocking `BRPOPLPUSH` call against the Redis queue.
This atomically moves a job from the "wait" list to an "active" list, ensuring
**no two workers ever process the same job** — even with 100 concurrent replicas.

### Scaling mechanisms
- **Kubernetes HPA**: The `worker` Deployment has a `HorizontalPodAutoscaler`
  configured to scale between **2 and 10 replicas** based on CPU utilization (70% threshold).
- **Manual scaling**: `kubectl scale deployment worker --replicas=N -n ai-task-platform`
- **Graceful shutdown**: Workers have `terminationGracePeriodSeconds: 60` so Kubernetes
  waits up to 60 seconds for the current job to finish before killing the pod.
  The worker also catches `SIGTERM` and stops accepting new jobs.

### When to scale
| Load                  | Recommended Replicas |
|-----------------------|----------------------|
| < 1,000 tasks/day     | 2                    |
| 1,000–20,000/day      | 4–6                  |
| 20,000–100,000+/day   | 8–10 + HPA           |

---

## 2. Handling High Task Volume (100k Tasks/Day)

100,000 tasks/day ≈ **~1.2 tasks/second** average, with peak bursts potentially
5–10× higher (~6–12 tasks/sec).

### Queue-based decoupling
The API pushes to Redis instantly (< 1ms) and returns `202 Accepted`. The queue
absorbs all burst traffic without blocking the API or dropping requests.

### Worker throughput
Each worker can process ~2–5 tasks/second (each task is CPU-light string
manipulation). With 10 workers: **20–50 tasks/second** sustained throughput,
well above the 1.2/sec average and 12/sec peak.

### API layer
- **2–3 backend replicas** behind the Kubernetes Service load balancer.
- Rate limiting (100 req/15min per IP) prevents abuse.
- MongoDB indexes ensure task queries stay < 10ms even at 1M+ records.

### Database write pattern
Workers update task status twice (running → success/failed). At 100k tasks/day
that's ~200k writes/day, trivial for MongoDB.

---

## 3. Database Indexing Strategy

### Indexes defined in `Task` model

| Index                            | Purpose                                         |
|----------------------------------|-------------------------------------------------|
| `{ userId: 1, createdAt: -1 }`   | Dashboard list — user's tasks sorted by newest  |
| `{ userId: 1, status: 1 }`       | Filtered task list (by status per user)         |
| `{ status: 1, createdAt: 1 }`    | Worker fallback polling for stuck pending tasks |
| `{ userId: 1 }` (from field def) | Fast lookup for ownership checks                |

### Why these indexes matter
Without `{ userId: 1, createdAt: -1 }`, fetching a user's tasks requires a
full collection scan. With it, MongoDB jumps directly to that user's sorted
data in O(log n) time, even with millions of tasks from other users.

### Future at scale
At 10M+ tasks, consider:
- **TTL index** on `completedAt` to auto-expire old tasks (e.g., after 90 days).
- **Sharding** on `userId` to distribute load across multiple MongoDB nodes.
- **Read replicas** for analytics queries.

---

## 4. Handling Redis Failure

Redis is a single point of failure for the queue. Mitigations:

### Short-term (current architecture)
1. **Bull retry logic**: Each job retries up to 3 times with exponential backoff
   if the worker crashes mid-job.
2. **Redis persistence**: Configured with `--save 60 1` (snapshot every 60s if
   ≥1 key changed). Jobs survive Redis pod restarts.
3. **Kubernetes restart policy**: Redis pod restarts automatically on failure
   (`restartPolicy: Always`). Typical downtime: 10–30 seconds.
4. **Worker reconnect**: Both the Node.js backend (via Bull) and the Python worker
   have retry/reconnect logic with exponential backoff.

### What happens during outage
- API returns `503` for new task creation (queue unavailable).
- Existing tasks that were already queued are preserved in Redis AOF/RDB.
- Workers reconnect and resume processing when Redis comes back.
- Tasks stuck in "pending" can be retried via a monitoring job.

### Production recommendation
Replace single Redis with **Redis Sentinel** (3 nodes, automatic failover) or
**Redis Cluster**. For managed infrastructure, use AWS ElastiCache or
Google Cloud Memorystore for automatic failover.

---

## 5. Staging vs Production Environments

### GitOps approach using Kustomize overlays

```
k8s/
├── base/              ← Shared manifests for all environments
└── overlays/
    ├── staging/       ← 1 replica each, debug logging
    └── production/    ← 3–4 replicas, warn logging, HPA active
```

### Separate Argo CD Applications

```yaml
# Staging App
spec:
  source:
    path: k8s/overlays/staging
  destination:
    namespace: ai-task-platform-staging

# Production App
spec:
  source:
    path: k8s/overlays/production
  destination:
    namespace: ai-task-platform
```

### Promotion workflow
1. Developer pushes to `main` → CI builds images, tags with git SHA.
2. CI updates `k8s/base/*.yaml` image tags in the infra repo.
3. Argo CD detects change → auto-syncs staging first.
4. After manual verification on staging, production is promoted either:
   - Automatically (same SHA is in both overlays), or
   - Via a separate `release` branch with manual Argo CD sync.

### Secrets per environment
Each namespace has its own `app-secrets` Secret with environment-specific
values. Never share secrets across namespaces.

---

## Component Resource Summary

| Component | CPU Request | CPU Limit | Memory Request | Memory Limit |
|-----------|-------------|-----------|----------------|--------------|
| Frontend  | 50m         | 200m      | 64Mi           | 128Mi        |
| Backend   | 100m        | 500m      | 128Mi          | 512Mi        |
| Worker    | 100m        | 500m      | 128Mi          | 512Mi        |
| Redis     | 100m        | 200m      | 128Mi          | 256Mi        |
| MongoDB   | 250m        | 500m      | 256Mi          | 512Mi        |
