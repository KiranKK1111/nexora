# Deploying Nexora

How to get Nexora running on a Hostinger VPS with Kubernetes (k3s), deployed by GitHub Actions. Written for the repository owner: a developer, not necessarily a Kubernetes specialist.

> **Status.** The manifests, Dockerfiles and workflows in this repository were written and checked for syntax, but they have **not** been applied to a cluster or built with Docker — neither tool was available where they were written. Treat the first deploy as the test: follow the verification steps in section 7 and expect to adjust small things.

## 1. What gets deployed

```mermaid
flowchart LR
  user([Learner]) --> cdn[CDN<br/>optional, recommended]
  cdn --> ing[Traefik ingress<br/>TLS, rate limits]
  ing -- "/" --> web[web<br/>nginx + static files<br/>2–20 replicas]
  ing -- "/api/sandbox" --> gw[sandbox-gateway<br/>Node, stateless<br/>2–4 replicas]
  gw -- "creates one Job per run" --> job[(sandbox Job<br/>no network, no token<br/>namespace nexora-sandbox)]
  gh[GitHub Actions] -- "kubectl apply -k" --> k8s[(k3s API)]
```

| Piece | What it is | Image |
| --- | --- | --- |
| `web` | The whole site as pre-rendered static files, served by nginx on port 8080. No Node process at run time. | `ghcr.io/<owner>/nexora-web` |
| `sandbox-gateway` | Accepts "run this code" requests and starts one isolated Kubernetes Job per run. Port 8787, served under `/api/sandbox`. | `ghcr.io/<owner>/nexora-sandbox-gateway` |
| sandbox Jobs | Short-lived pods that compile and run learner code: `eclipse-temurin:25-jdk-alpine`, `python:3.13-alpine`. | upstream images |

Two namespaces: `nexora` (the two services) and `nexora-sandbox` (only the Jobs, fenced in by a resource quota and a deny-all network policy).

## 2. The server

Start with **one VPS: 8 vCPU, 32 GB RAM, Ubuntu 24.04 LTS** — the base manifests are sized for exactly that. A 4 vCPU / 16 GB machine works for a trial if you halve the sandbox quota (section 9).

