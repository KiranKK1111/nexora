# Status

What exists, what has been checked, and what has not. Last updated 2026-12-27.

Nothing here is rounded up. "Built" means the code exists and its automated checks pass; "verified" means it was exercised for real; anything else is named as unverified or not built.

## Redesign (2026-12-28)

The interface was redesigned as a single-window app. Lesson writing for phases 7–11 is paused at the owner's request (14 of 194 written).

| Part | State |
| --- | --- |
| App shell: the window never scrolls, panes do; header with Learn / Lab / Progress and no subject names; tab bar on phones | Done |
| Landing page built from live demos | Done |
| Lesson workspace: rail, Watch / Play / Code / Prove / Notes, in-lesson code runner | Done |
| Coding Lab as an IDE, with the lesson's task docked beside the code | Done |
| Roadmap and phase pages | Done |
| Learn (catalog) and Progress pages | Moved into the new shell with new headers; their inner layout is not yet redesigned |
| VS Code workspace (VS Code in the browser with JDK 25, Maven, Python, Node, Git and every lesson's code) | Done **for one developer on their own machine**. Not a multi-user service |

Verified in a real browser against the running stack (headless Edge, 1440×900): the window never scrolled on any screen; a walkthrough stepped; an example ran inside a lesson and matched its expected output; the exercise was solved inside the lesson and the Code mode was marked done; the lab's quick run printed its output; VS Code rendered inside the lab with the lesson folders in its explorer. A phone-width check (390×844) of the lesson page showed no overflow.

Not checked: the redesigned screens in the light theme; keyboard-only and screen-reader use of the new workspace; widths between phone and desktop; the VS Code tab on a phone.

Known rough edges:

- VS Code asks "do you trust the authors of the files in this folder?" once per browser. The server has no option to switch that off.
- The workspace image ships Node 12 and Maven 3.6 (the Ubuntu packages). Newer versions need installing in the image.
- The workspace has no login, a terminal and full network access. It must not be exposed beyond localhost.
- Lesson folders in the workspace are a fresh copy on every image build; only `~/projects` persists.
- Building images needs host memory to spare: with under about 3 GB free the Docker engine crashed three times. Close the dev server and other heavy programs first, and build one image at a time.

### Polish pass (2026-12-28, later the same day)

Checked in headless Edge against the Docker stack at `localhost:8080`, 10 screens at 1440×900 and 390×844: no page errors, the window never scrolls in either direction.

- **Scrollbars:** one themed scrollbar for every pane (accent-tinted thumb, clear track), always shown when a pane overflows. Verified present (12px) on the lesson rail.
- **Lesson Code mode:** the editor, output and line notes now fill the pane to the bottom (16px margin measured); an example was run there and matched its expected output.
- **Watch stage:** the picture is centred in its pane and drawn larger on wide screens.
- **Controls:** the lab's native `<select>` is replaced by a themed listbox (`features/shell/Select.tsx`) that works with mouse and keyboard; playground toggles are switches. No native select remains.
- **Lab on phones:** the bar wraps to two rows; the 37px sideways overflow is gone.
- **Subject explorer:** rebuilt as two panes: search, availability filter and the eight domains on the left (following the scroll position), subjects on the right with the open subject featured. Search, filter, jump and the featured link were exercised.
- **Landing:** scroll progress bar, masked headline entrance, pointer tilt on the hero figure, a marquee of real lesson titles, staggered coverage grid. All disabled under `prefers-reduced-motion`.

Not checked in this pass: Firefox and Safari (the scrollbar styling uses a different mechanism there), tablet widths, the Progress page's inner layout (unchanged), and full keyboard-only navigation beyond the dropdown.

### Visual redesign: "graphite and signals" (2026-12-28, evening)

Checked in headless Edge against the Docker stack at `localhost:8080`: 24 of 25 end-to-end checks pass and there are no page errors. The one failure is a timing artefact in the check itself (it sampled a card 1.1 s into a stagger, at 99% opacity).

- **Palette and themes:** neutral dark grey and soft white bases, eight signal colours, a faint multi-colour wash. Theme switch is a circular reveal from the toggle.
- **Control kit:** new buttons, fields, segmented switches, tags and tiles; dropdown and tooltip built on Radix UI. New logo (an N drawn as a wire with a travelling packet), header, sliding navigation highlight, search trigger and palette.
- **Motion from the reference site:** self-drawing wires, travelling packets, node rings, chip flashes, directional step text, route fade. Verified on a real lesson: stepping produced 3 packets and an active ring.
- **Landing:** rebuilt around a lesson playing in the hero and one switcher showing the four modes working; the Code mode ran a program on the sandbox from the landing page.
- **Explorer:** 119 subject cards in 8 coloured domain sections with Java featured; search, filters and jump exercised.
- **Lab:** the lesson title, the verdict and the runtime name each appear once.
- **Fixed on the way:** walkthroughs did not step under React StrictMode (dev server only) because the player was destroyed by an effect cleanup; flow diagrams wider than the stage were clipped and now scale to fit.

Typecheck is clean and all 421 tests pass.

Not checked: Firefox and Safari, tablet widths, keyboard-only navigation beyond the dropdown and search, colour contrast measured against WCAG, and the Progress page's inner layout (restyled by the new tokens, not redesigned). Some styles from the previous landing page (`.aura`, `.marquee`) and the `LoopStage` and `Marquee` components are now unused and can be deleted.

### Follow-up from review (2026-12-28, night)

All 17 end-to-end checks pass against the Docker build at `localhost:8080`, with no page errors. Typecheck is clean and all 421 tests pass.

- **Progress page redesigned:** four summary tiles, a mastery ring per subject, and a map with one cell per concept coloured by its stage (552 cells drawn; the ones studied in the check were coloured), plus revision, recent and bookmark lists. It shows any number of subjects.
- **Icon buttons:** "+", previous and next no longer slide sideways on hover; measured 0px off centre. Icon-only buttons now use `.btn-icon` and grow in place; only an arrow after a label leans forward.
- **Lab:** the middle ribbon is removed. The Quick run / VS Code switch sits in the app header (through `HeaderSlot`), and the runtime, Reset and Run controls sit at the right of the file-tab bar. The lesson name is no longer repeated; the task panel has a "Back to the lesson" link.
- **Landing is subject-neutral:** no heading or button names a subject. The calls to action are "Start learning" (opens the explorer) and "Open the coding lab". The Java phase grid is replaced by an animated explanation of how any roadmap is organised. The demo lesson and its program are chosen from the curriculum (the first lesson that has every mode), not named in code.

Not checked: Firefox and Safari, tablet widths, the lab's phone layout beyond "no sideways overflow".

### Watch view rebuilt against the reference (2026-12-29)

Compared with designed-to-scale.vercel.app by recording both sites stepping at 1680×1050 and listing the animations each runs on a step click. Verified on the Docker build at `localhost:8080`; typecheck clean, 421 tests pass.

- **Layout:** two columns of cards. Left: the stage with Replay, Play and speed, then a numbered timeline. Right: a guide card (step, title, text, callout, Back and Next) and the code card.
- **Output in one place:** the code card has a Run button and the only output panel, directly under the code. While stepping it shows what has been printed so far; Run executes the whole program in the sandbox. A code fragment gets no Run button (each language adapter decides, `isCompleteProgram`).
- **Big and clear:** a camera frames the part of a flow diagram that is in play and widens as the story spreads (60% of the diagram on the first steps, 100% at the end; the active node is 179px wide at 1440×900 and 261px at 1920×1080). Pictures built from cells scale to their stage (zoom 1.28 at 1440×900, 1.54 at 1920×1080) and never need scrolling.
- **Step transition, timed as on the reference:** the old explanation slides out in 150 ms; title, text and callout slide in at 130, 160 and 190 ms for 360 ms each; the timeline fills in 700 ms on the same curve; changed values count up and their chips flash for 1.5 s; what changed appears as chips under the picture.
- **Nothing trimmed:** across 218 steps of 28 lessons, no explanation scrolls at 1440×900. At 1366×768, 22 steps (10%) still scroll inside the guide card, with a fade and a scrollbar.
- **Line notes** beside an example are links: choosing one marks its lines in the editor and scrolls to them.

Not checked: Firefox and Safari (the picture scaling uses CSS `zoom`), tablet widths, and how the motion feels to a person; the recordings are for that.

### Diagrams redrawn as an isometric scene (2026-12-29)

Verified on the Docker build at `localhost:8080`. Typecheck clean; 421 tests pass (the flaky gateway test noted under Known limitations failed once under load and passed alone).

- **Shapes:** every flow node is a rounded solid in a 2:1 isometric view (a block, or a cylinder for a store), built the way the reference builds its own: silhouette, shaded side, lighter rounded top with a highlight, one outline, soft ground shadow, an icon on top. Nothing pulses or glows on an outline.
- **Scene:** nodes stand on an inclined floor (rows run right and down, columns left and down), wires follow the floor with rounded bends and bold arrowheads, groups are tiles on the floor, and the stage shows an isometric grid.
- **Names and labels:** a node's name is on a pill under it; a wire's label is on a pill with an arrow beside the wire.
- **Step by step:** a node appears, dropping into place, at the first step that reaches it, and stays. A walkthrough that opens with the whole diagram at rest is left whole.
- **Icons and shapes are inferred** from a node's words (general computing vocabulary) and can be set per node with the new optional `shape` and `icon` fields.
- **Run in walkthroughs:** the page now saves a program under the name its code needs (`Shop.java`, `com/nexora/hello/Main.java`). All 104 walkthrough programs were run through the sandbox: 75 match the lesson, 6 end in the exception the lesson is about with matching output, 16 are fragments with no Run button, 2 have no output to compare. Four cannot run alone (they need arguments or other files) and are marked `runnable: false`.
- **Explorer:** the last domain in the list can be selected (the list now follows the scroll position by measurement and holds a click until its scroll ends).

Open points:

- A crowded diagram (the 16-node JDK one) is small on an inclined floor; name pills can touch neighbouring shapes there, and wire labels can touch name pills.
- `switch-statement`: the walkthrough's last step shows `Other`, but the program as written prints `Mon`. The narration may be describing a variation; it needs a content review.
- The laptop and other bespoke illustrations of the reference are not reproduced; nodes are blocks and cylinders.

### One isometric scene for every diagram (2026-12-29, later)

Verified on the Docker build at `localhost:8080`: 40 of 40 end-to-end checks pass with no page errors; typecheck clean; 422 tests pass.

- **One layout, one renderer.** Every kind of scene (flow, cells, memory, buckets, lanes) is turned into the same nodes, wires and floor tiles by `layout/iso.ts` and drawn by the one isometric renderer. A lesson in any subject describes its picture as data; no drawing code is written per concept. The old flat renderers for cells, memory, buckets and lanes are no longer used.
- **Nothing overlaps.** The layout places every name pill and wire label where nothing else is, re-spaces half-step grids that would put shapes inside each other, and stretches a crowded floor until everything has a free place. Measured over all 416 flow steps in the lessons: 0 overlaps between shapes, name pills and wire labels (before: 667). A test covers a dense synthetic scene.
- **Every diagram builds step by step.** A flow diagram that used to open with everything visible now starts with its empty floor and adds each shape at the step that reaches it (checked: 0, 1, 2, … shapes).
- **Stage:** finer isometric grid; nothing on the stage scrolls (0 scrollable elements on the eight lessons checked).
- **`switch-statement`:** the program now calls the switch three times, as the narration does, and its real output matches the final step. Line references were updated.

Open points:

- A diagram with many shapes is drawn small (the 12-shape one has shapes about 50px wide at 1680×1000).
- A flow node that no step ever makes active (a branch never taken, in 4 lessons) is never drawn.
- A walkthrough can shift slightly between steps when one step needs the floor stretched and the next does not.
- Firefox, Safari and tablet widths remain untested.

### Large diagrams made readable; flat renderers removed (2026-12-29, evening)

Verified on the Docker build at `localhost:8080`: 40 of 40 end-to-end checks pass with no page errors; typecheck clean; 423 tests pass (full suite run three times).

- **Camera follows the action.** On a diagram wider than about four shapes, the stage frames the part the step is about and glides to the next one. On the 12-shape JDK diagram the active shape is 105–125px wide at 1680×1000 on five of six steps (50px before); names are 19–22px tall.
- **Whole picture, zoom and drag.** A "Whole picture" button frames everything; the wheel zooms (0.6× to 4×) and dragging moves the stage. Checked on the 23-shape hash-table step: 44px shapes become 176px after scrolling in. The learner's view is reset when the picture changes.
- **Flat renderers deleted.** `MemoryView`, `CellsView`, `BucketsView`, `LanesView`, `layout/memory.ts`, their styles and the HTML-picture fitting in the lesson page are gone. `FlowView` is the only renderer; `layout/iso.ts` converts every scene kind to it. The landing page and the playgrounds use the same scene (checked).
- **Flaky gateway test fixed.** "413 when Content-Length exceeds the body cap" raced the server's close while still writing a large body; it now sends the headers only, which tests the same decision.

Open points:

- A step that makes most of a large diagram active at once still shows it small until the learner zooms (JDK step 4: 58px; hash-table rehash steps: 39–64px).
- Zoom and drag are mouse-only as built; there are no keyboard or pinch equivalents.
- A flow node that no step ever makes active is never drawn (4 lessons).
- Firefox, Safari and tablet widths remain untested.

### Lab rebuilt around files and languages; ten runtimes (2026-12-29, night)

Verified on the Docker stack at `localhost:8080`: 12 of 13 lab checks pass (the thirteenth sampled the window mid-transition; measured again at rest it does not scroll); typecheck clean; 431 tests pass.

- **Ten sandbox runtimes**, each run for real through the gateway: Java 25, Python 3.13, JavaScript and TypeScript (Node 24), C and C++ (GCC 14), Rust 1.100, Ruby 3.4, PHP 8.4, Bash 5.2. For every one: the starter prints `Hello, World!`, standard input is read, an infinite loop is killed at 10 s, and a compile error is reported. Not run through the Kubernetes runner.
- **Lab screen:** no language dropdown, no Reset, no right panel, no search box in the header. "+" opens a picker of 15 languages; choosing one creates a file with the right extension and a working starter. Each file row has its language badge, a Run button and rename (double-click or F2). A file is run by the runtime for its language, with the other files of that language.
- **From a lesson:** "Back to the lesson" sits in the header where the search box is elsewhere; the task is a tab beside Output; the verdict is shown with the output.
- **Languages without a runtime at that point** (Go, Kotlin, C#, Swift, Dart; all five were added later, see the next section) could be created and edited; their Run button is disabled and says why. Go was tried and does not fit: its build cache needs more scratch space than the sandbox's 16 MB `/tmp`, and adapters cannot set environment variables.
- **VS Code ran the wrong program:** a lesson folder was one Java project, so every `Main.java` compiled to the same `Main.class`. Each lesson now opens as a workspace whose folders are separate projects. Checked on "Java paradigms": five projects, each running its own program.
- **Large diagrams:** the camera never pulls back further than a readable size; when a step lights up more than fits it frames what just changed. Smallest shape across the four largest lessons: 75px at 1680×1000 (39px before), 59px at 1440×900 (26px before).

Open points:

- The picker's badges are the language's initials on its colour, not official logos.
- Opening VS Code without coming from a lesson still opens the whole lessons folder as one project, where "Run" has the same wrong-program problem.
- On a step where the camera frames only part of what is active, the rest is reached with "Whole picture", zoom or drag.
- Firefox, Safari, tablet widths and the Kubernetes path remain untested.

### Fifteen runtimes; files named at creation; rename follows into the code (2026-12-29, late night)

Verified on the Docker stack at `localhost:8080`: 437 tests pass; typecheck clean; 14 lab checks and 4 lesson-to-lab checks pass in headless Edge with no page errors.

- **Five more runtimes, all run through the gateway:** Go 1.24, Kotlin 2.5, C# (Mono 6.12), Swift 6.0, Dart 3.14. With the earlier ten, every language in the picker now runs. For each of the five: the starter prints `Hello, World!`, standard input is read, and a compile error or an infinite loop is reported (loops are killed at the 10 second limit).
- **Adapters may set fixed environment variables** (`env`), validated when the registry is built: names are upper-case, never `HOME` or `PATH`, values are a restricted character set, and nothing comes from the request. Go needs it to keep its build cache in the workspace; Swift needs it for its temp directory. The sandbox limits themselves are unchanged.
- **Kotlin image is built by this project** (`infrastructure/docker/runtimes/kotlin.Dockerfile`: Temurin 25 plus the Kotlin 2.5.0 compiler, download checked against a SHA-256). It exists only on this machine; see `docs/deployment.md` for what production needs.
- **Running one Java file no longer compiles the others.** The compile step was `javac` over every `.java` file, so a broken `Test.java` failed a run of `Main.java`. It is now `javac -sourcepath . <the file you ran>`: javac compiles that file and only the files it actually uses. Checked: `Main.java` runs beside a broken `Test.java`; `Main.java` that calls `Helper.java` still compiles both.
- **Rename follows into the code.** Renaming `Main2.java` to `Test.java` renames the class `Main2` to `Test` everywhere in that file (whole words only, and only when the file declares a type with the old name and the new name is a valid identifier). The cause of the reported error was exactly this mismatch: the file was `Test.java` but still declared `public class Main2`.
- **A new file is named as it is created.** It appears with its name in an edit field, the base selected; Enter or clicking away accepts, Escape keeps the suggestion.
- **The name field no longer covers Run.** The Run button keeps its place (disabled) while a name is being edited; measured: field ends at 193px, button starts at 195px.
- **Fewer re-renders.** The file list is memoised on the list of paths, so typing in the editor causes no DOM change in it (measured: 0). Renaming keeps the same editor instance instead of rebuilding it.

Open points:

- The class is renamed when the new name is confirmed, not on each keystroke: renaming on every letter would rewrite unrelated one-letter names such as a type parameter `T` on the way to `Test`.
- Only Java ties a file name to a name in the code, so only Java files are rewritten on rename.
- C# runs on Mono, which covers the language up to C# 7; newer syntax (records, top-level statements) will not compile.
- First run of Go or Kotlin takes 6 to 7 seconds because each run compiles from nothing.
- The five new runtimes have not been run on Kubernetes; `image-prepuller.yaml` lists their images but that path is still untested.
- "Other missing things" in the request was read as: every language in the picker should run. No further languages were added.

### Live class rename; faster Go and Kotlin; catalog re-checked against the roadmaps (2026-12-30)

Verified on the Docker stack at `localhost:8080`: 437 tests pass; typecheck clean; 13 live-rename and runtime checks pass in headless Edge with no page errors; the explorer renders 127 cards, matching the catalog section by section.

- **The class follows the file name as it is typed.** Typing `Greeter` over `Main2` shows `class G`, `class Gr`, ... `class Greeter` in the editor, one letter at a time. Each letter is worked out from the file's real text and real name, never from the previous letter, so a half-typed name cannot rewrite anything else. The preview goes straight to the editor: measured, no DOM change in the file list or the tab bar, the same editor instance, and nothing saved until Enter. Escape, a name already in use, a name that is not a class name, or a different extension all show the original code.
- **Go: about 0.5 s per run, was 9 s or more.** The cause was that Go compiles its standard library into a cache on first use and a sandbox starts empty every time. `infrastructure/docker/runtimes/go.Dockerfile` builds the whole standard library once into a cache the sandbox reads but cannot write. Checked through the gateway: goroutines, JSON, regexp, standard input, `net/http`, a compile error, a panic, and an infinite loop killed at 10 s. Also checked that a cache whose files are years old is just as fast.
- **Kotlin: about 1.1 s per run, was about 4 s.** Three seconds of a small compile was the JVM loading the compiler. The image now records that work once (JDK 25 AOT cache) and `nx-kotlinc` starts the compiler with it; `nx-kotlin` runs the result with the image's own standard library instead of packing it into every jar. Checked through the gateway: generics, data classes, standard input, two files, a package, a file named `hello-world.kt`, threads, a compile error, an exception, a missing `main` (clear message), and an infinite loop killed at 10 s.
- **Measured for all fifteen runtimes** (Hello World, request to response): Python, JavaScript, TypeScript, C, Ruby, PHP, Bash about 0.3 s; Rust 0.4 s; Go, C++, Dart, Swift 0.5 s; C# 0.6 s; Java 1.0 s; Kotlin 1.1 s. The 2 to 3 seconds reported earlier for every language included two seconds added by the measuring script itself.
- **Catalog re-checked against all eight roadmap documents**, this time reading every paragraph, not only headings. The first check had stopped at Domain 48 of the design-patterns document, which has 60. Eight fields had no subject and now do (a new "Specialised AI" group): recommender systems, time-series and forecasting, graph machine learning, causal AI, explainable AI, privacy-preserving and federated AI, AI simulation and digital twins, AI for software development. The catalog is now 127 subjects. `docs/catalog-coverage.md` lists where every unit of every document went: AI 30 of 30 phases, design patterns 60 of 60 domains, backend 30 of 30 parts, cloud 20 of 20 sections, full stack 25 of 25 sections, Kafka and CI/CD 10 of 10 parts, system design 15 of 15 phases, DSA 20 phases inside one subject.

Open points:

- Go and Kotlin now both depend on images built on this machine. Production needs both pushed to a registry (`docs/deployment.md`).
- The Docker engine crashed once while building the Go image in parallel mode on a host with under 400 MB free; the Dockerfile now builds one package at a time.
- A Go program split across several files does not build: only the file that is run is compiled. (Compiling every `.go` file would break a workspace holding two separate programs.)
- The tab above the editor keeps the old file name until the new one is confirmed.
- The explorer's sections are organised by technology, not one section per roadmap document, so section sizes are not expected to equal a document's number of phases. What was checked is that nothing in a document is without a subject.
- 119 of the 127 subjects come from the roadmap documents; 8 (`c`, `cpp`, `kotlin`, `swift`, `oop`, `functional-programming`, `compiler-engineering`, `vue`) come from the master prompt only. Only Java has lessons.

### Messaging, monitoring, documentation and combined-approach subjects (2026-12-30, later)

Twenty-four subjects added at the owner's request; the catalog is now 151 subjects. All are `planned`: cards in the explorer, no lessons.

- **Messaging (6):** RabbitMQ, Apache Pulsar, NATS, ActiveMQ & JMS, cloud messaging services, and a broker comparison.
- **Monitoring tools (5):** OpenTelemetry, APM platforms, cloud provider monitoring, error tracking and alerting, and a tools comparison.
- **Documentation (6, new group):** API, code and architecture documentation, docs as code, runbooks and developer portals, and a tools comparison.
- **Combined approaches (6, new group):** Kafka + transactional outbox, microservices + micro frontends, hybrid microservice patterns, monolith vs modular monolith vs microservices, API gateway + BFF + service mesh, REST vs gRPC vs messaging.
- **Micro Frontends (1)** as its own frontend subject.

What the roadmap documents say about each is recorded in `docs/catalog-coverage.md`. Most are only named there (a list or a table row); no document compares message brokers, has a section on documentation, or discusses a combination beyond a one-line assignment. Those subjects have no source material yet.

### Pilot comparison subject: Kafka + Transactional Outbox (2026-12-30, night)

Question asked: can the deep comparisons themselves (differences, benefits, when to combine) be included? Answered by building one. The subject is `active` at `/learn/kafka-with-transactional-outbox/`, with one lesson fully written and five mapped as outlines.

Verified on the Docker stack: validation 0 errors; 437 tests pass; typecheck clean; 8 browser checks pass in headless Edge with no page errors.

- **The lesson ("The outbox and Kafka, alone and together"):** a 14-step animation on the common isometric scene (shapes on stage per step: 3 3 3 3 4 4 5 5 5 7 7 7 8 8), a comparison table of four approaches over eight questions, gains and costs, when to use it and when not, six common mistakes, three depths of explanation, three code examples, an exercise, five questions and six interview questions.
- **Run for real:** the simulation example prints exactly what the lesson shows; the exercise starter prints `stock=7` and a correct solution prints `stock=12`; the "predict the output" question's program prints the answer marked correct.
- **Checked against primary documentation:** Debezium's outbox event router (class name, default column names, topic routing by `aggregatetype`, key from `aggregateid`, event id in a header for de-duplication), the PostgreSQL connector's replication-slot behaviour, and the pattern's definition on microservices.io.
- **Lesson format, two additions** (optional, so existing lessons are unaffected): `tradeoffs` (gains and costs) and `avoidWhen`. A lesson that has `tradeoffs` opens its Notes with the comparison table, the trade-offs and "when to use it, and when not".
- **Nothing subject-specific was added to the engine.** The same loader, routes, animation scene, sandbox and checks served a second subject without change.

Open points:

- **Not checked against documentation:** the statements about Kafka itself (producer settings `acks=all` and `enable.idempotence=true`, what Kafka transactions cover). The Kafka documentation page returned only a redirect stub when fetched. They are written from knowledge and should be reviewed before launch.
- **The two real-code examples (JDBC write, Kafka relay) are fragments** and were not compiled; only the simulation runs. The sandbox has no network, so no lesson can talk to a real Kafka or database.
- **The roadmap documents have no material for this subject**, so the lesson is original and has had no review by anyone but its author.
- Five of the six lessons are outlines. The other eight comparison subjects are still `planned`.
- The VS Code workspace holds the Java lessons only; "open in VS Code" was not tried for this subject.

### Explorer: only featured subjects get the large card (2026-12-30, night)

The pilot subject appeared as a second large card at the top of the explorer, beside Java. The owner did not want a pilot shown that way. The large card is now only for subjects the catalog marks `featured: true`. At first Java kept the flag; the owner then asked why Java still had a large card, so no subject has it now and the explorer opens straight onto the list. Every open subject, featured or not, is listed and opened from its own card in its group; the pilot's card sits in "Combined Approaches", tagged "Open", and says how many of its lessons are written ("1 of 6 lessons"; Java's says "195 of 552 lessons"). Checked in headless Edge: no large card, 151 cards, the Java and pilot cards are tagged "Open" and open their roadmaps.

### Subjects for four roles (2026-12-31)

Eighteen subjects added at the owner's request so that the catalog covers what a full-stack developer, principal engineer, solution architect and forward deployed engineer need beyond the roadmap documents. The catalog is now 169 subjects in nine domains. All eighteen are `planned`.

- **New domain, "Engineering Leadership & Practice" (14):** Technical Leadership (6), Architecture Practice (4), Customer-Facing Engineering (4). It has its own colour (lime), added so the ninth domain does not repeat the first one's.
- **Data Engineering, new group "Modelling & Governance" (2):** data modelling, data governance and compliance.
- **Frontend (2):** Next.js, web accessibility.
- **Not added, because it already existed:** Vue. **Merged, to avoid two subjects on one topic:** build-vs-buy with vendor selection; proofs of concept with showing value quickly.

The check of each requested topic against the existing catalog is in `docs/catalog-coverage.md`. None of the eighteen has source material in the roadmap documents.

### CI/CD tools, build tools and project delivery (2026-12-31, later)

Twelve subjects added at the owner's request; the catalog is now 181 subjects in nine domains. All twelve are `planned`.

- **Cloud & DevOps, new group "CI/CD & Build Tools" (8):** Jenkins, GitHub Actions, GitLab CI/CD, Azure DevOps Pipelines, a CI/CD tools comparison, Maven & Gradle, build tools across languages, artifact repositories.
- **Engineering Leadership & Practice, new group "Project Delivery" (4):** Agile, Scrum & Kanban; effort estimation and sprint planning; issue tracking with Jira; a project tools comparison.

The CI/CD and build tools are in the roadmap documents (the Kafka and CI/CD document, sections 18 and 20). They had been mapped as lessons inside the single `cicd` subject, so they did not appear in the explorer by name. Project management is not in the documents at all.

### Named tools, Cucumber, an SDLC domain and AI tools (2026-12-31, night)

Forty-four subjects added at the owner's request; the catalog is now 225 subjects in ten domains. All are `planned`.

- **Twenty-eight tools the roadmap documents name** that were only lessons-to-be inside broader subjects: backend frameworks (Django, FastAPI, Go and Rust web frameworks, Hibernate & JPA), GraphQL, WebSockets, seven data subjects (vector databases, Elasticsearch, data warehouses, change data capture, stream processing, Spark, workflow engines), five testing tools, five infrastructure subjects (secrets management, CDNs, load balancers, Helm, Pulumi and CloudFormation), RxJS, Redux & Zustand, Figma, PyTorch & TensorFlow.
- **Cucumber & Behaviour-Driven Development**, in a new "Testing & Quality Tools" group. Not in the documents.
- **"AI Tools & Assistants" (11):** Claude Master Class, Claude Code, Building with Claude, Model Context Protocol, ChatGPT, Gemini, GitHub Copilot, Cursor, LangChain and LlamaIndex, Hugging Face, and a comparison. Mostly not in the documents.
- **New first domain, "Software Development Life Cycle" (10):** four new subjects, and three existing pieces moved in so nothing is duplicated (the Project Delivery group, Git, and Requirements & Quality Attributes).
- **Colours:** a domain can now name its colour in the catalog. SDLC is teal; because it names one, putting it first did not recolour the nine domains after it.

### Role gaps from a spot check (2026-12-31, last)

Twenty-seven subjects added at the owner's request; the catalog is now 252 subjects in ten domains. All are `planned`. Fifteen for full-stack work (CSS frameworks, internationalisation, SEO, progressive web apps, React Native, Android, iOS, Node.js ORMs, C#, .NET, PHP, Laravel, shell scripting and regex, debugging, clean code), five for principal engineers, three for solution architects, four for forward deployed engineers. The list is in `docs/catalog-coverage.md`.

Left out on the owner's decision: "working in an unfamiliar codebase" and "hiring and interviewing", as skills learned by doing that an animated lesson would not teach.

The catalog has still not been compared with an outside reference such as job descriptions. It should not be described as complete for any role.

### VS Code windows inside the app; notes one section at a time (2027-01-01)

Verified on the Docker stack in headless Edge with no page errors: 12 window checks and 11 notes checks pass; 437 tests pass; typecheck clean.

- **Lab header:** "Quick run / VS Code" moved from the middle of the header to just before the theme button (8px from it). The way back to a lesson and the new window menu sit before it.
- **VS Code windows stay in the app.** VS Code's "New Window" (and anything else that asks for a new window on the workspace's own address) no longer opens a browser window. The request is caught and becomes one more window in the lab; a menu before the mode switch lists the open windows, switches between them, closes them and opens an empty one. Checked with VS Code's real "New Window" command: a third window appeared in the app, no browser window opened, and VS Code did not show its "blocked pop-up" dialog. Links to other sites still open in a browser tab.
- **Every window keeps running** while another is shown, and all of them survive a visit to Quick run. Each is a whole VS Code with its own language servers, so at most four can be open; a fifth is refused with the reason shown in the menu.
- **Notes:** the sections of a lesson's Notes opened one at a time. Replaced later the same day by cards (next section above).
- **Depth choice:** Beginner, Intermediate and Advanced are three equal columns, centred (174px each on a desktop, 101px on a phone), and do not change width when another is chosen.

