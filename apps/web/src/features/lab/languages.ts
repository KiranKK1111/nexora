/**
 * The languages a file in the lab can be written in. Adding one is adding an
 * entry here: its extension, its badge, and the starter a new file gets. If a
 * sandbox runtime with the same id as `runtime` is running, its files can be
 * run; if not, the lab says so instead of offering a button that would fail.
 */
export interface LabLanguage {
  id: string;
  name: string;
  /** Extension of its source files, without the dot. */
  ext: string;
  /** Other extensions that belong to the same program and are sent along when it runs (headers, for example). */
  with?: string[];
  /** Name of the first file of this language, without the extension. */
  base: string;
  /** Id of the sandbox runtime that runs it. */
  runtime?: string;
  /** Its badge: two or three characters on the language's own colour. */
  mark: string;
  color: string;
  ink: string;
  /** What a new file starts with. `base` is the file's name without its extension. */
  starter: (base: string) => string;
  /**
   * What renaming the file does to its contents, for languages where the file's name is part of the
   * program. `from` and `to` are the names without the extension. Absent: nothing changes.
   */
  rename?: (content: string, from: string, to: string) => string;
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
/**
 * In Java a public type lives in a file of the same name, so renaming the file renames the type —
 * its declaration and every use of it in that file. Only when the file really declares a type
 * called `from`, and `to` is a name a type can have; otherwise the code is left as it is.
 */
function renameJavaType(content: string, from: string, to: string): string {
  if (!IDENTIFIER.test(from) || !IDENTIFIER.test(to) || from === to) return content;
  if (!new RegExp(`\\b(?:class|interface|enum|record)\\s+${from}\\b`).test(content)) return content;
  return content.replace(new RegExp(`\\b${from}\\b`, 'g'), to);
}

export const LANGUAGES: LabLanguage[] = [
  { id: 'javascript', name: 'JavaScript', ext: 'js', base: 'main', runtime: 'javascript', mark: 'JS', color: '#f7df1e', ink: '#1c1c1c', starter: () => 'console.log("Hello, World!");\n' },
  { id: 'typescript', name: 'TypeScript', ext: 'ts', base: 'main', runtime: 'typescript', mark: 'TS', color: '#3178c6', ink: '#ffffff', starter: () => 'const who: string = "World";\nconsole.log(`Hello, ${who}!`);\n' },
  { id: 'python', name: 'Python', ext: 'py', base: 'main', runtime: 'python', mark: 'Py', color: '#3776ab', ink: '#ffe873', starter: () => 'print("Hello, World!")\n' },
  { id: 'java', name: 'Java', ext: 'java', base: 'Main', runtime: 'java', mark: 'Jv', color: '#e76f00', ink: '#ffffff', starter: (base) => `public class ${base} {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n`, rename: renameJavaType },
  { id: 'c', name: 'C', ext: 'c', with: ['h'], base: 'main', runtime: 'c', mark: 'C', color: '#5c6bc0', ink: '#ffffff', starter: () => '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, World!\\n");\n    return 0;\n}\n' },
  { id: 'cpp', name: 'C++', ext: 'cpp', with: ['h', 'hpp', 'cc', 'cxx'], base: 'main', runtime: 'cpp', mark: 'C++', color: '#00599c', ink: '#ffffff', starter: () => '#include <iostream>\n\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}\n' },
  { id: 'rust', name: 'Rust', ext: 'rs', base: 'main', runtime: 'rust', mark: 'Rs', color: '#dea584', ink: '#2b1608', starter: () => 'fn main() {\n    println!("Hello, World!");\n}\n' },
  { id: 'ruby', name: 'Ruby', ext: 'rb', base: 'main', runtime: 'ruby', mark: 'Rb', color: '#cc342d', ink: '#ffffff', starter: () => 'puts "Hello, World!"\n' },
  { id: 'php', name: 'PHP', ext: 'php', base: 'main', runtime: 'php', mark: 'php', color: '#777bb4', ink: '#ffffff', starter: () => '<?php\n\necho "Hello, World!\\n";\n' },
  { id: 'bash', name: 'Shell script', ext: 'sh', base: 'main', runtime: 'bash', mark: 'sh', color: '#4eaa25', ink: '#0b1f04', starter: () => '#!/usr/bin/env bash\n\necho "Hello, World!"\n' },
  { id: 'go', name: 'Go', ext: 'go', base: 'main', runtime: 'go', mark: 'Go', color: '#00add8', ink: '#04222b', starter: () => 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello, World!")\n}\n' },
  { id: 'kotlin', name: 'Kotlin', ext: 'kt', base: 'main', runtime: 'kotlin', mark: 'Kt', color: '#7f52ff', ink: '#ffffff', starter: () => 'fun main() {\n    println("Hello, World!")\n}\n' },
  { id: 'csharp', name: 'C#', ext: 'cs', base: 'Program', runtime: 'csharp', mark: 'C#', color: '#68217a', ink: '#ffffff', starter: () => 'using System;\n\nclass Program\n{\n    static void Main()\n    {\n        Console.WriteLine("Hello, World!");\n    }\n}\n' },
  { id: 'swift', name: 'Swift', ext: 'swift', base: 'main', runtime: 'swift', mark: 'Sw', color: '#f05138', ink: '#ffffff', starter: () => 'print("Hello, World!")\n' },
  { id: 'dart', name: 'Dart', ext: 'dart', base: 'main', runtime: 'dart', mark: 'Dt', color: '#0175c2', ink: '#ffffff', starter: () => "void main() {\n  print('Hello, World!');\n}\n" },
];

export const extensionOf = (path: string) => (path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : '');

/** The language a file is written in, by its extension. */
export function languageOf(path: string): LabLanguage | undefined {
  const ext = extensionOf(path);
  return LANGUAGES.find((l) => l.ext === ext);
}

/** Whether `path` is part of a program written in `language`: its own sources and anything they include. */
export const belongsTo = (language: LabLanguage, path: string) => [language.ext, ...(language.with ?? [])].includes(extensionOf(path));

/** A name for a new file of this language that no existing file has: `main.py`, then `main2.py`. */
export function freshName(language: LabLanguage, taken: readonly string[]): { path: string; base: string } {
  for (let n = 1; ; n++) {
    const base = n === 1 ? language.base : `${language.base}${n}`;
    const path = `${base}.${language.ext}`;
    if (!taken.includes(path)) return { path, base };
  }
}

/** A file's name without its folder and extension: `src/Main.java` → `Main`. */
export const baseOf = (path: string) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
};
