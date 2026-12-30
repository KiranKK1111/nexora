# Animation specification

Motion in Nexora exists to show *what changed*. If an animation does not help the learner see a change, it is removed.

## Principles

1. **One change per step.** A step that changes three things teaches none of them.
2. **State drives motion.** A scene is data; the engine animates from the previous scene to the next. No lesson contains animation code.
3. **Identity is continuity.** An element keeps the same id across steps, so the same DOM node moves and recolours instead of being replaced.
4. **Cheap properties only.** Transform, opacity and colour. No layout animation, no blur, no per-frame JavaScript.
5. **Interruptible.** Any animation can be cut short by the next action.
6. **Optional.** Under `prefers-reduced-motion` every transition and all autoplay are off, and playgrounds jump to the final frame.

## Timing

| Motion | Duration | Easing |
| --- | --- | --- |
| Colour and outline change (state) | 300–350 ms | default |
| Position change of a node, slot or pointer | 400–500 ms | `cubic-bezier(.2,.7,.2,1)` |
| Element entering (fade, rise 8 px) | 280–420 ms | `cubic-bezier(.2,.7,.2,1)` |
| Value changing (chip, cell, variable): pop from 86% | 340–360 ms | `cubic-bezier(.34,1.45,.64,1)` |
| Reference arrow drawing in | 500 ms | `cubic-bezier(.2,.7,.2,1)` |
| Flowing edge (moving dashes) | 700 ms loop | linear |
| Step text swap | 350 ms rise | `cubic-bezier(.2,.7,.2,1)` |
| Playground frame to frame | 1250 ms hold | — |
| Timeline dot | 250–300 ms | `cubic-bezier(.2,.7,.2,1)` |
| Buttons | 120–160 ms | default |
| Scroll reveal | 600 ms, once | `cubic-bezier(.2,.7,.2,1)` |
| Page change | 220 ms cross-fade where the browser supports view transitions | default |

The only continuous animation in the product is the flowing edge, and only while a step says something is travelling.

## Scene primitives

| Primitive | States | How state is shown |
| --- | --- | --- |
| Flow node | idle, active, done, dim, error | fill, outline weight, glow, opacity |
| Flow edge | idle, active, flow, done, error | colour, weight, moving dashes, arrowhead |
| Group | — | dashed tinted outline with a label |
| Stack frame | idle, active, new, dim | outline colour; the top frame is always marked |
| Slot (variable, field, array cell) | idle, new, changed, active, dim | fill and outline |
| Heap object | idle, new, changed, active, garbage, dim | outline; garbage is dashed, rose and faded, labelled "unreachable" |
| Reference | follows its slot | violet arrow, thicker when new or changed |
| Cell | empty, filled, active, new, moved, removed, compare, found, dim | fill, outline, strike-through for removed |
| Pointer | — | labelled marker that slides to its index |
| Bucket and entry | idle, active, dim; entry as cell | index highlight, chain order |
| Lane | new, runnable, running, blocked, waiting, timed-waiting, terminated | tone of the lane and its state pill |
| Metric chip | tone | pops when its value changes |

## Engine pieces

Mapped to the names in the brief:

| Brief | Implementation |
| --- | --- |
| FlowNode, FlowEdge, NetworkFlowVisualizer, JVMVisualizer, GraphVisualizer | `flow` scene and `FlowView` |
| MemoryBlock, StackFrame, HeapObject, ObjectReference, CallStackVisualizer | `memory` scene and `MemoryView` |
| CollectionVisualizer | `cells` and `buckets` scenes; `dynamic-array` and `hash-table` simulators |
| ThreadLane | `lanes` scene; `thread-race` simulator |
| ExecutionTimeline, StepController | `createPlayer`, `StepControls` |
| CodeExecutionPanel | `CodePanel` with line highlight, `OutputPanel` |
| StateInspector | metric chips and captions on the stage |
| TreeVisualizer, BytecodeVisualizer | **not built**; a tree can be drawn as a `flow` scene today |

## Lifecycle and cost

- A player owns at most one timer and is destroyed when its component unmounts.
- Playground playback keeps its pending timers in one list and clears them on a new action and on unmount.
- Scroll reveals share a single `IntersectionObserver`, which stops watching each element after it appears and disconnects on navigation.
- Layout is computed by pure functions from the scene; nothing measures the DOM.
- SVG is used for flow and memory, where arrows need exact geometry; HTML and CSS for cells, buckets and lanes. No canvas: no scene has enough elements to need it (a scene is capped at 24 nodes, 24 cells per row, 32 buckets).
