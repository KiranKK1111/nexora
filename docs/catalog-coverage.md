# Catalog coverage

Which subject in [`curricula/catalog.yaml`](../curricula/catalog.yaml) accounts for each part of the eight roadmap documents kept in `roadmaps/`.

**How this was checked.** The heading outline of each `.docx` file was extracted (every heading-styled paragraph) and each top-level part was matched to a catalog subject by hand on 2026-12-27. This compares *headings*: it shows that every major part of every roadmap has a home in the catalog. It does not check individual topics inside a part — that happens when a subject's own roadmap is written, the way Java's was checked topic by topic.

**What the catalog is.** A list of subjects, not of lessons. Only Java has a roadmap today. Every other subject is `planned`: shown on the site, clearly marked, linking nowhere.

The first version of the catalog (62 subjects) was taken from the master prompt alone. Comparing it with the roadmap documents found the gaps marked **added** below, bringing it to 119 subjects. A second, fuller check on 2026-12-30 found eight more (marked with that date), bringing it to 127. Twenty-four more were then added at the owner's request (listed in their own section below), bringing it to 151, and eighteen for four roles on 2026-12-31, bringing it to 169, then twelve for CI/CD tools, build tools and project delivery, bringing it to 181, then forty-four for named tools, an SDLC domain and AI tools, bringing it to 225, then twenty-seven from a spot check of four roles, bringing it to 252.

## AI Learning Roadmap

| Roadmap part | Catalog subject |
| --- | --- |
| Phase 1: Introduction to AI · Phases 6–7: search, knowledge representation and reasoning | `classical-ai` **added** |
| Phase 2: Python programming for AI | `python-for-ai` **added** |
| Phase 3: Mathematics for AI | `math-for-ai` |
| Phase 4: Probability and statistics | `probability-and-statistics` **added** |
| Phase 5: Data engineering fundamentals for AI | `data-pipelines` |
| Phases 8–11: machine learning, supervised and unsupervised, evaluation | `machine-learning`, `model-evaluation` |
| Phases 12–13: neural networks, deep learning frameworks | `deep-learning` |
| Phase 14: Computer vision | `computer-vision` **added** |
| Phase 15: Natural language processing | `nlp` |
| Phase 16: Transformers and advanced deep learning | `transformers` **added** |
| Phase 17: Large language models | `llm-engineering` |
| Phase 18: LLM training, fine-tuning and alignment | `llm-fine-tuning` **added** |
| Phase 19: Retrieval-augmented generation | `rag` |
| Phase 20: Prompt engineering and agentic AI | `prompt-engineering` **added**, `ai-agents` |
| Phase 21: Multimodal and generative AI | `generative-and-multimodal-ai` **added** |
| Phase 22: Reinforcement learning | `reinforcement-learning` **added** |
| Phase 23: AI application engineering | `llm-engineering`, `ai-system-architecture` |
| Phase 24: Model optimization and high-performance AI | `model-optimization` **added** |
| Phase 25: MLOps, LLMOps and cloud engineering | `mlops` **added** |
| Phase 26: Responsible AI, security and governance | `responsible-ai` **added** |
| Phases 27–29: advanced architectures, distributed training, research | `deep-learning`, `model-optimization`, `mlops` (advanced modules) |
| Phase 30: capstone | a project inside the relevant subjects, not a subject |

## All Design Patterns Roadmap

