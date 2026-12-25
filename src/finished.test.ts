import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finished, githubSlug } from './finished.ts';
import { addGithubRemote, fakeGh, git, makeCheckout, makeTempWorkspace, pullRequest } from './test-helpers.ts';
import { loadWorkspace } from './workspace.ts';

const PR = 'https://github.com/example/app/pull/';
const ISSUE = 'https://github.com/example/app/issues/';

test('finished needs every branch and GitHub ref to be done, and never guesses', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  await addGithubRemote(await makeCheckout(ws, 'app'));
  await makeCheckout(ws, 'local');
  await addGithubRemote(await makeCheckout(ws, 'elsewhere'), 'https://gitlab.com/example/app.git');
  const workspace = await loadWorkspace({ cwd: ws.root });
  const at = (...paths: string[]) => paths.map((path) => ({ path, branch: 'work' }));
  const branch = (...pulls: ReturnType<typeof pullRequest>[]) => ({ branches: { work: pulls } });
  const merged = branch(pullRequest(1, 'MERGED'));

  const cases: Array<[string, Parameters<typeof finished>[1], Parameters<typeof fakeGh>[0], string, RegExp]> = [
    ['merged into the default branch', { repositories: at('app'), refs: ['CST-12'] }, merged, 'finished', /#1 merged into main/],
    ['a branch with no pull request', { repositories: at('app'), refs: [] }, {}, 'unknown', /no pull request was ever opened/],
    ['a repository without a remote', { repositories: at('local'), refs: [] }, merged, 'unknown', /no remote/],
    ['a remote that is not on GitHub', { repositories: at('elsewhere'), refs: [] }, merged, 'unknown', /not on GitHub/],
    ['a repository that is not here', { repositories: at('missing'), refs: [] }, merged, 'unknown', /not checked out here/],
    ['merged into another branch', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'MERGED', 'epic')), 'unknown', /#1 merged into epic, not main/],
    ['one of several merged into another branch', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'MERGED', 'epic'), pullRequest(2, 'MERGED')), 'unknown', /#1 merged into epic/],
    ['closed without merging', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'CLOSED')), 'unknown', /closed without merging/],
    ['closed, then replaced', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'CLOSED'), pullRequest(2, 'MERGED')), 'finished', /#2 merged/],
    ['reopened after a merge', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'MERGED'), pullRequest(2, 'OPEN')), 'unfinished', /#2 is open/],
    ['a fork branch of the same name', { repositories: at('app'), refs: [] }, branch(pullRequest(1, 'MERGED', 'main', true)), 'unknown', /no pull request was ever opened/],
    ['a second repository without evidence', { repositories: at('app', 'local'), refs: [] }, merged, 'unknown', /#1 merged into main; .*no remote/],
    ['only an open pull request ref', { repositories: [], refs: [`${PR}5`] }, { pulls: [pullRequest(5, 'OPEN')] }, 'unfinished', /#5 is open/],
    ['a merged branch with an open ref', { repositories: at('app'), refs: [`${PR}5`] }, { ...merged, pulls: [pullRequest(5, 'OPEN')] }, 'unfinished', /#5 is open/],
    ['a ref merged into another branch', { repositories: [], refs: [`${PR}5/files`] }, { pulls: [pullRequest(5, 'MERGED', 'epic')] }, 'unknown', /not main/],
    ['a closed issue', { repositories: [], refs: [`${ISSUE}7`] }, { issues: { 7: 'CLOSED' } }, 'finished', /issue #7 is closed/],
    ['an open issue', { repositories: [], refs: [`${ISSUE}7`] }, { issues: { 7: 'OPEN' } }, 'unfinished', /issue #7 is open/],
    ['GitHub failing', { repositories: [], refs: [`${PR}9`] }, {}, 'unknown', /could not be read: GraphQL/],
    ['nothing on GitHub to check', { repositories: [], refs: ['CST-12'] }, {}, 'unknown', /records no branch/],
  ];
  for (const [name, state, github, verdict, reason] of cases) {
    const result = await finished(workspace, state, fakeGh(github));
    assert.equal(result.verdict, verdict, name);
    assert.match(result.evidence.map((item) => item.reason).join('; '), reason, name);
  }
});

test('finished reads merge state from pull requests, so a squash merge counts', async (t) => {
  const ws = await makeTempWorkspace();
  t.after(ws.cleanup);
  const app = await makeCheckout(ws, 'app', 'work');
  await addGithubRemote(app);
  await git(app, 'commit', '-q', '--allow-empty', '-m', 'only on the branch');
  const gh = fakeGh({ branches: { work: [pullRequest(1, 'MERGED')] } });
  const result = await finished(await loadWorkspace({ cwd: ws.root }), { repositories: [{ path: 'app', branch: 'work' }], refs: [] }, gh);
  assert.equal(result.verdict, 'finished');
  assert.deepEqual(gh.calls[0]?.slice(0, 8), ['pr', 'list', '--repo', 'example/app', '--head', 'work', '--state', 'all']);
});

test('GitHub remotes are recognized in every form git accepts', () => {
  for (const url of ['https://github.com/a/b.c.git', 'https://token@github.com/a/b.c', 'git@github.com:a/b.c.git', 'ssh://git@github.com/a/b.c.git']) assert.equal(githubSlug(url), 'a/b.c', url);
  for (const url of ['/tmp/github.com/a/b', 'https://github.com.evil.example/a/b', 'https://gitlab.com/a/b']) assert.equal(githubSlug(url), null, url);
});
