# Sandbox security

How Nexora runs code written by strangers, and what stands between that code and everything else.

## Verification status — read this first

**The Docker runner has been run for real** (2026-12-27, Docker 29 with Linux containers on Windows/WSL 2). **The Kubernetes runner has not.**

| Verified | How |
| --- | --- |
| Java 25 and Python 3.13 programs compile and run; standard input, multi-file programs, compile errors and uncaught exceptions are reported correctly | Real runs through the gateway over HTTP |
| Time limit | An infinite loop was killed at 10 s and reported as `timeout` |
| No network | A socket connection from inside the sandbox failed |
| Read-only system, unprivileged user | Writing to `/etc` failed; the process ran as `nobody`; writing inside the workspace worked |
| Process limit | A fork loop was stopped after 57 child processes |
| Output limit | Two million printed lines were cut and reported as `output_limit` |
| Memory | A program allocating without bound ended with the JVM's own `OutOfMemoryError` (the heap cap fires before the container limit) |
| Request validation | A `../` path was rejected with HTTP 400 |
| Lab UI end to end | In a real browser: run from the lab; exercise starter rejected, solution accepted, practice recorded in the lesson |
| Gateway logic | 361 automated tests: validation, routes, limits, tar writer, report parser, exact Docker arguments, exact Kubernetes Job manifest, Kubernetes call sequence against a mocked API |

| Not verified | |
| --- | --- |
| The Kubernetes runner against a cluster | Only its manifest and call sequence are unit-tested |
| NetworkPolicy enforcement on a live cluster | The Docker result above proves `--network none`, not the policy |
| Container-level memory kill (`memory_limit`) | Not triggered: the JVM heap limit acted first |
| Behaviour under concurrent load | Runs were made two at a time |
| gVisor / dedicated node pool options | Never enabled |

The checks to run on a cluster are in [deployment.md](../deployment.md), section 7.

## Threat model

The learner controls the source files, standard input and file names. Assume the code is hostile and will try to:

- **Escape** the container or gain privileges on the node.
- **Exhaust resources**: spin CPU forever, allocate until memory is gone, fork without limit, fill the disk, print endlessly.
- **Use the network**: scan the cluster, reach the Kubernetes API or cloud metadata, attack third parties, send data out, mine.
- **Read secrets**: service-account tokens, environment variables, other learners' code.
- **Attack the gateway itself**: oversized or slow request bodies, path traversal in file names, shell injection through file names, flooding the queue.
- **Forge its own result** by printing text that imitates the sandbox's report.

Out of scope for now: kernel zero-days against a standard container runtime (mitigated by the optional gVisor runtime class), and abuse that requires an account system to control (per-user quotas).

## Trust boundaries

```
browser ──► gateway (trusted, stateless) ──► one Job per run (untrusted, isolated) 
```

The gateway **never** executes learner code — not in its process, its container or its node's shell. It validates the request, builds a Job description and reads back a report. The Job has no credentials of any kind and no network, so there is nothing for the code to steal and nowhere to send it.

## Controls

| Control | Docker runner (developer machines) | Kubernetes runner (production) | Gateway |
| --- | --- | --- | --- |
| No network | `--network none` | default-deny NetworkPolicy for ingress and egress in `nexora-sandbox` (not even DNS) | — |
| Not root, no privilege gain | `--user 65534:65534`, `--cap-drop ALL`, `--security-opt no-new-privileges` | `runAsNonRoot`, uid/gid 65534, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, seccomp `RuntimeDefault`, Pod Security "restricted" on the namespace | — |
| Read-only system | `--read-only`; writable tmpfs only at `/workspace` and `/tmp` (`noexec`) | `readOnlyRootFilesystem: true`; size-limited `emptyDir` volumes | — |
| No credentials | nothing mounted | `automountServiceAccountToken: false`, `enableServiceLinks: false` | The gateway's own token can only touch Jobs, ConfigMaps, Pods and logs in the sandbox namespace |
| CPU and memory | `--cpus`, `--memory` = `--memory-swap` (no swap) | container `requests`/`limits`; namespace `ResourceQuota` and `LimitRange` | — |
| Process count | `--pids-limit` | kubelet `pod-max-pids` (node-wide) | — |
| Disk | tmpfs sizes | `ephemeral-storage` limits, volume `sizeLimit` | — |
| Time | `timeout -s KILL` inside, outer deadline + `docker kill` outside | `timeout` inside, `activeDeadlineSeconds` outside, `ttlSecondsAfterFinished`, explicit delete in a `finally` | — |
| Output size | each stream cut with `head -c` in the container | same | caps the bytes it reads back |
| Run once | — | `backoffLimit: 0`, `restartPolicy: Never` | — |
| Request abuse | — | ingress rate limit and body cap | streaming body cap (413), per-client token bucket (429), bounded queue with wait timeout (503), CORS allow-list |
| Injection | arguments passed as an array, never a shell string | manifest built as data | file paths restricted to `[A-Za-z0-9._/-]`, no `..`, no absolute paths, and still single-quoted in commands |
| Audit | — | — | one JSON line per run: ids, language, sizes, status, timings, a salted hash of the client address. Never source, input or output. |
| Stronger isolation (optional) | — | `RUNTIME_CLASS=gvisor`, dedicated node pool | — |