| Roadmap part | Catalog subject |
| --- | --- |
| Domain 1: Programming-language design patterns · Domain 2: Gang of Four | `design-patterns` |
| Domain 3: Enterprise application architecture patterns | `enterprise-application-patterns` **added** |
| Domain 4: Monolithic architecture patterns | `monolith-architecture` **added** |
| Domain 5: Microservices architecture patterns | `microservices` |
| Domain 6: Frontend architectural patterns | `ui-architecture`, `state-management` |
| Domain 7: Distributed systems and messaging patterns · Domain 18: Real-time and streaming | `distributed-systems`, `messaging-and-event-streaming` **added**, `event-driven-architecture` **added** |
| Domain 8: Cloud-native architecture patterns · Domain 25: Resource management and infrastructure | `cloud-native-patterns` **added** |
| Domain 9: Database and data architecture patterns · Domain 24: Memory, caching and state | `data-architecture-patterns` **added**, `caching-engineering` **added** |
| Domain 10 and 27: Security and identity architecture | `security-architecture-patterns` **added**, `authentication-and-identity` **added** |
| Domain 11: Performance and scalability patterns | `scalability`, `performance-engineering` **added** |
| Domain 12: Architecture decision-making and anti-patterns | `architecture-decisions` **added** |
| Domain 13: Concurrency and parallel programming patterns | `concurrency-patterns` **added** |
| Domain 14: Enterprise integration patterns · Domain 16: Workflow and business process | `enterprise-integration-patterns` **added** |
| Domain 15: API design and communication patterns | `api-engineering` |
| Domain 17: Multi-tenant and SaaS architecture | `multi-tenant-saas-architecture` **added** |
| Domain 19: Testing and quality architecture | `testing-and-quality` **added** |
| Domain 20: Observability and operational architecture | `monitoring`, `site-reliability-engineering` **added** |
| Domain 21: Deployment, release and migration patterns | `cicd`, `gitops` **added** |
| Domain 22: Architecture styles and system topologies · Domain 28: Specialized application architecture | `architecture-styles` **added** |
| Domain 23: Advanced domain-driven design | `domain-driven-design` **added** |
| Domain 26: AI and agentic system architecture · Domain 40: model selection and routing · Domain 41: protocols and tools · Domain 42: memory · Domain 46: economics · Domain 47: hybrid and neuro-symbolic · Domain 48: AI product architecture | `ai-system-architecture` **added** |
| Domain 29: LLM architecture | `llm-engineering`, `transformers` |
| Domain 30: Advanced RAG · Domain 44: AI search and information retrieval | `rag` |
| Domain 31: Advanced AI agents | `ai-agents` |
| Domain 32: Model training and fine-tuning | `llm-fine-tuning` |
| Domain 33: Inference and optimization · Domain 45: Edge and on-device AI · Domain 58: Advanced AI optimization and research | `model-optimization` |
| Domain 34: AI evaluation and testing | `model-evaluation` |
| Domain 35: Multimodal AI · Domain 56: Generative media and creative AI | `generative-and-multimodal-ai` |
| Domain 36: Prompt and context engineering | `prompt-engineering` |
| Domain 37: AI data engineering and knowledge architecture | `data-pipelines`, `rag` |
| Domain 38: AI security, safety and responsible AI | `responsible-ai` |
| Domain 39: MLOps, LLMOps and model lifecycle | `mlops` |
| Domain 43: Recommendation and personalization | `recommender-systems` **added 2026-12-30** |
| Domain 49: Advanced machine learning algorithms | `machine-learning` |
| Domain 50: Deep learning architecture patterns | `deep-learning` |
| Domain 51: Reinforcement learning architecture | `reinforcement-learning` |
| Domain 52: Causal AI and decision intelligence | `causal-ai` **added 2026-12-30** |
| Domain 53: Graph AI and graph machine learning | `graph-machine-learning` **added 2026-12-30** |
| Domain 54: Time-series and forecasting AI | `time-series-forecasting` **added 2026-12-30** |
| Domain 55: Explainable and interpretable AI | `explainable-ai` **added 2026-12-30** |
| Domain 57: AI simulation, digital twins and synthetic environments | `ai-simulation-and-digital-twins` **added 2026-12-30** |
| Domain 59: Privacy-preserving and distributed AI | `privacy-preserving-ai` **added 2026-12-30** |
| Domain 60: AI for software development and autonomous coding | `ai-for-software-development` **added 2026-12-30** |

The document has **sixty** domains. The first check (2026-12-27) stopped at Domain 48 and treated 29 to 48 as one block; Domains 49 to 60 were not looked at. The second check (2026-12-30, every paragraph of every document, not only headings) found them. Eight domains describe fields that no subject covered, and each now has a subject; the rest belong to subjects that already existed, as listed above.

## Backend Roadmap Comparison