Open inbound ports: **80** and **443** (the site), **6443** (the Kubernetes API, needed by GitHub Actions — restrict it to GitHub's ranges or use a self-hosted runner if you can), **22** (SSH, key-only).

## 3. Install k3s

```bash
sudo mkdir -p /etc/rancher/k3s
sudo cp infrastructure/k3s/server-config.example.yaml /etc/rancher/k3s/config.yaml
sudo nano /etc/rancher/k3s/config.yaml        # set the REPLACE lines
curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL=stable sh -
sudo k3s kubectl get nodes                     # STATUS should be Ready
```

The example config turns on secret encryption, caps processes per pod (fork-bomb protection) and reserves CPU and memory for the system. **Do not disable k3s's network-policy controller** — the sandbox's isolation depends on it.

Adding a second machine later: copy `infrastructure/k3s/agent-config.example.yaml` to the new server, set the server address and join token, and run the same install command with `K3S_URL` set. Nothing in the manifests needs to change.

## 4. One-time cluster bootstrap

Done by hand, as admin, on the server. These are the objects the deploy pipeline is deliberately *not* allowed to create.

```bash
# namespaces, priority class, and the limited account the pipeline deploys with
sudo k3s kubectl apply -k infrastructure/k8s/bootstrap

# cert-manager, for free TLS certificates (pick the current release from cert-manager.io)
sudo k3s kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
nano infrastructure/k8s/cluster-addons/cert-manager/cluster-issuer.yaml   # your email, twice
sudo k3s kubectl apply -f infrastructure/k8s/cluster-addons/cert-manager/cluster-issuer.yaml

# Traefik settings (forwarded headers, timeouts)
sudo k3s kubectl apply -f infrastructure/k8s/cluster-addons/traefik/helmchartconfig.yaml
```

**Image pull secret.** Packages on GitHub Container Registry are private by default. Either make both packages public (GitHub → your profile → Packages → package settings), or create a pull secret from a personal access token with only the `read:packages` scope:

```bash
sudo k3s kubectl -n nexora create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io --docker-username=<github-user> --docker-password=<token>
```

If you made the packages public, remove the `ghcr-pull-secret` line from `infrastructure/k8s/overlays/production/kustomization.yaml`.

## 5. DNS and TLS

Create an `A` record for your host name pointing at the VPS. Certificates are requested automatically on first deploy; the issuer file contains a staging and a production issuer — use staging first if you want to avoid Let's Encrypt rate limits while testing.

## 6. Repository setup

**Edit the production overlay** — `infrastructure/k8s/overlays/production/kustomization.yaml` has every value marked `REPLACE`:

| Value | Where | Example |
| --- | --- | --- |
| Public host name | 3 places in the overlay | `learn.yourdomain.com` |
| Kubernetes API server address | 1 place (`…/32`) — find it with `kubectl get endpoints kubernetes -n default` | `203.0.113.10/32` |
| Registry owner | set automatically by CI; edit only for manual applies | `ghcr.io/your-user/…` |
| Let's Encrypt email | `cluster-addons/cert-manager/cluster-issuer.yaml` | you@yourdomain.com |
| API DNS name (optional) | `infrastructure/k3s/server-config.example.yaml` | `k8s.yourdomain.com` |

The pipeline refuses to deploy while the host name or API address are still placeholders.

**Create the deploy credential** (on the server). It is scoped to the two namespaces; it is not the admin kubeconfig.

```bash
sudo KUBECONFIG=/etc/rancher/k3s/k3s.yaml \
  bash infrastructure/k8s/bootstrap/make-deployer-kubeconfig.sh https://<server-ip>:6443 > kube_config.b64
```

**In GitHub → Settings:**

| Kind | Name | Value |
| --- | --- | --- |
| Environment | `production` | Create it; add yourself as a required reviewer if you want to approve each deploy. |
| Environment secret | `KUBE_CONFIG` | Contents of `kube_config.b64`. Then `shred -u kube_config.b64`. |
| Repository variable | `DEPLOY_ENABLED` | `true` — until this is set, pushes to `main` build and publish images and stop there. |
| Repository variable | `SITE_HOST` | Optional cross-check: must equal the host in the overlay. |
| Repository variable | `KUBECTL_VERSION` | Optional; keep within one minor version of the cluster. |

## 7. First deploy and verification

Push to `main` (or run the *Deploy* workflow by hand). The pipeline runs the checks, builds and pushes both images tagged with the commit SHA, applies the overlay, waits for both rollouts and rolls back if either fails.

Check each piece:

```bash
kubectl -n nexora get pods,hpa,ingress                 # everything Running / has an address
curl -I https://<host>/                                # 200, with security headers
curl -s https://<host>/api/sandbox/readyz              # 200
curl -s https://<host>/api/sandbox/v1/runtimes         # fifteen runtimes, status "available"
```

Then open the Coding Lab on the site and run the default program.

**Verify the sandbox really has no network** — this is the control everything else leans on:

```bash
kubectl -n nexora-sandbox run nettest --rm -it --restart=Never --image=busybox:1.36 \
  --overrides='{"spec":{"securityContext":{"runAsNonRoot":true,"runAsUser":65534,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"nettest","image":"busybox:1.36","command":["sh","-c","wget -T 5 -qO- http://example.com || echo BLOCKED; nslookup example.com || echo DNS-BLOCKED"],"securityContext":{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}}]}}'
```

Both lines must say `BLOCKED`. If a request succeeds, network policies are not being enforced: stop and fix that before letting anyone run code.

## 8. Rollback

The pipeline runs `kubectl rollout undo` when a rollout fails. By hand:

```bash
kubectl -n nexora rollout undo deployment/web
kubectl -n nexora rollout undo deployment/sandbox-gateway
```

Or re-run the Deploy workflow on an earlier commit: images are tagged by commit SHA, so any past version can be redeployed exactly.

## 9. Day-two operations

- **Logs.** `kubectl -n nexora logs deploy/sandbox-gateway -f`. The gateway writes one JSON audit line per execution; it never logs source code, input or output.
- **Scaling.** Both services scale on CPU automatically. The sandbox budget is fixed by the `ResourceQuota` in `nexora-sandbox`; keep `gateway maxReplicas × MAX_CONCURRENT ≤ quota pods`. The overlay has a commented patch for changing all the numbers together.
- **Updating runtime images.** Change the tag in `packages/runtime-contracts/src/adapters/*.ts` and in `image-prepuller.yaml`, then deploy.
- **The Go and Kotlin runtime images.** Two runtimes use images this project builds itself, because that is what makes them fast: Go's has the standard library already compiled (a run takes about half a second instead of nine or more), Kotlin's has a start-up cache for the compiler (about one second instead of four). Build them one at a time with `docker compose -f infrastructure/docker/docker-compose.yml --profile runtimes build runtime-go` and `... build runtime-kotlin`; they appear as `nexora/runtime-go:1.24` and `nexora/runtime-kotlin:2.5.0` on the machine that ran the build. A cluster cannot pull those names. Before Go and Kotlin can run in production: tag and push both images to your registry, set those names in `packages/runtime-contracts/src/adapters/go.ts` and `kotlin.ts`, and add them to `image-prepuller.yaml`. The other thirteen runtimes use public images.
- **Runtime image sizes.** Swift is 4.1 GB, GCC 2.2 GB, Rust 1.4 GB, Dart 1.3 GB, Mono 1.1 GB, Kotlin 0.8 GB, Go 0.6 GB; all fifteen together are about 13 GB per node. Remove the adapters you do not need from `defaultRegistry` in `packages/runtime-contracts/src/registry.ts` to save disk.
- **Rotating the deploy credential.** Delete the `nexora-deployer-token` secret in `nexora`, re-apply `bootstrap/`, run the kubeconfig script again and replace the GitHub secret.
- **Stronger isolation.** `components/gvisor` runs sandbox Jobs under gVisor; `components/sandbox-node-pool` moves them to dedicated nodes. Both need the matching cluster add-on in `cluster-addons/runtime-classes/`.

## 10. Running it locally

```bash
npm ci
npm run dev                 # the site, http://localhost:3000 (the lab shows "runtime offline")
```

With Docker installed, the production images and a working lab:

```bash
docker compose -f infrastructure/docker/docker-compose.yml up --build    # http://localhost:8080
```

The compose file mounts the Docker socket into the gateway so it can start sandbox containers. That is acceptable on your own machine, bound to localhost, and nowhere else.

This local setup has been run and works. Two things learned doing it:

- **Build the images one at a time on a machine with little memory.** With Docker Desktop's default 8 GB, building both images in parallel crashed the Docker engine. Use `docker compose -f infrastructure/docker/docker-compose.yml build sandbox-gateway`, then `… build web`, then `… up -d`.
- **If the engine crashes during a build, rebuild with `--no-cache`.** The crash left a corrupted cache layer (an empty `server.mjs`) that later builds reused silently, and the gateway then exited at once with no log output.

**The VS Code workspace** behind the lab's "VS Code" tab is an optional fourth container:

```bash
npm run workspace:export      # writes every lesson's code as folders for the image
docker compose -f infrastructure/docker/docker-compose.yml --profile workspace build workspace
docker compose -f infrastructure/docker/docker-compose.yml --profile workspace up -d
```

It is VS Code served to the browser with JDK 25, Maven, Python, Node and Git installed. It is **one shared workspace with a terminal, full network access and no login**: use it on your own machine only. It is not part of the Kubernetes manifests, and must not be deployed as it is.

Builds need memory to spare. On a 16 GB machine with Docker's VM at 8 GB, the engine crashed whenever a build ran alongside the dev server or the test suite. Stop those first, build one image at a time, and if the engine does crash, rebuild the affected image with `--no-cache`. The site image is built with two page-generation workers for the same reason (`NEXORA_BUILD_WORKERS`).

The containers are set to restart automatically, so they come back whenever Docker Desktop starts. Stop them with `docker compose -f infrastructure/docker/docker-compose.yml down`.

## 11. Hardening the pipeline

- Pin third-party actions to commit SHAs instead of major versions.
- Restrict port 6443 to a self-hosted runner or a VPN instead of the internet.
- Pin runtime images by digest once you have verified them.
- Put a CDN with a WAF in front (section on CDNs in [architecture/scaling.md](architecture/scaling.md)) and enable `components/cloudflare` so rate limits apply to the visitor's real address.