Open points:

- Catching new windows depends on the workspace being served from the site's own address. On a deployment that serves it from another address they would open as browser tabs again.
- A window's name is the folder it has open; two windows on the same folder differ only by their number.
- Four windows was chosen with a 16 GB development machine in mind and has not been measured.
- The height animation of the notes needs a recent Chromium (131 or later); other browsers open and close the sections without it.
- Not tested: Firefox, Safari, tablets.

### Notes as cards with windows, and a notepad (2027-01-01, later)

The one-section-at-a-time list of the same day left a tall column with empty space beside it; the owner asked for cards instead. Verified on the Docker stack in headless Edge with no page errors: 18 checks pass; 437 tests pass; typecheck clean.

- **Cards, three to a row.** Each section of a lesson's Notes is a card with a count or an icon, a title and one line saying what is inside ("4 mistakes, each with its fix"). All cards are the same size (352 by 148 on a 1680 wide screen). Two to a row on a narrow window, one on a phone.
- **A card opens a window sized to its content.** Width and height follow what is inside, between a readable minimum and maximum; when the content is taller than the screen the middle scrolls. Measured on one lesson: heights from 322 to 766 pixels at 760 wide; the comparison table of the Kafka lesson opens 1100 wide with no sideways scrolling. Previous and Next inside the window move between sections without closing it.
- **Your notes are cards too.** "Write a note" opens a ruled notepad with an optional title. Save puts the note in the grid with the others, dated; opening it again allows changing or deleting it. A lesson can hold thirty notes of up to 8,000 characters. A note saved without a title is named after its first line. Closing with unsaved text asks first; Ctrl+S saves.
- **Storage.** Notes are kept per lesson in this browser (`features/progress/notesStore.ts`), separately from progress. A note written in the old single field is moved into the new list the first time its lesson is opened. "Erase my progress" also erases notes.
- **Removed:** the fold list, its animation and the single notes field.