| Roadmap part | Catalog subject |
| --- | --- |
| Part I: Common backend foundations | `linux-and-operating-systems` **added**, `computer-networking` **added**, `git` **added** |
| Part II: Java backend (core Java, frameworks, Spring and Spring Boot) | `java`, `java-backend`, `spring-framework`, `spring-boot` |
| Part III: Golang backend | `go`, `go-backend` **added** |
| Part IV: Rust backend | `rust`, `rust-backend` **added** |
| Part V: Python backend | `python`, `python-backend` |
| Part VI: Node.js and Express.js (JavaScript, TypeScript, Node.js, Express, NestJS) | `javascript`, `typescript`, `nodejs`, `express-and-nestjs` **added** |
| Part VII: API engineering | `api-engineering` |
| Part VIII: Monolithic architecture | `monolith-architecture` **added** |
| Part IX: Microservices and distributed systems | `microservices`, `distributed-systems` |
| Part X: Architectural patterns catalog (100 patterns, categories A–J) | `architecture-styles`, `domain-driven-design`, `enterprise-integration-patterns`, `data-architecture-patterns`, `security-architecture-patterns`, `cloud-native-patterns` (all **added**) |
| Part XI: 23 classic design patterns | `design-patterns` |
| Part XII, XXV, XXVII: Database engineering, integration, enterprise data architecture | `sql`, `postgresql`, `mysql`, `mongodb`, `database-engineering` **added** |
| Part XIII: Messaging, streaming and workflow | `kafka`, `messaging-and-event-streaming` **added** |
| Part XIV and XXIV: Security; JWT, OAuth, identity | `backend-security` **added**, `authentication-and-identity` **added** |
| Part XV and XXIII: Testing and quality engineering | `testing-and-quality` **added** |
| Part XVI: DevOps, cloud and infrastructure | `docker`, `kubernetes`, `cicd`, `terraform` |
| Part XVII: Observability, SRE and performance | `monitoring`, `site-reliability-engineering` **added**, `performance-engineering` **added** |
| Part XVIII and XXII: Cross-language comparison (runtimes, memory, concurrency) | `language-runtimes-compared` **added** |
| Part XXVI: Caching engineering (Redis, Valkey) | `caching-engineering` **added**, `redis` |
| Parts XIX–XXI, XXVIII, XXIX, XXX: schedules, projects, methodology, the unified master curriculum | study plans and projects, not subjects |

## Cloud roadmap AWS Azure GCP

| Roadmap part | Catalog subject |
| --- | --- |
| 2: What is cloud computing | `cloud-fundamentals` **added** |
| 3: Common fundamentals (Linux, networking, distributed systems) | `linux-and-operating-systems` **added**, `computer-networking` **added**, `distributed-systems` |
| 4: AWS · 5: Azure · 6: GCP · 7: service comparison | `aws`, `azure`, `gcp` |
| Serverless and event-driven sections (4.6, 5.5, 6.5) | `serverless` **added** |
| 8.1 Docker · 8.2 Kubernetes | `docker`, `kubernetes` |
| 8.3 Infrastructure as code | `terraform`, `ansible` |
| 8.4 CI/CD engineering | `cicd` |
| 8.5 GitOps and platform engineering | `gitops` **added**, `platform-engineering` **added** |
| 9.1 Advanced cloud security | `cloud-security` **added** |
| 9.2 Monitoring and observability | `monitoring`, `prometheus-and-grafana` **added**, `logging-and-tracing` **added** |
| 9.3 Site reliability engineering | `site-reliability-engineering` **added** |
| 9.4 FinOps and cost optimization | `finops` **added** |
| 10: Cloud data engineering and AI engineering | `data-pipelines`, `mlops` **added** |
| 11: Enterprise and multi-cloud architecture, HA/DR, migration | `multi-cloud-architecture` **added**, `reliability` |
| 1: Overall learning roadmap · 12–20: projects, certifications, methodology | study plans, not subjects |

Cloud certification tracks (section 14) have no catalog subject. They are exam preparation, not a body of knowledge distinct from the three provider subjects.

## DSA Roadmap Overview

One catalog subject, `dsa`. The document's twenty phases (complexity, arrays, strings, searching and sorting, hashing, linked lists, stacks and queues, recursion, trees, heaps and tries, graphs, backtracking and greedy, dynamic programming, advanced structures and algorithms) are the phases of that subject's future roadmap, in the same way Java has fifteen. Part 6, *Java Collections Framework mastery*, is covered by Java phase 7.

## Full Stack Learning Roadmap

