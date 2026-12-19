import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const output = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const screenshots = join(import.meta.dirname, 'screenshots');

try {
  if (!existsSync(screenshots)) throw new DossierError('Missing screenshots/ in the repository.');
  mkdirSync(output, { recursive: true });
  cpSync(join(import.meta.dirname, 'game'), join(output, 'game'), { recursive: true });
  cpSync(screenshots, join(output, 'screenshots'), { recursive: true });
  const dossier = buildDossier(output, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(output, 'dossier.json'), dossier);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
