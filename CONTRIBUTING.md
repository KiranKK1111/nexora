# Contributing

## Before you push

```bash
npm run check        # curriculum validation, typecheck, tests
npm run build        # must succeed
```

CI runs the same commands and refuses a change that fails them.

## Adding or changing lessons

Read [curricula/AUTHORING.md](curricula/AUTHORING.md). The short version:

- One concept per file under `curricula/<group>/<subject>/phases/<phase>/concepts/`, listed in that phase's `phase.yaml`.
- Set `status` honestly: `outline` (mapped only), `guide` (written), `interactive` (written, with a walkthrough or playground).
- Write original explanations. Reference notes are a checklist of topics, never a source of wording or examples.
- Every program's `output` must be exactly what it prints. Run it.
- `npm run curriculum:validate -- --phase 03` checks one phase.

## Adding a subject

1. Create `curricula/<group>/<subject>/roadmap.yaml`, the phase directories and, ideally, a reference-topics file to track coverage against.
2. Set the subject to `status: active` with its `roadmap` path in `curricula/catalog.yaml`.
3. If its code should run in the lab, add a runtime adapter (below) and set `runtime` and `entryFile` in the roadmap.

No application code changes. If you find you need one, that is a bug in the engine — fix it there, for every subject.

## Adding a visualization

- **A new picture of an existing kind** is content: write the scene.
- **A new scene kind** means a schema in `packages/visualization-engine/src/schema.ts`, a renderer in `src/react/views.tsx`, styles, and a section in `AUTHORING.md`. Keep it language-neutral.
- **A new simulator** is a set of pure functions returning frames (`src/simulators/`), a small control component, and tests that every frame it emits is a valid scene.

Animations use transform, opacity and colour, and must be switched off under `prefers-reduced-motion`.

## Adding a runtime to the lab

See "Runtime adapters" in [docs/architecture/sandbox-security.md](docs/architecture/sandbox-security.md). An adapter stays `verified: false` until it has been run against a real container runtime.

## Code conventions

- TypeScript, strict. No `any`. Shared shapes are Zod schemas with inferred types.
- Small modules with one job. Features do not import each other; shared code goes in a package or `lib/`.
- Server components by default; `'use client'` only where there is interaction.
- Design tokens only — no raw colours in components.
- Comments explain why, not what.
- Every claim in documentation and in `status.md` must be true of the code as it is. If something is untested or unbuilt, say so.

## Security

Never execute learner code outside the sandbox — not in the gateway, not in the page as a "fallback", not in a build step. Do not log source code, program input or program output. Report vulnerabilities privately to the maintainers instead of opening a public issue.