| Roadmap part | Catalog subject |
| --- | --- |
| Phase 1: UI/UX design | `ui-ux-design` **added** |
| Phase 2: HTML, CSS and browser engineering | `html`, `css`, `browser-internals` **added** |
| Phase 3: JavaScript and ECMAScript | `javascript`, `frontend-javascript` |
| Phase 4: TypeScript | `typescript` |
| Phase 5: npm, Vite and build engineering | `build-tooling` **added** |
| Phase 6: React | `react`, `state-management` |
| Phase 7: Angular | `angular` |
| Phase 8: Node.js and Express.js | `nodejs`, `express-and-nestjs` **added** |
| Phase 9: Dart | `dart` |
| Phase 10: Flutter | `flutter` **added** |
| Phase 11: Advanced architecture (frontend system design, production engineering) | `frontend-system-design` **added**, `ui-architecture` |
| 15: Testing across technologies | `testing-and-quality` **added** |
| 16: Advanced performance engineering | `web-performance` **added** |
| 17: Frontend and backend security | `security`, `backend-security` **added** |
| 14: React vs Angular vs Flutter | a comparison inside `react`, `angular` and `flutter`, not a subject |
| 1, 2, 18–25: ecosystem overview, plan, capstone, interview preparation, methodology | study plans and projects, not subjects |

## Kafka CI CD Roadmap

| Roadmap part | Catalog subject |
| --- | --- |
| Part I: Linux, networking, Git, distributed systems | `linux-and-operating-systems`, `computer-networking`, `git` (all **added**), `distributed-systems` |
| Part II: Apache Kafka (producers, consumers, internals, delivery guarantees, streams, security) | `kafka` |
| Part II, 14: Event-driven architectural patterns | `event-driven-architecture` **added** |
| Part III: CI/CD engineering, build tools, automated testing | `cicd`, `testing-and-quality` **added** |
| Part IV: Docker, Kubernetes, deployment strategies | `docker`, `kubernetes` |
| Part V: Cloud, infrastructure as code, GitOps | `cloud-fundamentals` **added**, `terraform`, `ansible`, `gitops` **added** |
| Part VI: DevSecOps and supply-chain security | `devsecops` **added** |
| Part VII: Monitoring and observability (Prometheus, Grafana, ELK/OpenSearch/Loki, OpenTelemetry) | `monitoring`, `prometheus-and-grafana` **added**, `logging-and-tracing` **added** |
| Part VIII: SRE and platform engineering | `site-reliability-engineering` **added**, `platform-engineering` **added** |
| Part IX: 365-day execution plan · Part X: technology mastery tracker | study plans, not subjects |

## System Design Roadmap

| Roadmap part | Catalog subject |
| --- | --- |
| Phase 1: Computer science fundamentals | `dsa`, `linux-and-operating-systems` **added** |
| Phase 2: Networking and internet architecture | `computer-networking` **added** |
| Phase 3: Low-level design | `low-level-design`, `design-patterns` |
| Phase 4: Database engineering and data architecture | `database-engineering` **added**, `data-architecture-patterns` **added** |
| Phase 5: High-level design fundamentals | `high-level-design`, `scalability` |
| Phase 6: Caching and performance engineering | `caching-engineering` **added**, `performance-engineering` **added** |
| Phase 7: API and communication architecture | `api-engineering` |
| Phase 8: Distributed systems | `distributed-systems`, `distributed-architecture` |
| Phase 9: Microservices architecture | `microservices` |
| Phase 10: Messaging and event-driven architecture | `messaging-and-event-streaming` **added**, `event-driven-architecture` **added** |
| Phase 11: Cloud, Docker and Kubernetes | `cloud-fundamentals` **added**, `docker`, `kubernetes` |
| Phase 12: Security architecture | `security`, `security-architecture-patterns` **added** |
| Phase 13: Reliability, observability, production engineering | `reliability`, `monitoring`, `site-reliability-engineering` **added** |
| Phase 14: Advanced and specialized system design · Phase 15 and section 5: real-world designs and problem bank | `system-design-case-studies` **added** |
| Sections 1–3 and 6–14: what system design is, method, mathematics, books, manager skills, tracker | introductions and study plans, not subjects |

## Subjects added at the owner's request (2026-12-30)