Open points:

- The window's width mostly reaches its maximum, because a paragraph of prose always wants more room; it is the height that varies most. Only short lists and the table make the width differ.
- Notes do not follow the learner to another browser or device; that needs accounts.
- Not tested: Firefox, Safari, tablets; a screen reader.

### Progress moved into Learn; the Progress tab removed (2027-01-01, night)

The owner asked for the Progress page's view on the Learn pages, with a large multi-coloured ring, and for the Progress tab to go. Verified on the Docker stack in headless Edge with no page errors: 10 checks pass; 437 tests pass; typecheck clean.

- **Roadmap page (`/learn/<subject>/`):** a large ring beside the title, with one arc per stage in that stage's colour (opened, in progress, practised, checked, mastered, due for revision), the share mastered in the middle, and a legend that counts the lessons at each stage. Every phase row has a number tile, one square per lesson in the colour of its stage, and "mastered/total". The thin bars are gone. Bookmarks and lessons due for revision are listed beside the roadmap when there are any.
- **Phase page:** the same ring for that phase's lessons, in place of the bar.
- **Removed:** the Progress page (its address now answers 404), its entry in the header, the phone tab bar and the footer, its route, the summary tiles, the "recently studied" list and the styles only it used. The header has two destinations (Learn, Lab); the phone tab bar has three (Home, Learn, Lab).
- **"Erase my progress"** is at the foot of the roadmap page. It still erases every subject's progress, bookmarks and notes.
- An arc has a least length, so one lesson in 552 is still visible; the legend's numbers are the exact counts.

