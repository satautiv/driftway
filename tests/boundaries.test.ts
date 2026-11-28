import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

// Proves the architecture boundary rules in eslint.config.js fire (#11).
// Fixtures are linted as virtual files at the given paths, without type info.
const eslint = new ESLint({
  overrideConfig: [
    {
      ...tseslint.configs.disableTypeChecked,
      languageOptions: { parserOptions: { project: false, projectService: false } },
    },
  ],
});

async function boundaryErrors(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter(
      (m) => m.ruleId === 'import-x/no-restricted-paths' || m.ruleId === 'no-restricted-imports',
    )
    .map((m) => m.message);
}

describe('architecture boundaries', () => {
  it('blocks three.js in the engine', async () => {
    const errors = await boundaryErrors('src/engine/fixture.ts', "import 'three';\n");
    expect(errors).toHaveLength(1);
  });

  it('blocks @capacitor/* and node:* in the engine', async () => {
    const code = "import '@capacitor/core';\nimport 'node:fs';\n";
    expect(await boundaryErrors('src/engine/fixture.ts', code)).toHaveLength(2);
  });

  it('allows zod and relative engine imports in the engine', async () => {
    const code = "import 'zod';\nimport './index';\n";
    expect(await boundaryErrors('src/engine/fixture.ts', code)).toEqual([]);
  });

  it('blocks the engine from importing render, ui, platform or game', async () => {
    const code = ['render', 'ui', 'platform', 'game']
      .map((d) => `import '../${d}/index';`)
      .join('\n');
    expect(await boundaryErrors('src/engine/fixture.ts', code)).toHaveLength(4);
  });

  it('blocks render and ui from importing engine internals', async () => {
    expect(
      await boundaryErrors('src/render/fixture.ts', "import '../engine/index';\n"),
    ).toHaveLength(1);
    expect(await boundaryErrors('src/ui/fixture.ts', "import '../engine/index';\n")).toHaveLength(
      1,
    );
  });

  it('lets render and ui import only src/game/types.ts from game', async () => {
    expect(await boundaryErrors('src/ui/fixture.ts', "import '../game/index';\n")).toHaveLength(1);
    expect(await boundaryErrors('src/ui/fixture.ts', "import '../game/types';\n")).toEqual([]);
  });

  it('blocks gen from browser-side code', async () => {
    const code = "import 'three';\nimport '../../render/index';\n";
    expect(await boundaryErrors('src/gen/cli/fixture.ts', code)).toHaveLength(2);
  });
});
