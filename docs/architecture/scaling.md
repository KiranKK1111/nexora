# Scaling and capacity

What this system can serve, where it runs out, and what to change when it does. The numbers are estimates to plan with, not measurements: nothing here has been load-tested yet.

## The short version

- **Reading lessons scales very far on very little.** Every page is a static file. Behind a CDN, hundreds of thousands of concurrent readers ("lakhs") is realistic on a small cluster, because almost none of those requests reach it.
- **Running code does not scale that way.** Each run needs real CPU for a few seconds. One 8 vCPU server can run on the order of **100–150 Java programs per minute**. Lakhs of people *reading* is fine; lakhs of people pressing *Run* in the same minute needs hundreds of machines — no architecture changes that arithmetic.
- **Overload degrades, it does not collapse.** Limits at every layer turn excess load into fast, explicit "busy, try again" answers instead of a frozen cluster.

## Why reading is cheap

There is no server-side rendering, no database and no session on the reading path. Progress is stored in the learner's own browser. A request for a lesson is nginx sending a pre-compressed file.

| Layer | What it absorbs |
| --- | --- |
| Browser cache | Hashed assets under `/_next/static/` are immutable for a year: a returning learner downloads almost nothing. |
| CDN (recommended: Cloudflare in front of the VPS) | HTML, JSON and assets are served from the edge. With sensible cache rules the origin typically sees a few percent of requests. |
| nginx (`web`, 2–20 replicas) | One replica serves thousands of static requests per second; the autoscaler adds replicas at 60% CPU. |

A worked example: 300,000 concurrent readers, each loading a page every 60 s, is 5,000 page views per second. With a CDN serving 95% of them, the origin sees 250 per second — comfortable for two nginx replicas. **Without a CDN** the same traffic is bounded by the VPS's network link and CPU, and a single server will not hold it: the CDN is the scaling mechanism for reads, not an optional extra.

Lesson pages currently carry their whole phase's navigation, which makes HTML larger than it needs to be (see *Known inefficiencies*).

## Why running code is expensive

One Java run = start a pod (about 1–3 s of scheduling and container start) + `javac` (about 1–2 CPU-seconds) + JVM start and the program itself. Call it **3 CPU-seconds and 4–6 s wall-clock** for a small program.

The base configuration, sized for one 8 vCPU / 32 GB node:

| Setting | Value | Meaning |
| --- | --- | --- |
| Sandbox quota | 12 pods, 6 CPU requested, 8 Gi memory limit | The most the sandbox may ever use, whatever the load. |
| Gateway | 2–4 replicas × `MAX_CONCURRENT=3` | At most 12 runs in flight — equal to the pod quota by design. |
| Queue | `MAX_QUEUE=12`, `QUEUE_WAIT_MS=15000` per replica | A short wait is allowed; after that the answer is 503 with `Retry-After`. |
| Per-client rate | 20 runs/min, burst 10 (gateway); 120 req/min (ingress) | One learner or one script cannot take the pool. |

Capacity ≈ concurrent slots ÷ wall-clock seconds per run × 60 = 12 ÷ 5 × 60 ≈ **140 runs per minute**, and no more than the CPU allows: 6 CPU ÷ 3 CPU-seconds × 60 = **120 per minute**. If a typical learner runs code once every two minutes while practising, one such server supports roughly **250 learners actively coding at the same moment** — alongside any number of readers.

To serve more, add sandbox CPU. It is linear: a dedicated 16 vCPU sandbox node roughly triples it.

## What happens under overload

| Bottleneck | Symptom | Control already in place | Next step |
| --- | --- | --- | --- |
| Origin bandwidth / nginx CPU | Slow page loads | Pre-compressed static files, immutable asset caching, web autoscaling to 20 replicas | Put a CDN in front; add nodes |
| One client hammering Run | Others wait | Per-client token bucket in the gateway, ingress rate limit, 256 KB body cap | Per-account quotas once accounts exist |
| More runs than slots | Queueing | Bounded queue with a 15 s wait, then 503 + `Retry-After`; the lab shows "busy" | More sandbox CPU; a warm pool of pods to cut start-up time |
| Sandbox trying to take the node | Nothing visible | Namespace `ResourceQuota` and `LimitRange`, per-pod CPU/memory/process/disk limits, hard deadline, lower priority than serving pods | Dedicated sandbox node pool (`components/sandbox-node-pool`) |
| A node fails | Brief errors | ≥ 2 replicas of each service spread across nodes, disruption budgets, rolling updates with zero unavailable | A second and third node |
| The single VPS fails | Outage | None — one machine is a single point of failure | Three nodes; or a managed Kubernetes service |

Per-replica rate limits are approximate: with four gateway replicas a client could briefly get four times the per-replica allowance. The ingress limit is the global backstop. Exact global limits need shared state (Redis) and are not built.

## Growing beyond one server

1. **CDN in front** — first, and before any hardware. Cache `/_next/static/*` for a year, HTML and `/data/*` for minutes with revalidation; never cache `/api/sandbox/*`.
2. **A second and third node.** Join them as k3s agents. The services already spread across nodes; nothing else changes.
3. **A dedicated sandbox pool.** Label and taint nodes for sandbox Jobs and enable the component. Serving traffic and untrusted code then no longer share a machine — good for both performance and security.
4. **Raise the budget in step.** Quota pods, gateway replicas and `MAX_CONCURRENT` move together; the production overlay has the patch.
5. **Node autoscaling.** A Hostinger VPS has no cluster autoscaler: nodes are added by hand. If demand is spiky enough to need machines appearing and disappearing automatically, that is the point to move the same manifests to a managed Kubernetes service.
6. **Several regions.** For readers, the CDN already is the multi-region layer. Running sandboxes in several regions means one cluster per region behind geographic routing.

## What changes when accounts arrive

Progress sync, accounts and saved workspaces put a database on a request path for the first time. That needs: PostgreSQL with a connection pooler, Redis for sessions and for the global rate limits mentioned above, an API service (designed in [system.md](system.md)), and backups. Lesson pages stay static; only the small authenticated calls go to the API, so the read path keeps its scaling properties.

## Known inefficiencies

- Each lesson page's HTML includes the navigation for its phase; the export is about 128 MB for 575 pages (roughly 220 KB per page across its HTML and prefetch files, before compression). It compresses well, but the navigation should become a shared, cached fragment.
- Every run pays pod start-up time. A warm pool of ready pods per runtime would remove most of it.
- There are no measured numbers yet. `docs/architecture/system.md` lists the performance budgets; the first load test should replace the estimates above.