Open points:

- The ring was checked with opened, in-progress and practised lessons. A lesson actually taken to "mastered" or "due for revision" was not produced in this check, so those two arcs were not seen on screen (their colours are the legend's).
- "Recently studied" is gone; "Continue" in the header and on the roadmap covers the most recent lesson only.
- The explorer's subject cards do not show progress.
- Not tested: Firefox, Safari, tablets.

### Unslop polish pass (2026-12-30)

Run at the owner's request with the `unslop` plugin, in its polish mode: signs found by the audit were fixed; palette, type, layout and features were kept. 437 tests pass; typecheck clean; checked in headless Edge in both themes and at phone width with no page errors.

- **Landing:** solid headline (was a moving rainbow gradient); no blurred colour blobs (one ended in a hard edge); no pill above the headline (it repeated the subject count shown below); no floating pills over the lesson window (one covered the code line).
- **Everywhere:** no endless ambient animation (pulsing dots, bobbing pills, the logo's packet now runs once on load); no uppercase tracked labels; diagram labels 12px (were 10); no coloured shadows under buttons and cards.
- **Removed:** the unused `Marquee` component, `.aura` and `.marquee` styles.
- **Kept against unslop's advice, because the owner asked for them:** the multi-coloured domains and progress ring, the faint colour wash of the app background, the isometric diagrams and step animations.

## Summary

| Area | State |
| --- | --- |
| Web application | Built. Builds to 575 static pages. Checked in a real browser (headless Edge) at desktop and phone widths, dark and light. |
| Visualization engine | Built and unit-tested. Five scene kinds and three playgrounds, all seen rendering in the browser. |
| Java curriculum | 15 phases, 552 concepts mapped. **181 lessons written** (101 interactive, 80 guides) — all of phases 1–6, plus 8 flagship lessons in phases 7–11. **371 concepts are outlines**: mapped, not yet written. |
| Reference traceability | 420 of 420 roadmap topics and 474 of 474 notes topics are mapped to concepts. |
| Lesson outputs | **Verified.** All 650 runnable examples and exercise starters were run on a real Java 25 JVM; 454 of 455 claimed outputs matched exactly and the remaining one is correct too (see *Content accuracy*). |
| Subject catalog | 252 subjects in 10 domains (127 from the documents and master prompt, 125 added on request), checked unit by unit against the eight roadmap documents (`docs/catalog-coverage.md`). Only Java is active. |
| Coding Lab (browser) | Built and **verified end to end** in a real browser against a real sandbox: run, results, lesson handoff, output-checked exercise, practice recorded. |
| Sandbox gateway | Built, 361 tests pass. **Verified on Docker**: real Java 25 and Python 3.13 runs, and every isolation limit probed (below). **The Kubernetes runner has never been run.** |
| Deployment | Docker images and the local `docker compose` stack: **built and running**. Kubernetes manifests and GitHub Actions workflows: written and syntax-checked, **never applied or run.** |
| Accounts, progress sync, database | Not built. Progress is stored in the browser. Design recorded in `docs/architecture/system.md`. |

## Checks run on the final tree

| Check | Result |
| --- | --- |
| `npm run curriculum:validate` | 0 errors, 0 warnings |
| `npm run typecheck` (5 workspaces) | 0 errors |
| `npm test` | 421 tests in 18 files, all passing |
| `npm run build` | Succeeds: 575 pages pre-rendered in about 24 s; gateway bundle 821 KB |
| Browser check | Landing, explorer, roadmap, phase, lesson (all five scene kinds), both themes, lab, progress, phone width: no console errors, no horizontal overflow |
| Docker images | Both build; `docker compose` stack runs at `http://localhost:8080` with all three containers healthy |
| Real sandbox runs | Hello world, compile error, exception, standard input, multi-file, Python: all correct, about 3 s each |
| Isolation probes | Infinite loop killed at 10 s; network connection refused; write to `/etc` refused; runs as `nobody`; fork loop stopped at 57 processes; 2 million output lines cut; unbounded allocation ended by the heap cap; `../` path rejected |
| Lab in a browser | Run from the lab; exercise starter rejected, solution accepted, practice shown as done in the lesson; no page errors |
| `npm run curriculum:verify-examples` | 650 programs: 454 outputs match, 1 matches then ends in an intended exception, 0 wrong; 12 exercise starters do not compile, all by design |

Not run: accessibility audit tooling, Lighthouse or any performance profile, load tests, a committed end-to-end test suite (the browser checks above were one-off scripts), anything on Kubernetes.

## Master-brief stages

| Stage | State | Notes |
| --- | --- | --- |
| 0 Repository and reference audit | Done | `docs/reference-analysis.md` and the design documents |
| 1 Design foundation | Done | Identity, tokens, typography, landing page, responsive shell |
| 2 Subject catalog | Done | Explorer, catalog data, Java active, all else honestly "planned" |
| 3 Java curriculum engine | Done | 15 phases, schema, validator, coverage report |
| 4 Interactive learning engine | Done | Lesson page, three depths, walkthroughs, playgrounds, progress |
| 5 Coding Laboratory foundation | Done on Docker | Level 1 only; Kubernetes runner unverified |
| 6 Learning and sandbox integration | Done | Verified in a browser against the live sandbox |
| 7 Advanced Java content | Started | Phases 7–11 mapped with 8 flagship lessons; phases 12–15 mapped only |
| 8 Production readiness | Partly | Security design and tests, deployment files and guide; no measurements, no audit, nothing deployed |
| 9 Expansion readiness | By design, **not proven** | Routes, engine and lab are subject-neutral; no second subject has been added to confirm it |

## Acceptance criteria (section 19 of the brief)

| # | Criterion | Met? |
| --- | --- | --- |
| 1 | Landing page professionally implemented | Yes |
| 2 | Navigate Programming Languages → Java | Yes |
| 3 | All 15 Java phases represented | Yes |
| 4 | Traceable mapping to the reference notes | Yes — 474/474 topics; see `docs/curriculum-coverage-java.md` |
| 5 | Modern Java concepts included | Mapped (phase 11, 40 concepts); 2 written |
| 6 | Legacy topics classified | Yes |
| 7 | Lessons have meaningful detailed explanations | Phases 1–6 yes; phases 7–15 are outlines apart from 8 lessons |
| 8 | Animations genuinely explain concepts | Yes for the 101 interactive lessons |
| 9 | Sequential navigation | Yes |
| 10 | Java compiled and run in an isolated sandbox | Yes, on Docker. Not yet on Kubernetes |
| 11 | Lesson code transfers to the lab | Yes |
| 12 | Progress persists | Yes, in the browser |
| 13 | Curriculum extends without rewriting the engine | By construction; unproven with a second subject |
| 14 | Performance and memory budgets measured | **No.** Budgets are defined; only build time is measured |
| 15 | Automated tests pass | Yes — unit tests. No end-to-end or accessibility tests exist |
| 16 | Documentation describes the implemented system | Yes |

**Java is not complete.** Phases 7–15 need their lessons written before that can be said.

## Content accuracy

- **Program outputs are verified.** Every runnable example and exercise starter in the written lessons (650 programs) was compiled and run on Java 25 in the sandbox. Of the 455 examples that state an output, 454 printed exactly that. The other one (`integer-types`, example 3) prints the stated output and then ends in an `ArithmeticException` on purpose. Re-run with `npm run curriculum:verify-examples`.
- Twelve exercise starters do not compile. All twelve are "this program is broken — fix it" exercises and say so in their prompts.
- Verified on Java 25 only. The lessons target Java 21 and later; they have not been run on 21.
- **Still unverified:** quoted compiler and tool messages, `javap` listings and sample command output inside lesson *text*; version facts (which release finalized which feature); reference links, which were never fetched and some of which may be wrong; exercise *solutions* (only the starters were run — the lessons contain no solutions).
- Checkpoint "predict the output" questions were not run.
- A few lessons use a construct before its own lesson (a lambda in phase 4, `throws` in phase 5), each with a one-line note.

## Known limitations

- **Node 22.12+ is required.** Node 18 or 20 cannot install or build the project. Tested on Node 24 and 26.
- **Build Docker images one at a time on an 8 GB Docker VM.** Building both in parallel crashed Docker Desktop and left a corrupted cache layer; see `docs/deployment.md`, section 10.
- The static export is large: about 128 MB uncompressed for 575 pages, because each lesson page carries its phase's navigation. It compresses well; it should still be reduced.
- In memory diagrams with two heap columns, a reference arrow can pass behind an unrelated object. Edge labels between closely spaced flow nodes can be hidden by the nodes.
- Cross-phase prerequisite links are sparse: each phase's lessons link mostly within their own phase.
- Tree and bytecode visualizers named in the brief are not built.
- Search matches titles, summaries and phase names, not lesson bodies.
- There is no lint configuration; type checking and tests are the only static gates.
- Rate limits in the gateway are per replica; there are no per-user quotas.
- The reference PDFs in `Java Notes/` are mislabelled (each file holds the previous chapter's content) and contain no Inner Classes chapter; inner classes are covered from the roadmap instead.

## Decisions taken

| Decision | Reason |
| --- | --- |
| Static export on nginx/CDN rather than a rendering server | Read traffic is the scaling problem; static files solve it |
| A purpose-built visualization engine, no animation library | Keeps lesson pages light and every animation declarative |
| YAML content validated by Zod | Authors write code and prose without escaping; the build rejects malformed lessons |
| TypeScript gateway rather than Spring Boot | Shares contracts with the lab as source; testable in this environment |
| Synchronous, stateless execution API; one Kubernetes Job per run | Horizontal scaling and strong isolation, at the cost of start-up latency |
| Progress in the browser behind a replaceable interface | Works with no accounts and no database |
| Phases 7–15 delivered as honest outlines | Writing every lesson at the standard of phases 1–6 is several more sessions of work |

## Next steps, in order

1. **First deployment** to the VPS following `docs/deployment.md`, including the network-isolation test. This is the first time the Kubernetes runner and the pipeline will run.
2. **Write phases 7–11** (core Java: collections, I/O, concurrency, JVM, modern Java) — about 190 lessons. Verify each batch with `npm run curriculum:verify-examples`.
3. **Check the unverified text**: tool messages, version facts and reference links.
4. **Measure** the performance budgets; turn the one-off browser checks into a committed end-to-end suite; add accessibility tests.
5. **Write phases 12–15** — about 177 lessons.
6. **Reduce page weight** by sharing the lesson navigation between pages.
7. **Accounts and progress sync**, then sandbox levels 2–4.
8. **Add a second subject** to prove the engine is subject-neutral, and settle the open catalog decisions in `docs/catalog-coverage.md`.