Twenty-four subjects were asked for directly: message queues and how they compare, monitoring tools, documentation tools, and technologies used in combination. Each roadmap document was searched (every paragraph) to see what it already says about them. This brings the catalog to 151 subjects.

"Named only" means the documents mention the technology in a list or a table and say nothing more. A subject built from a "named only" or "absent" row has no source material in the documents: its lessons will have to be written from first principles and primary documentation.

### Messaging (Data Engineering)

| Subject | What the roadmap documents contain |
| --- | --- |
| `rabbitmq` | Named only: 11 mentions across the backend, design-patterns and system-design documents, always in a list ("Kafka, RabbitMQ, NATS") or one table row ("message queuing and routing"). |
| `apache-pulsar` | Named only: 2 mentions (backend table row, system-design list). |
| `nats` | Named only: 8 mentions, all as a client library or a table row. |
| `activemq` | Named only: 1 mention (design-patterns document). JMS is not mentioned. |
| `cloud-messaging-services` | Partly covered: SQS, SNS, Service Bus, Event Hubs, Event Grid, EventBridge and Pub/Sub appear in the cloud document's AWS, Azure and GCP sections as services to learn. |
| `message-brokers-compared` | Absent as a comparison. The backend document has one table (section 33) giving each of twelve messaging technologies a one-line purpose; no document compares them. |

### Monitoring tools (Cloud & DevOps)

| Subject | What the roadmap documents contain |
| --- | --- |
| `opentelemetry` | Covered: its own section in the Kafka and CI/CD document (section 34) and 39 mentions overall. Until now it sat inside `logging-and-tracing`. |
| `apm-platforms` | Named only: Datadog, New Relic, Dynatrace and AppDynamics appear in the classification table (Kafka and CI/CD document, section 30). |
| `cloud-provider-monitoring` | Partly covered: CloudWatch, Azure Monitor and Google Cloud Monitoring appear in the cloud document's provider sections. |
| `error-tracking-and-alerting` | Named only: Sentry, Rollbar, Alertmanager, PagerDuty in the same classification table; Alertmanager also inside the Prometheus section. |
| `monitoring-tools-compared` | Partly covered: section 30 classifies about sixty tools into twenty-five categories, which is a map, not a comparison. |

Already in the catalog before this: `monitoring`, `prometheus-and-grafana` (sections 31 and 32) and `logging-and-tracing` (section 33: ELK, OpenSearch, Loki).

### Documentation tools (Software Architecture & Design Patterns)

No document has a section on documentation. The word appears about sixty times, almost always as "read the official documentation".

| Subject | What the roadmap documents contain |
| --- | --- |
| `api-documentation` | Named only: OpenAPI 9 mentions, Swagger 3, Postman 7. AsyncAPI is absent. |
| `code-documentation` | Named only: Javadoc, JSDoc and Sphinx, one mention each. |
| `architecture-documentation` | Named only: C4 model 6 mentions, architecture decision records 7, PlantUML and Mermaid one each. arc42 is absent. |
| `docs-as-code` | Absent: MkDocs, Docusaurus and "docs as code" are not mentioned. |
| `runbooks-and-developer-portals` | Named only: runbooks 5 mentions, Backstage 3. |
| `documentation-tools-compared` | Absent. |

### Combined approaches (Software Architecture & Design Patterns) and micro frontends (Frontend)

The documents teach each pattern on its own. Combinations appear only as one-line assignments, for example "implement Saga + Transactional Outbox + CQRS" and "learn the Transactional Outbox pattern in the architecture roadmap and then see its Kafka + Spring Boot implementation".

| Subject | What the roadmap documents contain |
| --- | --- |
| `kafka-with-transactional-outbox` | Each half is covered (outbox 19 mentions, change data capture 30); the pairing is one sentence. **Now active:** a pilot with one written lesson, built from primary documentation rather than from the documents. |
| `microservices-with-micro-frontends` | Each half is covered; the pairing is not discussed. |
| `hybrid-microservice-patterns` | Saga 22 mentions, CQRS 16, event sourcing 12, outbox 19, each as a separate pattern; combined only in assignment text. |
| `monolith-vs-microservices` | Covered: the backend document's section 28 is "Monolith vs modular monolith vs microservices". |
| `api-gateway-bff-service-mesh` | Each is covered alone (API gateway 34 mentions, BFF 11, service mesh 14); not compared or combined. |
| `rest-vs-grpc-vs-messaging` | Partly covered: the backend document's section 22 compares API styles; messaging is treated separately. |
| `micro-frontends` | Covered: "Microfrontend Architecture" in the full-stack document (module federation, shared authentication, independent deployment), 13 mentions. Until now it sat inside `ui-architecture`. |

