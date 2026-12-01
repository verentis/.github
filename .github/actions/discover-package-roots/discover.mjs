import { glob, readFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const manifestSuffix = /\.(app|application|engine|agent|skill|tool|bundle|theme)\.yaml$/;

async function candidates(directory, prefix = '') {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory() && !['.git', 'node_modules'].includes(entry.name)) {
      found.push(...await candidates(join(directory, entry.name), `${path}/`));
    } else if (entry.isFile() && manifestSuffix.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

export async function discover(root) {
  const manifests = (await candidates(root)).sort();
  const agents = manifests.filter(path => path.endsWith('.agent.yaml'));
  const bundled = new Set();
  // An Application, or an Agent package (its record agent), may carry more agents as payload.
  for (const app of manifests.filter(path => /\.(application|app|agent)\.yaml$/.test(path))) {
    const directory = dirname(join(root, app));
    const prefix = app.slice(0, app.lastIndexOf('/') + 1);
    if (!agents.some(path => path !== app && path.startsWith(prefix))) continue;
    const manifest = parse(await readFile(join(root, app), 'utf8'));
    if (app.endsWith('.agent.yaml') && manifest?.kind !== 'Agent') continue;
    const patterns = manifest.packaging?.files ?? (manifest.spec?.install ?? [])
      .map(rule => rule?.from).filter(from => typeof from === 'string' && from && !from.startsWith('/'));
    for (const pattern of patterns) {
      if (isAbsolute(pattern) || pattern.split(/[\\/]/).includes('..')) {
        throw new Error(`Invalid payload path in ${app}: ${pattern}`);
      }
      for await (const entry of glob(pattern, { cwd: directory, exclude: manifest.packaging?.exclude ?? [] })) {
        const path = relative(root, join(directory, entry)).split(sep).join('/');
        if (entry.endsWith('.agent.yaml') && path !== app) bundled.add(path);
      }
    }
  }
  return manifests.filter(path => !bundled.has(path));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await discover(resolve(process.argv[2] ?? '.'))));
}