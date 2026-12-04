import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = async (file) => (await fs.readFile(new URL(file, root), 'utf8')).replace(/\r\n?/g, '\n');
const ci = await read('.github/workflows/ci.yml');
const delivery = await read('.github/workflows/delivery.yml');
const review = await read('.github/workflows/review-labels.yml');
const events = (workflow) => workflow.split('\non:\n')[1].split('\npermissions:')[0];
const eventNames = (workflow) => [...events(workflow).matchAll(/^  ([\w_]+):/gm)].map((match) => match[1]);
const list = (value) => value.split(',').map((item) => item.trim());

// These contracts intentionally use the callers' simple, canonical YAML layout.
test('product CI runs on every PR and main push without label or path filtering', async () => {
  assert.match(ci, /^name: CI$/m);
  assert.deepEqual(eventNames(ci), ['pull_request', 'push']);
  assert.match(events(ci), /  pull_request:\n  push:\n    branches: \[main\]/);
  assert.doesNotMatch(events(ci), /paths|types|ignore/);
  assert.doesNotMatch(ci, /continue-on-error:/);
  for (const old of ['landing-checks', 'publication-tests']) {
    await assert.rejects(fs.access(new URL(`.github/workflows/${old}.yml`, root)), { code: 'ENOENT' });
  }
});

test('CI retains landing build, assets, browser, committed output and publication checks', () => {
  const landing = ci.split('\n  landing:\n')[1].split('\n  site-tests:')[0];
  for (const command of ['npm ci', 'npm run build', 'npm test',
    'npx playwright install --with-deps chromium', 'npm run test:browser',
    'node scripts/site.mjs', 'node --test scripts/site.test.mjs',
    'git diff --exit-code -- docs site/landing-output.json']) {
    assert.ok(landing.includes(command), `missing landing check: ${command}`);
  }
  const publication = ci.split('\n  site-tests:\n')[1].split('\n  required:')[0];
  assert.match(publication, /run: node --test scripts\/\*\.test\.mjs/);
  assert.doesNotMatch(landing + publication, /^    if:|continue-on-error:/m);
});

test('CI required always evaluates both jobs and fails for every non-success result', () => {
  const aggregate = ci.split('\n  required:\n')[1];
  assert.match(aggregate, /name: CI required/);
  assert.match(aggregate, /if: \$\{\{ always\(\) \}\}/);
  assert.match(aggregate, /needs: \[landing, site-tests\]/);
  assert.match(aggregate, /LANDING_RESULT: \$\{\{ needs\.landing\.result \}\}/);
  assert.match(aggregate, /PUBLICATION_RESULT: \$\{\{ needs\.site-tests\.result \}\}/);
  const script = aggregate.split('run: |\n')[1].replace(/^          /gm, '');
  for (const landing of ['success', 'failure', 'cancelled', 'skipped', '']) {
    for (const publication of ['success', 'failure', 'cancelled', 'skipped', '']) {
      const result = spawnSync('bash', ['-e', '-c', script], {
        env: { ...process.env, LANDING_RESULT: landing, PUBLICATION_RESULT: publication },
        encoding: 'utf8',
      });
      assert.ifError(result.error);
      assert.notEqual(result.status, null, result.stderr);
      assert.equal(result.status === 0, landing === 'success' && publication === 'success',
        `landing=${landing}, publication=${publication}`);
    }
  }
});

test('shared callers isolate label events and use explicit delivery App credentials', () => {
  assert.deepEqual(eventNames(delivery), ['pull_request_target', 'workflow_dispatch']);
  assert.match(events(delivery), /types: \[opened, synchronize, ready_for_review, converted_to_draft, reopened, edited, closed\]/);
  assert.doesNotMatch(events(delivery), /labeled|unlabeled|check_run|check_suite|status/);
  assert.deepEqual(eventNames(review), ['pull_request_target', 'pull_request_review', 'workflow_run', 'check_run', 'check_suite', 'status']);
  assert.deepEqual(list(review.match(/workflows: \[([^\]]+)\]/)[1]),
    [ci.match(/^name: (.+)$/m)[1], delivery.match(/^name: (.+)$/m)[1]]);
  assert.match(review, /permissions:\n  contents: read\n  pull-requests: read\n  actions: read\n  checks: read\n  statuses: read\n/);
  for (const [workflow, name] of [[delivery, 'delivery'], [review, 'review-labels']]) {
    assert.ok(workflow.includes(`uses: timurproko/MyWorkflows/.github/workflows/${name}.yml@main`));
    assert.match(workflow, /app_id: \$\{\{ vars\.DELIVERY_BOT_APP_ID \}\}/);
    assert.match(workflow, /app_private_key: \$\{\{ secrets\.DELIVERY_BOT_PRIVATE_KEY \}\}/);
    assert.doesNotMatch(workflow, /secrets: inherit|XRB_CORE_READ_/);
  }
});

test('protection declares CI, squash/linear history and both callers with all seven events', async () => {
  assert.deepEqual(JSON.parse(await read('.github/protection.json')), [
    { kind: 'default-branch', checks: ['CI required'], mergeMethods: ['squash'], linearHistory: true },
    {
      kind: 'workflow-events',
      workflows: ['.github/workflows/delivery.yml', '.github/workflows/review-labels.yml'],
      events: ['pull_request_target', 'workflow_dispatch', 'pull_request_review', 'workflow_run', 'check_run', 'check_suite', 'status'],
    },
  ]);
});
