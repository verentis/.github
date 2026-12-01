import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { discover } from './discover.mjs';

test('discovers the owning Application once, without hiding independent agents', async (context) => {
  const root = mkdtempSync(join(tmpdir(), 'package-roots-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  function manifest(path, data) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  }
  manifest('app/suite.application.yaml', {
    kind: 'Application', packaging: {
      files: ['orchestrator.agent.yaml', 'workers/*.agent.yaml'], exclude: ['workers/excluded.agent.yaml'],
    },
  });
  manifest('install/default.app.yaml', { kind: 'Application', spec: { install: [{ from: 'local.agent.yaml' }] } });
  for (const path of ['app/orchestrator', 'app/workers/site', 'app/workers/excluded', 'app/standalone', 'other/site', 'install/local']) {
    manifest(`${path}.agent.yaml`, { kind: 'Agent' });
  }
  manifest('app/other.tool.yaml', { kind: 'Tool' });
  manifest('node_modules/sample.agent.yaml', { kind: 'Agent' });
  assert.deepEqual(await discover(root), [
    'app/other.tool.yaml', 'app/standalone.agent.yaml', 'app/suite.application.yaml', 'app/workers/excluded.agent.yaml',
    'install/default.app.yaml', 'other/site.agent.yaml',
  ]);
});
test('treats agents an Agent package carries as its payload, not as packages', async (context) => {
  const root = mkdtempSync(join(tmpdir(), 'package-roots-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  function manifest(path, data) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  }
  manifest('suite/suite.agent.yaml', { kind: 'Agent', packaging: { files: ['*.agent.yaml', 'generated/agents/*.agent.yaml'] } });
  manifest('suite/generated/agents/site.agent.yaml', { kind: 'Agent', spec: { chat: { contact: false } } });
  manifest('suite/standalone/other.agent.yaml', { kind: 'Agent' });
  manifest('lone/lone.agent.yaml', { kind: 'Agent' });
  assert.deepEqual(await discover(root), ['lone/lone.agent.yaml', 'suite/standalone/other.agent.yaml', 'suite/suite.agent.yaml']);
});
