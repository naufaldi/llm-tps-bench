# Phase 0 — Scaffold (Tasks 1–3, ~1–2h)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Initialize a Bun + TypeScript (strict) project with ESLint, working scripts, and a skeleton CLI that prints `--version` and `help`.

---

## Task 1: Initialize Bun project

**Files:**
- Create: `package.json`
- Delete: any `src/index.ts` or `test/index.test.ts` from `bun init`
- Create dirs: `src`, `test`, `fixtures`

- [ ] **Step 1: Run `bun init -y` and clean up**

```bash
cd llm-tps-bench
bun init -y
rm -f src/index.ts test/index.test.ts README.md
mkdir -p src test fixtures
```

Expected: `package.json` exists; `src/index.ts` and `test/index.test.ts` removed.

- [ ] **Step 2: Replace `package.json` with the project config**

```json
{
  "name": "llm-tps",
  "version": "0.1.0",
  "type": "module",
  "bin": { "llm-tps": "./src/main.ts" },
  "scripts": {
    "dev": "bun run src/main.ts",
    "build": "bun build src/main.ts --target=bun --outfile=dist/llm-tps",
    "lint": "eslint src test",
    "typecheck": "tsc --noEmit",
    "test": "bun test",
    "test:watch": "bun test --watch"
  },
  "devDependencies": {
    "@eslint/js": "^9.0.0",
    "@types/bun": "latest",
    "eslint": "^9.0.0",
    "typescript": "^5.5.0",
    "typescript-eslint": "^8.0.0"
  }
}
```

- [ ] **Step 3: Install dependencies**

```bash
bun install
```

Expected: `bun.lock` and `node_modules/` created.

- [ ] **Step 4: Commit**

```bash
git add package.json bun.lock
git commit -m "chore: initialize bun project with strict typescript"
```

---

## Task 2: TypeScript strict + ESLint

**Files:**
- Create: `tsconfig.json`
- Create: `eslint.config.js`

- [ ] **Step 1: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ESNext"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "types": ["bun"]
  },
  "include": ["src/**/*", "test/**/*"]
}
```

- [ ] **Step 2: Write `eslint.config.js`**

```javascript
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'off',
    },
  },
  { ignores: ['dist/**', 'node_modules/**', 'legacy/**'] },
);
```

- [ ] **Step 3: Verify `tsc` and `eslint` are clean**

```bash
bun run typecheck
bun run lint
```

Expected: both exit 0.

- [ ] **Step 4: Commit**

```bash
git add tsconfig.json eslint.config.js
git commit -m "chore: enable strict typescript and eslint"
```

---

## Task 3: Skeleton main.ts

**Files:**
- Create: `src/main.ts`

- [ ] **Step 1: Write `src/main.ts`**

```typescript
#!/usr/bin/env bun
const VERSION = '0.1.0';

function main(argv: string[]): void {
  const cmd = argv[0];

  if (cmd === '--version' || cmd === '-v') {
    console.log(`llm-tps ${VERSION}`);
    return;
  }

  if (cmd === 'help' || cmd === '--help' || cmd === '-h' || cmd === undefined) {
    printHelp();
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

function printHelp(): void {
  console.log(`llm-tps ${VERSION}

Usage: llm-tps <command> [options]

Commands:
  bench     Run the benchmark suite
  history   Show past benchmark runs
  help      Show this help

Run "llm-tps help <command>" for command-specific help.`);
}

main(process.argv.slice(2));
```

- [ ] **Step 2: Verify `--version`**

```bash
bun run dev -- --version
```

Expected: `llm-tps 0.1.0`

- [ ] **Step 3: Verify `help`**

```bash
bun run dev help
```

Expected: prints help block, exits 0.

- [ ] **Step 4: Verify unknown command exits 1**

```bash
bun run dev foo
```

Expected: prints "Unknown command: foo", help, exit 1.

- [ ] **Step 5: Commit**

```bash
git add src/main.ts
git commit -m "feat: add CLI skeleton with help and version"
```

---

## End of Phase 0

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-1-core-runner.md](phase-1-core-runner.md).