Java runs get 512 MB, 1 CPU, 128 processes, 64 MB of workspace, 30 s to compile, 10 s to run and 128 KB of output per stream.

The default runner is `disabled`: a deployment that forgets to configure one refuses every run with `runtime_unavailable` instead of falling back to something unsafe.

## The execution protocol

1. The gateway packs the request's files into a tar archive (its own minimal writer: regular files and directories only, no links).
2. The container starts a fixed supervisor script. It unpacks the archive into the empty workspace, runs the adapter's compile command (if any) under a time limit, then the run command under a time limit with the program's standard input, capturing every stream to files in a control directory.
3. The script prints a framed report: for each section a header `@@NX <name> <byteCount>` followed by exactly that many bytes.
4. The gateway parses the report and maps it to one status. The first rule that matches wins:
   1. the runner saw the container killed for memory → `memory_limit`;
   2. the runner's own outer deadline fired → `timeout`;
   3. no report, or a malformed or oversized one → `internal_error`;
   4. the compile step failed → `memory_limit`, `timeout` or `compile_error`, and the program is not run;
   5. the run step → `memory_limit`, `timeout`, `runtime_error` for any other non-zero exit, `output_limit` for a clean exit whose output was cut, otherwise `success`.

   Rules 1 and 2 are observed from outside the sandbox, so they are trusted over anything the report claims.

Learner output never reaches the container's real standard output directly — it is captured to files and emitted length-prefixed — so a program that prints `@@NX …` lines cannot forge a section. A test covers exactly that.

## Runtime adapters

A language is one data object implementing `RuntimeAdapter` in `packages/runtime-contracts`: image, compile and run commands, limits, entry file, starter template. The sandbox core knows nothing about any language.

To add one:

1. Create `packages/runtime-contracts/src/adapters/<language>.ts`.
2. Add it to the list in `registry.ts`.
3. Add tests for its commands; add its image to the pre-puller manifest.
4. Run it against a real container and only then set `verified: true`.

Java and Python exist today, both verified on Docker. Nothing else is implemented, and nothing else is claimed.

## Capability levels

| Level | Scope | State |
| --- | --- | --- |
| 1 | Single- and multi-file programs, standard input and output, no dependencies, no network | **Implemented and verified on Docker**; unverified on Kubernetes |
| 2 | Build tools, dependency resolution, test runs | Not built. Needs a controlled dependency mirror, since sandboxes have no network. |
| 3 | Applications: frameworks, databases, long-running processes | Not built. Needs per-session workspaces and service sidecars. |
| 4 | Multi-service systems, brokers, pipelines | Not built. Likely needs microVMs rather than containers. |

## Known limitations and next steps

- A standard container shares the host kernel. Enable gVisor (or Kata) for defence in depth before opening the lab to the public.
- Rate limits are per gateway replica, so they are approximate. Exact global limits need shared state.
- There are no per-user quotas, because there are no users yet.
- Runtime images are pinned by tag, not digest.
- Every run pays pod start-up time; a warm pool would cut latency but must be designed so a pod is never reused between learners.
- Process limits on Kubernetes are node-wide, not per pod.