## Subjects added for four roles (2026-12-31)

The roadmap documents cover the technical knowledge of a full-stack developer, a principal engineer, a solution architect and a forward deployed engineer, but not the work around the code. Eighteen subjects were added at the owner's request for what was missing, bringing the catalog to 169 subjects in nine domains. None has source material in the documents (the mention counts are from a search of every paragraph).

Each requested topic was first checked against the subjects already in the catalog, so that nothing was added twice.

| Requested topic | Already in the catalog? | What was done |
| --- | --- | --- |
| Vue | Yes: `vue` | Nothing added. |
| Next.js | No. `react` covers the library, not the framework built on it (2 mentions). | `nextjs` added. |
| Deeper accessibility | Partly: `ui-ux-design` treats it as a design principle (18 mentions). | `web-accessibility` added for the engineering side: WCAG, ARIA, keyboard and screen-reader behaviour. |
| Mentoring | No (0 mentions). | `mentoring` added. |
| Technical strategy | No (1 mention). | `technical-strategy` added. |
| Design documents and reviews | Partly: `architecture-documentation` covers the notations (C4, decision records, diagrams) and `architecture-decisions` covers how decisions go wrong. Neither covers writing a proposal and running its review. | `design-documents-and-reviews` added, limited to that. |
| Build-vs-buy decisions · Vendor selection | No (1 and 6 mentions). They are one decision seen from two roles. | One subject, `build-vs-buy-and-vendor-selection`. |
| Managing technical debt | No (3 mentions). | `managing-technical-debt` added. |
| Influencing other teams | No (5 mentions). | `influence-without-authority` added. |
| Gathering requirements | No. `testing-and-quality` is about verifying, not eliciting (non-functional requirements: 8 mentions). | `requirements-and-quality-attributes` added. |
| Cost estimation | Partly: `finops` is about the cost of what is already running. | `cost-estimation-and-tco` added for estimating before anything is built. |
| Pre-sales and proofs of concept · Showing value quickly | No (0 mentions). The proof of concept is the same work in both lists. | Two subjects with no overlap: `pre-sales-proposals-and-rfps` (the commercial side) and `prototypes-and-proofs-of-concept` (building the thing that proves it). |
| Data governance | No. `responsible-ai` governs models, `data-architecture-patterns` is about structure (3 mentions). | `data-governance` added. |
| Formal frameworks such as TOGAF | No (0 mentions). The cloud providers' own frameworks stay in `aws`, `azure` and `gcp`. | `enterprise-architecture-frameworks` added. |
| Scoping a problem | No. Distinct from requirements: this is finding which problem to solve. | `customer-discovery-and-scoping` added. |
| Communication | Partly: the Documentation group covers written artefacts. | `technical-communication` added for explaining and presenting to people who are not engineers. |
| Understanding the business domain | Partly: `domain-driven-design` covers modelling a domain in code once it is understood (2 mentions of domain knowledge). | `understanding-a-business-domain` added for learning one quickly. |
| Data modelling | No. `sql` and the database subjects cover the tools; `database-engineering` covers internals (2 mentions). | `data-modelling` added. |

## CI/CD tools, build tools and project delivery (2026-12-31)

Twelve subjects added at the owner's request, bringing the catalog to 181.

**Why the CI/CD and build tools were not separate subjects before.** They were in the catalog, but inside one subject. The first mapping gave each *part* of a document a subject: Part III of the Kafka and CI/CD document ("CI/CD engineering, build tools, automated testing") became `cicd`, and Jenkins, GitHub Actions, Maven and the rest were to be lessons inside it. That keeps the catalog short but hides the tools: someone looking for "Jenkins" in the explorer finds nothing. The owner asked for the tools to be visible as subjects, as was done for message brokers and monitoring tools.

