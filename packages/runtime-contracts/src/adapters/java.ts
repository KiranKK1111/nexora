import { CONTROL_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

const JAVA_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CLASSES_DIR = `${CONTROL_DIR}/classes`;

const MEMORY_MB = 512;
/**
 * Heap is half the container limit. The JVM also needs metaspace, code cache and
 * thread stacks, and the tmpfs workspace is charged to the same limit; a heap equal
 * to the limit would turn a tidy `OutOfMemoryError` into an opaque kernel OOM kill.
 */
const HEAP_MB = Math.floor(MEMORY_MB / 2);

/**
 * Derive the fully-qualified main class from the entry file, assuming directories
 * mirror packages: `Main.java` → `Main`, `com/acme/App.java` → `com.acme.App`.
 * Returns `null` when the path cannot name a Java class.
 */
export function javaMainClass(entry: string): string | null {
  if (!entry.endsWith('.java')) return null;
  const segments = entry.slice(0, -'.java'.length).split('/');
  if (!segments.every((segment) => JAVA_IDENTIFIER.test(segment))) return null;
  return segments.join('.');
}

export const javaAdapter: RuntimeAdapter = {
  id: 'java',
  name: 'Java',
  toolchain: 'OpenJDK (Eclipse Temurin)',
  version: '25',
  image: 'eclipse-temurin:25-jdk-alpine',
  entryFile: 'Main.java',
  programFile(source) {
    const main = source.search(/\bstatic\s+void\s+main\s*\(/);
    if (main < 0) return null;
    // The file is named after the public class; without one, after the class that holds main.
    const declared = [...source.slice(0, main).matchAll(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/g)].at(-1)?.[1];
    const publicClass = /\bpublic\s+(?:(?:final|abstract|strictfp)\s+)*class\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(source)?.[1];
    // main in a class other than the public one cannot be reached by naming the file.
    if (!declared || (publicClass && publicClass !== declared)) return null;
    const pkg = /^\s*package\s+([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\s*;/m.exec(source)?.[1];
    return `${pkg ? `${pkg.replace(/\./g, '/')}/` : ''}${declared}.java`;
  },
  template: [
    'public class Main {',
    '    public static void main(String[] args) {',
    '        System.out.println("Hello, World!");',
    '    }',
    '}',
    '',
  ].join('\n'),

  validate(ctx) {
    if (javaMainClass(ctx.entry) === null) {
      return 'the entry file must be a .java file whose path is a valid class name, e.g. Main.java or com/acme/App.java';
    }
    return null;
  },

  compile(ctx) {
    // Only the entry file is named. `-sourcepath .` lets javac find and compile the classes it
    // actually uses from the other files (by their file names, as in any Java project), so an
    // unrelated file in the workspace — a second program, or one that does not compile — cannot
    // break this run.
    return ['javac', '-encoding', 'UTF-8', '-d', CLASSES_DIR, '-sourcepath', '.', shq(ctx.entry)].join(' ');
  },

  run(ctx) {
    const mainClass = javaMainClass(ctx.entry);
    if (mainClass === null) throw new Error(`"${ctx.entry}" does not name a Java class`);
    return [
      'java',
      // Small, predictable JVM: serial GC and C1 only start fastest and use the
      // least memory, which is what short teaching programs need.
      '-XX:+UseSerialGC',
      `-Xmx${HEAP_MB}m`,
      '-Xss512k',
      '-XX:TieredStopAtLevel=1',
      '-cp',
      CLASSES_DIR,
      shq(mainClass),
    ].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: {
    compileTimeoutMs: 30_000,
    runTimeoutMs: 10_000,
    memoryMb: MEMORY_MB,
    cpus: 1,
    // javac and the JVM each start a few dozen threads; 128 leaves room for a
    // learner's thread-pool exercise while still stopping a fork bomb.
    pids: 128,
    outputBytes: 128 * 1024,
    workspaceMb: 64,
  },
  network: 'none',
  filesystem: 'ephemeral-workspace',
  // Run for real on 2026-12-27 through the Docker runner (Docker 29, Linux
  // containers): Java 25 programs compiled, ran and were limited as designed.
  // Not yet run through the Kubernetes runner.
  verified: true,
};
