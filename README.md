<div align="center">

# Nexora

**See it run. Then run it.**

Learn software engineering by watching what the machine does, one step at a time,<br>and then running the code yourself.

[What it does](#what-it-does) · [Run it](#run-it) · [How it is built](#how-it-is-built) · [What is finished](#what-is-finished)

<img src="docs/images/landing.png" alt="Nexora's landing page: the headline 'See it run. Then run it.' beside a lesson playing in a window" width="900">

</div>

## What it does

Most courses explain a concept in paragraphs. Nexora draws it. Every lesson has the same four parts:

| | |
| --- | --- |
| **Watch** | Step through an animated picture. Each click changes one thing and says why. |
| **Code** | Edit a real program and run it. The output is real, not a recording. |
| **Prove** | Solve an exercise and predict what code prints before you are told. |
| **Notes** | The explanation at three depths, common mistakes, interview questions, and your own notes. |

<img src="docs/images/lesson.png" alt="A lesson: an isometric diagram of a Java program being compiled and run, the explanation of the current step, and the code with its real output" width="100%">

<table>
<tr>
<td width="50%"><img src="docs/images/lab.png" alt="The Coding Lab with a Python file open and its output below"><br><b>Coding Lab.</b> Write and run 15 languages in the browser.</td>
<td width="50%"><img src="docs/images/phase.png" alt="A phase of the Java roadmap with a multi-coloured progress ring"><br><b>Roadmaps.</b> Always know what is next and how far you are. <sub>(Sample progress.)</sub></td>
</tr>
<tr>
<td><img src="docs/images/explorer.png" alt="The subject explorer, with ten colour-coded domains"><br><b>Subjects.</b> 252 mapped across 10 domains.</td>
<td><img src="docs/images/lesson-light.png" alt="A bytecode lesson in the light theme, showing the operand stack and local variables"><br><b>Light theme.</b> The same lessons, on a bright background.</td>
</tr>
</table>

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer, and [Docker](https://www.docker.com/products/docker-desktop/) to run code.

**Everything, including the Coding Lab**

```bash
git clone https://github.com/KiranKK1111/nexora.git
cd nexora
docker pull eclipse-temurin:25-jdk-alpine     # Java; other languages download on first use
docker compose -f infrastructure/docker/docker-compose.yml up --build
```

Open **http://localhost:8080**.

**Just the site, for working on lessons or the interface**

```bash
npm install
npm run dev                                    # http://localhost:3000
```

Lessons work fully this way. Only running code is switched off.

<details>
<summary>Go, Kotlin and the VS Code workspace need one extra step</summary>

Go and Kotlin use images this project builds itself. Build them one at a time:

```bash
docker compose -f infrastructure/docker/docker-compose.yml --profile runtimes build runtime-go
docker compose -f infrastructure/docker/docker-compose.yml --profile runtimes build runtime-kotlin
```

The lab's VS Code tab is a separate service:

```bash
npm install && npm run workspace:export
docker compose -f infrastructure/docker/docker-compose.yml --profile workspace up -d --build
```

This Docker setup is for your own computer only. It has no login, so do not expose it to the internet.

</details>

## How it is built

```
curricula/      the lessons, written as data (YAML)
packages/       the lesson format, the diagram engine, the language runtimes
apps/web        the site: Next.js, exported as static files
apps/sandbox-gateway   runs learners' code, each run in its own container
infrastructure/ Docker, Kubernetes and nginx
```

- **Lessons are data.** One engine draws every diagram, so a new concept or subject needs no new drawing code.
- **The site is static.** Pages are built ahead of time and can be served from any CDN.
- **Code runs in isolation.** Every run gets a fresh container with no network, no privileges and strict limits, and is thrown away afterwards.

## What is finished

Nexora is early. This is where it stands:

| | |
| --- | --- |
| Java | 195 of 552 lessons written, 110 of them animated |
| Kafka + Transactional Outbox | 1 of 6 lessons, a pilot for comparison lessons |
| The other 250 subjects | Mapped, not written |
| Coding Lab | 15 languages working on Docker |
| Kubernetes deployment | Written, never run on a real cluster |

Progress and notes are stored in your browser. There are no accounts yet. [status.md](status.md) has the full record of what has and has not been tested.

## Contributing

Lessons need no application code: start with the [authoring guide](curricula/AUTHORING.md). For everything else see [CONTRIBUTING.md](CONTRIBUTING.md), and run `npm run check` before you push.

More: [architecture](docs/architecture/system.md) · [sandbox security](docs/architecture/sandbox-security.md) · [design system](docs/design-system.md) · [deployment](docs/deployment.md)

## Credits

The step-by-step diagram style was inspired by [Designed to Scale](https://designed-to-scale.vercel.app/). All lessons, code and drawings here are original.

[MIT](LICENSE)