| Subject | What the roadmap documents contain |
| --- | --- |
| `jenkins` | Named 13 times; part of section 20 "Continuous integration tools" (Kafka and CI/CD document). |
| `github-actions` | Named 13 times across five documents; part of section 20. |
| `gitlab-cicd` | Named 7 times; part of section 20. |
| `azure-devops-pipelines` | Named 21 times, mostly in the cloud document's Azure sections. |
| `cicd-tools-compared` | Section 20 lists the tools; it does not compare them. |
| `maven-and-gradle` | Maven 12 mentions, Gradle 10; part of section 18 "Build tools and dependency management". |
| `build-tools-across-languages` | Cargo 9 mentions, pip and Poetry 15, Make 4; section 18 and the backend document's language parts. |
| `artifact-repositories` | Nexus and Artifactory 8 mentions. |
| `agile-scrum-and-kanban` | Absent: "Agile" and "Scrum" do not appear; "Kanban" twice, as an example application. |
| `effort-estimation-and-sprint-planning` | Absent as a subject: "sprint" twice. (`cost-estimation-and-tco` is about money, not effort.) |
| `issue-tracking-with-jira` | Absent: Jira is not mentioned. |
| `project-tools-compared` | Absent: Azure Boards twice, the others not at all. |

`cicd` stays as the subject for the ideas (pipelines, stages, testing gates, deployment strategies); Argo CD and Flux stay inside `gitops`; `build-tooling` stays as the frontend build subject (npm and Vite).

## Named tools, an SDLC domain and AI tools (2026-12-31, later)

Forty-four subjects added at the owner's request, bringing the catalog to 225 subjects in ten domains.

### Tools the documents name that had no subject of their own (28)

The same cause as the CI/CD tools above: each was mapped as lessons inside a broader subject. Mention counts are from a search of every paragraph.

| Subject | Mentions | Was inside |
| --- | --- | --- |
| `django`, `fastapi` | 19, 20 | `python-backend` |
| `rust-web-frameworks` (Actix, Axum) | 18 | `rust-backend` |
| `go-web-frameworks` (Gin, Echo, Fiber) | 15 | `go-backend` |
| `hibernate-and-jpa` | 8 | `java-backend` |
| `graphql`, `websockets` | 11, 20 | `api-engineering` |
| `vector-databases` | 27 | `rag` |
| `elasticsearch-and-opensearch` | 16 | `logging-and-tracing`, `database-engineering` |
| `data-warehouses` | 20 | `data-pipelines` |
| `change-data-capture` (Debezium) | 23 | `data-pipelines`, `kafka` |
| `stream-processing` (Kafka Streams, Flink) | 16 | `kafka` |
| `apache-spark` | 8 | `data-pipelines` |
| `workflow-engines` (Temporal, Camunda) | 11 | `messaging-and-event-streaming` |
| `junit-and-mockito`, `testcontainers` | 15, 27 | `testing-and-quality` |
| `end-to-end-testing-tools` (Playwright, Cypress, Selenium) | 10 | `testing-and-quality` |
| `load-testing-tools` (k6, JMeter, Gatling) | 25 | `performance-engineering` |
| `code-quality-and-static-analysis` (SonarQube) | 11 | `cicd`, `devsecops` |
| `secrets-management` (Vault) | 21 | `cloud-security`, `devsecops` |
| `content-delivery-networks` | 14 | `scalability`, the cloud provider subjects |
| `load-balancers-and-reverse-proxies` (Nginx, HAProxy, Envoy) | 10 | `high-level-design` |
| `helm` | 11 | `kubernetes` |
| `pulumi-and-cloudformation` | 10 | `terraform` |
| `rxjs` | 12 | `angular` |
| `redux-and-zustand` | 8 | `state-management` |
| `figma` | 8 | `ui-ux-design` |
| `pytorch-and-tensorflow` | 12 | `deep-learning` |

The sweep covered 55 technologies chosen by hand, so it is not a list of everything the documents name.

### Asked for directly

