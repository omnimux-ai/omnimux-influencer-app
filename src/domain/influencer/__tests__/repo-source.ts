interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const DECOMPOSED_SOURCE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  'src/domain/influencer/styling.ts': [
    'src/domain/influencer/styling.ts',
    'src/domain/influencer/styling-taxonomy.ts',
    'src/domain/influencer/styling-retouch.ts',
    'src/domain/influencer/styling-presets.ts',
    'src/domain/influencer/styling-studio-sheet-prompt.ts',
    'src/domain/influencer/styling-prompt-compiler.ts',
    'src/domain/influencer/styling-payload.ts',
  ],
  'src/components/identity/StylingWorkbench.tsx': [
    'src/components/identity/StylingWorkbench.tsx',
    'src/components/identity/styling/StylingWorkbenchHelpers.tsx',
    'src/components/identity/styling/styles.ts',
    'src/components/identity/styling/StylingStagePreview.tsx',
    'src/components/identity/styling/StylingRetouchSection.tsx',
    'src/components/identity/styling/StylingOptionRails.tsx',
    'src/components/identity/styling/StylingConfirmSheet.tsx',
  ],
  'src/stores/workbench-store.ts': [
    'src/stores/workbench-store.ts',
    'src/stores/workbench/types.ts',
    'src/stores/workbench/runtime.ts',
    'src/stores/workbench/explore-slice.ts',
    'src/stores/workbench/styling-slice.ts',
    'src/stores/workbench/remake-slice.ts',
    'src/stores/workbench/works-upscale-slice.ts',
  ],
};

function readRawRepoFile(relPath: string): Promise<string> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();
}

/**
 * Reads a repository file, expanding decomposed module entrypoints across their
 * owning split files so static contract assertions continue checking the full
 * module boundary without weakening assertions.
 */
export async function readModuleOrSplitSource(relPath: string): Promise<string> {
  const group = DECOMPOSED_SOURCE_GROUPS[relPath];
  if (!group) {
    return readRawRepoFile(relPath);
  }
  const contents = await Promise.all(group.map((file) => readRawRepoFile(file)));
  return contents.join('\n');
}
