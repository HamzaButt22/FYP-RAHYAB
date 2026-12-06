// Copies design/game/frameworks/streams.json into the app (src/library/streams.json), so the stream library
// works offline (FR-65); careers.json (src/library) for the career pages (FR-61); scoring.json (src/results)
// for the provisional result (FR-49); and work_values.json (src/game) for the value moments (FR-92).
// Run `pnpm streams` after any of them changes; library, scorer and values tests fail until you do.

import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const frameworks = join(here, '..', '..', '..', 'design', 'game', 'frameworks');
for (const [name, folder] of [['streams.json', 'library'], ['careers.json', 'library'], ['scoring.json', 'results'], ['work_values.json', 'game']]) {
  const target = join(here, '..', 'src', folder, name);
  copyFileSync(join(frameworks, name), target);
  console.log(`copied ${name} -> ${target}`);
}