| Subject | What the roadmap documents contain |
| --- | --- |
| `cucumber-and-bdd` | Absent: Cucumber, Gherkin and behaviour-driven development are not mentioned. |
| AI tools (11): `claude-master-class`, `claude-code`, `building-with-claude`, `model-context-protocol`, `chatgpt-and-openai-platform`, `gemini-and-google-ai-studio`, `github-copilot`, `cursor-and-ai-code-editors`, `langchain-and-llamaindex`, `hugging-face`, `ai-tools-compared` | Mostly absent. The documents teach the ideas (models, prompting, agents, retrieval), not the products. LangChain and LlamaIndex are named 7 times, Hugging Face 6, the Model Context Protocol 5. The Claude, ChatGPT, Gemini, Copilot and Cursor subjects have no source material. |

`ai-for-software-development` stays as the subject for the ideas (code generation, review, autonomous coding); the tool subjects are about using particular products.

### The SDLC domain

A new first domain, "Software Development Life Cycle", for what every role shares. To avoid two subjects on one topic, three existing pieces **moved** into it and four subjects are new.

| Subject | Status |
| --- | --- |
| `sdlc-phases-and-models` | New. Absent from the documents as a topic. |
| `requirements-and-quality-attributes` | Moved from Architecture Practice. |
| `engineering-roles-and-learning-paths` | New. Which subjects each role needs, and in what order. |
| `agile-scrum-and-kanban`, `effort-estimation-and-sprint-planning`, `issue-tracking-with-jira`, `project-tools-compared` | The Project Delivery group, moved from Engineering Leadership & Practice. |
| `git` | Moved from Computer Science Foundations. |
| `code-review-and-pull-requests` | New ("code review": 6 mentions, no section). |
| `release-management-and-versioning` | New. |

The later phases of the life cycle are not repeated here: design is the architecture and system-design domains, testing is `testing-and-quality` and its tools, deployment and operations are Cloud & DevOps.

## Gaps found by a spot check of the four roles (2026-12-31, last)

Twenty-seven subjects added at the owner's request, bringing the catalog to 252. They came from a spot check of about thirty-five topics these roles commonly need, chosen by hand; it was not a comparison with job descriptions, so it does not show the catalog is now complete. Almost none of these topics is in the roadmap documents.

| Role | Added |
| --- | --- |
| Full-stack developer (15) | `tailwind-and-css-frameworks`, `internationalisation`, `seo-for-web-applications`, `progressive-web-apps`, `react-native`, `android-development`, `ios-development`, `nodejs-orms`, `csharp`, `dotnet-backend`, `php`, `laravel`, `shell-scripting-and-regex`, `debugging-and-troubleshooting`, `clean-code-and-refactoring` |
| Principal engineer (5) | `legacy-migration-and-modernisation`, `team-topologies-and-organisation-design`, `engineering-metrics`, `risk-and-engineering-ethics`, `capacity-planning` |
| Solution architect (3) | `cloud-migration-strategy`, `enterprise-systems-integration`, `slas-and-service-contracts` |
| Forward deployed engineer (4) | `data-analysis-with-pandas`, `airflow-and-dbt`, `on-premises-and-air-gapped-deployment`, `product-sense-and-user-research` |

**Deliberately left out, on the owner's decision:** "working in an unfamiliar codebase" and "hiring and interviewing". The owner's reasoning: they are learned by doing, and an animated lesson would not teach them.

## Subjects in the catalog that no roadmap document covers

These come from the master prompt's subject list only. They stay because the master prompt asks for them, but there is no source roadmap to build them from yet:

`c`, `cpp`, `kotlin`, `swift`, `oop`, `functional-programming`, `compiler-engineering`, `vue`.

## Open decisions

These are judgement calls where the documents and the catalog differ in shape. The current choice is stated; each is easy to change.

1. **Granularity of the AI domains.** The design-patterns document has thirty-three AI domains (26 and 29 to 60). The catalog spreads them over the AI subjects and `ai-system-architecture` rather than making thirty-three subjects; the table above says where each one went.
2. **A subject per technology or per roadmap document.** The documents are eight 365-day programmes that each span many technologies. The catalog is organised by technology, so one document maps to many subjects and several documents share a subject (Linux, networking, Git and distributed systems each appear in three). The alternative is to add eight "career tracks" that sequence existing subjects.
3. **Overlapping subjects.** `security`, `backend-security`, `cloud-security` and `security-architecture-patterns` are four angles on one area; likewise `caching-engineering` and `redis`. They are separate because the documents treat them separately; they could be merged.
4. **Cloud certification tracks** are not subjects.
