import { expect, test, type Browser, type Page } from '@playwright/test';

const baseURL = process.env.GQ_E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const screenshotDir = process.env.GQ_E2E_SCREENSHOT_DIR ?? 'progress';

test.use({
  launchOptions: { channel: 'msedge' },
  screenshot: 'only-on-failure',
  trace: 'retain-on-failure',
});

test.setTimeout(120_000);

async function openIdentity(browser: Browser, identity: 'host' | 'member'): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(({ identity, token }) => {
    sessionStorage.setItem('gongqi.dev.identity', identity);
    sessionStorage.setItem('gongqi.dev.token', token);
  }, {
    identity,
    token: identity === 'host'
      ? 'gq-dev-host-7c2fbfa7f7a24b3d'
      : 'gq-dev-member-03baf8b299b6418c',
  });
  const page = await context.newPage();
  page.on('dialog', dialog => void dialog.accept());
  page.on('pageerror', error => console.error(`BROWSER_PAGE_ERROR(${identity})`, error));
  page.on('console', message => {
    if (message.type() === 'error') console.error(`BROWSER_CONSOLE_ERROR(${identity})`, message.text());
  });
  return page;
}

async function createRoom(page: Page, title: string): Promise<string> {
  await page.goto(baseURL);
  await page.getByRole('button', { name: '创建房间', exact: true }).click();
  await page.getByLabel('要决定什么').fill(title);
  await page.getByLabel('希望达成什么').fill('验证两个独立身份的真实页面闭环');
  await page.getByRole('button', { name: '创建并生成邀请' }).click();
  await expect(page).toHaveURL(/\/rooms\//);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return page.url();
}

async function joinRoom(member: Page, inviteLink: string, roomUrl: string): Promise<void> {
  await member.goto(inviteLink);
  await expect(member.getByLabel('邀请 token')).toHaveValue(/.{32,}/);
  await member.getByRole('button', { name: '加入房间' }).click();
  await expect(member).toHaveURL(roomUrl);
  await expect(member.getByText('2 位成员')).toBeVisible();
}

async function reloadAndExpect(page: Page, text: string): Promise<void> {
  await page.reload();
  await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
}

function evaluationCard(page: Page, title: string) {
  return page.locator('article.evaluation-card').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

function revealedCard(page: Page, title: string) {
  return page.locator('article.revealed-card').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

async function openSingleCandidateEvaluation(host: Page, member: Page, title: string): Promise<void> {
  const roomUrl = await createRoom(host, title);
  const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
  await joinRoom(member, inviteLink, roomUrl);
  await expect(host.getByText('2 位成员')).toBeVisible();

  await host.getByLabel('我的方案或想法').fill('公开输入：核对结束票与延期流程');
  await host.getByRole('button', { name: '提交我的输入' }).click();
  await expect(host.locator('article.own-idea')).toContainText('公开输入：核对结束票与延期流程');
  await member.getByLabel('我的方案或想法').fill('公开输入：保留独立评价时间');
  await member.getByRole('button', { name: '提交我的输入' }).click();
  await expect(member.locator('article.own-idea')).toContainText('公开输入：保留独立评价时间');
  await expect(host.getByText('已提交').locator('..').getByText('2')).toBeVisible();
  await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
  await expect(member.getByText('候选核对中')).toBeVisible();

  await host.getByLabel('候选标题').fill('共同候选');
  await host.getByLabel('具体安排', { exact: true }).fill('用于验证结束票、撤票和截止延期的完整候选内容。');
  await host.getByRole('button', { name: '创建候选' }).click();
  await expect(member.getByRole('heading', { name: '共同候选', exact: true })).toBeVisible();
  await host.getByRole('button', { name: '开始独立评价' }).click();
  await expect(host.getByText('独立评价中', { exact: true })).toBeVisible();
  await expect(member.getByText('独立评价中', { exact: true })).toBeVisible();
}

async function openTwoCandidateDiscussion(host: Page, member: Page, title: string): Promise<void> {
  const roomUrl = await createRoom(host, title);
  const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
  await joinRoom(member, inviteLink, roomUrl);
  await expect(host.getByText('2 位成员')).toBeVisible();

  await host.getByLabel('我的方案或想法').fill('公开输入：形成两个可比较方案');
  await host.getByRole('button', { name: '提交我的输入' }).click();
  await member.getByLabel('我的方案或想法').fill('公开输入：修订后只重评变化方案');
  await member.getByRole('button', { name: '提交我的输入' }).click();
  await expect(host.getByText('已提交').locator('..').getByText('2')).toBeVisible();
  await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
  await expect(member.getByText('候选核对中')).toBeVisible();

  await host.getByLabel('候选标题').fill('方案 A');
  await host.getByLabel('具体安排', { exact: true }).fill('方案 A 首轮内容，后续保持不变并沿用评价。');
  await host.getByRole('button', { name: '创建候选' }).click();
  await expect(member.getByRole('heading', { name: '方案 A', exact: true })).toBeVisible();
  await host.getByLabel('候选标题').fill('方案 B');
  await host.getByLabel('具体安排', { exact: true }).fill('方案 B 首轮内容，后续将生成第二版本。');
  await host.getByRole('button', { name: '创建候选' }).click();
  await expect(member.getByRole('heading', { name: '方案 B', exact: true })).toBeVisible();
  await host.getByRole('button', { name: '开始独立评价' }).click();
  await expect(member.getByText('独立评价中', { exact: true })).toBeVisible();

  for (const page of [host, member]) {
    for (const candidateTitle of ['方案 A', '方案 B']) {
      const card = evaluationCard(page, candidateTitle);
      await card.getByLabel('支持', { exact: true }).check();
      await card.getByLabel('理由（可选，结束后公开）').fill(`${candidateTitle} 首轮已揭示理由`);
      await card.getByRole('button', { name: '保存评价' }).click();
      await expect(card.getByText('已保存', { exact: true })).toBeVisible();
    }
  }
  await expect(host.getByText('已完成全部', { exact: true }).locator('..').getByText('2', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: '结束评价并统一揭示' }).click();
  await expect(host.getByText('共同讨论中', { exact: true })).toBeVisible();
  await expect(member.getByText('共同讨论中', { exact: true })).toBeVisible();
}

test('双独立上下文：建房/邀请/加入、公开与私密隔离、候选撤回和刷新恢复', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const title = `双身份公开私密 ${Date.now()}`;

  try {
    const roomUrl = await createRoom(host, title);
    const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
    await joinRoom(member, inviteLink, roomUrl);
    await expect(host.getByText('2 位成员')).toBeVisible();

    await host.getByLabel('我的方案或想法').fill('公开输入：选择近郊两天一夜');
    await host.getByRole('button', { name: '提交我的输入' }).click();
    await expect(host.locator('article.own-idea')).toContainText('公开输入：选择近郊两天一夜');
    await expect(host.locator('.camelot-sealed-card.newly-sealed')).toBeVisible();
    await expect(member.getByText('公开输入：选择近郊两天一夜', { exact: true })).toHaveCount(0);
    await member.getByLabel('我的方案或想法').fill('私密输入：只保留给自己核对');
    await member.getByLabel('始终仅自己可见').check();
    await member.getByRole('button', { name: '提交我的输入' }).click();
    await expect(member.locator('article.own-idea')).toContainText('私密输入：只保留给自己核对');

    await host.reload();
    await expect(host.getByText('已提交').locator('..').getByText('2')).toBeVisible();
    await expect(host.locator('.camelot-sealed-card')).toBeVisible();
    await expect(host.locator('.newly-sealed')).toHaveCount(0);
    await expect(host.locator('article.own-idea')).toContainText('公开输入：选择近郊两天一夜');
    await expect(host.getByText('私密输入：只保留给自己核对')).toHaveCount(0);
    await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
    await expect(host.getByText('候选核对中')).toBeVisible();
    await expect(member.getByText('候选核对中')).toBeVisible();
    await expect(host.locator('.camelot-reveal-card')).toContainText('公开输入：选择近郊两天一夜');
    await expect(member.locator('.camelot-reveal-card')).toContainText('公开输入：选择近郊两天一夜');
    await expect(host.getByText('私密输入：只保留给自己核对')).toHaveCount(0);
    await expect(member.locator('details.own-idea')).toContainText('私密输入：只保留给自己核对');

    await member.getByLabel('候选标题').fill('成员创建的候选');
    await member.getByLabel('具体安排', { exact: true }).fill('周六出发，周日返回，保留共同讨论空间');
    await member.getByRole('button', { name: '创建候选' }).click();
    await expect(member.getByRole('heading', { name: '成员创建的候选' })).toBeVisible();
    await expect(host.getByRole('heading', { name: '成员创建的候选' })).toBeVisible();
    await expect(member.getByRole('button', { name: '撤回候选' })).toBeVisible();
    await expect(host.getByRole('button', { name: '撤回候选' })).toBeVisible();
    await host.getByRole('button', { name: '撤回候选' }).click();
    await expect(host.getByText('已撤回', { exact: true })).toBeVisible();
    await expect(member.getByText('已撤回', { exact: true })).toBeVisible();

    await reloadAndExpect(host, '成员创建的候选');
    await reloadAndExpect(member, '已撤回');
    await host.screenshot({ path: `${screenshotDir}/web-dual-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-dual-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：未提交草稿刷新恢复、显式跳过与结束收集', async ({ browser }) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const title = `双身份跳过 ${Date.now()}`;

  try {
    const roomUrl = await createRoom(host, title);
    const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
    await joinRoom(member, inviteLink, roomUrl);
    await expect(host.getByText('2 位成员')).toBeVisible();

    await member.getByLabel('我的方案或想法').fill('这条未提交草稿必须在刷新后保留');
    await member.reload();
    await expect(member.getByLabel('我的方案或想法')).toHaveValue('这条未提交草稿必须在刷新后保留');
    await member.getByLabel('我的方案或想法').fill('');
    await member.getByRole('button', { name: '本阶段跳过' }).click();
    await expect(member.locator('article.own-idea').getByText('已跳过', { exact: true })).toBeVisible();
    await host.getByLabel('我的方案或想法').fill('公开输入：用于跳过流程候选');
    await host.getByRole('button', { name: '提交我的输入' }).click();
    await expect(host.locator('article.own-idea')).toContainText('公开输入：用于跳过流程候选');
    await expect(host.getByText('已跳过').locator('..').getByText('1')).toBeVisible();
    await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
    await expect(host.getByText('候选核对中')).toBeVisible();
    await expect(member.getByText('候选核对中')).toBeVisible();
    await expect(member.locator('article.own-idea').getByText('已跳过', { exact: true })).toBeVisible();
    await reloadAndExpect(member, '候选核对中');
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：评价草稿恢复、盲评隔离、显式跳过与统一揭示', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const title = `双身份独立评价 ${Date.now()}`;
  const hostReason = '房主理由：近郊安排更从容';
  const memberReason = '成员理由：希望保留城市活动';

  try {
    const roomUrl = await createRoom(host, title);
    const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
    await joinRoom(member, inviteLink, roomUrl);
    await expect(host.getByText('2 位成员')).toBeVisible();

    await host.getByLabel('我的方案或想法').fill('公开输入：比较近郊与城市安排');
    await host.getByRole('button', { name: '提交我的输入' }).click();
    await expect(host.locator('article.own-idea')).toContainText('公开输入：比较近郊与城市安排');
    await member.getByLabel('我的方案或想法').fill('公开输入：希望控制路程并保留共同时间');
    await member.getByRole('button', { name: '提交我的输入' }).click();
    await expect(member.locator('article.own-idea')).toContainText('公开输入：希望控制路程并保留共同时间');
    await expect(host.getByText('已提交').locator('..').getByText('2')).toBeVisible();
    await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
    await expect(member.getByText('候选核对中')).toBeVisible();

    await host.getByLabel('候选标题').fill('近郊两天一夜');
    await host.getByLabel('具体安排', { exact: true }).fill('周六上午出发，周日下午返回，住宿和交通共同核对。');
    await host.getByRole('button', { name: '创建候选' }).click();
    await expect(member.getByRole('heading', { name: '近郊两天一夜', exact: true })).toBeVisible();
    await member.getByLabel('候选标题').fill('城市文化一日游');
    await member.getByLabel('具体安排', { exact: true }).fill('上午博物馆，下午共同散步，晚餐后返回。');
    await member.getByRole('button', { name: '创建候选' }).click();
    await expect(host.getByRole('heading', { name: '城市文化一日游', exact: true })).toBeVisible();

    await host.getByRole('button', { name: '开始独立评价' }).click();
    await expect(host.getByText('独立评价中', { exact: true })).toBeVisible();
    await expect(member.getByText('独立评价中', { exact: true })).toBeVisible();

    const memberA = evaluationCard(member, '近郊两天一夜');
    await memberA.getByLabel('反对', { exact: true }).check();
    await memberA.getByLabel('评分（1—5，可选）').selectOption('2');
    await memberA.getByLabel('理由（可选，结束后公开）').fill(memberReason);
    await member.reload();
    await expect(evaluationCard(member, '近郊两天一夜').getByLabel('反对', { exact: true })).toBeChecked();
    await expect(evaluationCard(member, '近郊两天一夜').getByLabel('评分（1—5，可选）')).toHaveValue('2');
    await expect(evaluationCard(member, '近郊两天一夜').getByLabel('理由（可选，结束后公开）')).toHaveValue(memberReason);
    await evaluationCard(member, '近郊两天一夜').getByRole('button', { name: '保存评价' }).click();
    await expect(evaluationCard(member, '近郊两天一夜').getByText('已保存', { exact: true })).toBeVisible();

    const hostA = evaluationCard(host, '近郊两天一夜');
    await hostA.getByLabel('支持', { exact: true }).check();
    await hostA.getByLabel('评分（1—5，可选）').selectOption('5');
    await hostA.getByLabel('理由（可选，结束后公开）').fill(hostReason);
    await hostA.getByRole('button', { name: '保存评价' }).click();
    await expect(evaluationCard(host, '近郊两天一夜').getByText('已保存', { exact: true })).toBeVisible();

    const hostB = evaluationCard(host, '城市文化一日游');
    await hostB.getByLabel('中立', { exact: true }).check();
    await hostB.getByLabel('评分（1—5，可选）').selectOption('4');
    await hostB.getByLabel('理由（可选，结束后公开）').fill('房主理由：城市方案可作为备选');
    await hostB.getByRole('button', { name: '保存评价' }).click();
    await expect(evaluationCard(host, '城市文化一日游').getByText('已保存', { exact: true })).toBeVisible();
    await evaluationCard(member, '城市文化一日游').getByRole('button', { name: '明确跳过' }).click();
    await expect(evaluationCard(member, '城市文化一日游').getByText('已跳过', { exact: true })).toBeVisible();

    await expect(host.getByText(memberReason, { exact: true })).toHaveCount(0);
    await expect(member.getByText(hostReason, { exact: true })).toHaveCount(0);
    await expect(host.getByText('已完成全部', { exact: true }).locator('..').getByText('2', { exact: true })).toBeVisible();

    const closeDialogs: string[] = [];
    host.on('dialog', dialog => closeDialogs.push(dialog.message()));
    await host.getByRole('button', { name: '结束评价并统一揭示' }).click();
    await expect.poll(() => closeDialogs.at(-1)).toContain('还有 0 人未完成全部候选评价');
    await expect(host.getByText('共同讨论中', { exact: true })).toBeVisible();
    await expect(member.getByText('共同讨论中', { exact: true })).toBeVisible();

    for (const page of [host, member]) {
      const revealedA = revealedCard(page, '近郊两天一夜');
      const distributionA = revealedA.getByLabel('近郊两天一夜评价分布');
      await expect(distributionA.getByText('支持', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(distributionA.getByText('反对', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(distributionA.getByText('跳过', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
      await expect(revealedA).toContainText('平均评分 3.5 / 5 · 2 人评分');
      await expect(revealedA).toContainText(hostReason);
      await expect(revealedA).toContainText(memberReason);

      const revealedB = revealedCard(page, '城市文化一日游');
      const distributionB = revealedB.getByLabel('城市文化一日游评价分布');
      await expect(distributionB.getByText('中立', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(distributionB.getByText('跳过', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(distributionB.getByText('未提交', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
      await expect(revealedB).toContainText('平均评分 4.0 / 5 · 1 人评分');
      await expect(revealedB).toContainText('房主理由：城市方案可作为备选');
    }

    await reloadAndExpect(host, '现在查看同一批评价');
    await reloadAndExpect(member, memberReason);
    await host.screenshot({ path: `${screenshotDir}/web-evaluation-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-evaluation-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：结束票一人一票、本人撤票与多数统一揭示', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');

  try {
    await openSingleCandidateEvaluation(host, member, `双身份结束票 ${Date.now()}`);
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');
    await expect(member.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');

    await host.getByRole('button', { name: '投票结束本轮', exact: true }).click();
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('1 / 2 票');
    await expect(member.getByLabel('结束票进度', { exact: true })).toHaveText('1 / 2 票');
    await expect(host.getByRole('button', { name: '撤回我的结束票', exact: true })).toBeVisible();
    await expect(member.getByRole('button', { name: '投票结束本轮', exact: true })).toBeVisible();
    await expect(host.getByText('共同讨论中', { exact: true })).toHaveCount(0);

    await host.getByRole('button', { name: '撤回我的结束票', exact: true }).click();
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');
    await expect(member.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');
    await expect(host.getByRole('button', { name: '投票结束本轮', exact: true })).toBeVisible();

    await member.getByRole('button', { name: '投票结束本轮', exact: true }).click();
    await expect(member.getByLabel('结束票进度', { exact: true })).toHaveText('1 / 2 票');
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('1 / 2 票');
    await host.getByRole('button', { name: '投票结束本轮', exact: true }).click();

    await expect(host.getByText('共同讨论中', { exact: true })).toBeVisible();
    await expect(member.getByText('共同讨论中', { exact: true })).toBeVisible();
    await expect(host.getByRole('button', { name: '投票结束本轮', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '投票结束本轮', exact: true })).toHaveCount(0);
    await reloadAndExpect(host, '现在查看同一批评价');
    await reloadAndExpect(member, '共同候选');
    await host.screenshot({ path: `${screenshotDir}/web-round-close-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-round-close-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：截止设置后禁止新结束票、允许撤票并严格延长', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const firstReason = '首次设置：保留完整独立评价时间';
  const secondReason = '严格延长：还需核对一个候选细节';

  try {
    await openSingleCandidateEvaluation(host, member, `双身份截止延期 ${Date.now()}`);
    await member.getByRole('button', { name: '投票结束本轮', exact: true }).click();
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('1 / 2 票');

    await host.getByRole('button', { name: '30 分钟后', exact: true }).click();
    const firstValue = await host.getByLabel('评价截止时间', { exact: true }).inputValue();
    expect(Date.parse(firstValue)).toBeGreaterThan(Date.now());
    await host.getByLabel('设置或延长原因').fill(firstReason);
    await host.getByRole('button', { name: '设置截止时间', exact: true }).click();
    await expect(host.getByLabel('当前截止时间', { exact: true })).toBeVisible();
    await expect(member.getByLabel('当前截止时间', { exact: true })).toBeVisible();
    expect(Date.parse(await host.getByLabel('当前截止时间', { exact: true }).getAttribute('dateTime') ?? ''))
      .toBe(Date.parse(firstValue));
    await expect(host.getByRole('button', { name: '投票结束本轮', exact: true })).toHaveCount(0);
    await expect(member.getByText(firstReason, { exact: false })).toBeVisible();

    await member.getByRole('button', { name: '撤回我的结束票', exact: true }).click();
    await expect(member.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');
    await expect(host.getByLabel('结束票进度', { exact: true })).toHaveText('0 / 2 票');
    await expect(member.getByRole('button', { name: '投票结束本轮', exact: true })).toHaveCount(0);

    await host.getByRole('button', { name: '延长 60 分钟', exact: true }).click();
    const secondValue = await host.getByLabel('评价截止时间', { exact: true }).inputValue();
    expect(Date.parse(secondValue) - Date.parse(firstValue)).toBe(3600_000);
    await host.getByLabel('设置或延长原因').fill(secondReason);
    await host.getByRole('button', { name: '延长截止时间', exact: true }).click();
    await expect.poll(async () => Date.parse(
      await member.getByLabel('当前截止时间', { exact: true }).getAttribute('dateTime') ?? '',
    )).toBe(Date.parse(secondValue));
    await expect(member.getByText(secondReason, { exact: false })).toBeVisible();
    await expect(member.getByText(firstReason, { exact: false })).toHaveCount(0);
    await expect(member.getByText('独立评价中', { exact: true })).toBeVisible();
    await reloadAndExpect(host, secondReason);
    await reloadAndExpect(member, secondReason);
    await host.screenshot({ path: `${screenshotDir}/web-round-deadline-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-round-deadline-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：评论本机与服务端草稿恢复、盲评隔离、显式公开与私密发布', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const publicDraft = '盲评草稿：揭示后仍需本人显式发布';
  const privateComment = '私密评论：发布后仍只保留给本人';

  try {
    await openSingleCandidateEvaluation(host, member, `双身份讨论评论 ${Date.now()}`);

    await host.getByLabel('我的评论', { exact: true }).fill(publicDraft);
    await host.reload();
    await expect(host.getByLabel('我的评论', { exact: true })).toHaveValue(publicDraft);
    await host.getByLabel('关联候选（可选）', { exact: true }).selectOption({ label: '共同候选 · 当前版本' });
    await host.getByRole('button', { name: '保存评论草稿', exact: true }).click();
    await expect(host.locator('.own-comments')).toContainText(publicDraft);
    await expect(host.locator('.own-comments')).toContainText('草稿 · 仅自己可见');
    await expect(host.getByRole('button', { name: '发布这条评论', exact: true })).toHaveCount(0);
    await expect(member.getByText(publicDraft, { exact: true })).toHaveCount(0);
    await host.reload();
    await expect(host.locator('.own-comments')).toContainText(publicDraft);
    await expect(host.getByLabel('我的评论', { exact: true })).toHaveValue('');

    await evaluationCard(host, '共同候选').getByLabel('支持', { exact: true }).check();
    await evaluationCard(host, '共同候选').getByRole('button', { name: '保存评价' }).click();
    await evaluationCard(member, '共同候选').getByLabel('支持', { exact: true }).check();
    await evaluationCard(member, '共同候选').getByRole('button', { name: '保存评价' }).click();
    await expect(host.getByText('已完成全部', { exact: true }).locator('..').getByText('2', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: '结束评价并统一揭示' }).click();
    await expect(host.getByText('共同讨论中', { exact: true })).toBeVisible();
    await expect(member.getByText('共同讨论中', { exact: true })).toBeVisible();

    await expect(host.locator('.own-comments')).toContainText(publicDraft);
    await expect(host.locator('.public-comments')).not.toContainText(publicDraft);
    await expect(member.getByText(publicDraft, { exact: true })).toHaveCount(0);
    await host.getByRole('button', { name: '发布这条评论', exact: true }).click();
    await expect(host.locator('.public-comments')).toContainText(publicDraft);
    await expect(member.locator('.public-comments')).toContainText(publicDraft);
    await expect(host.locator('.public-comments')).toContainText('关联候选：共同候选');
    await expect(host.locator('.own-comments')).not.toContainText(publicDraft);

    await host.getByLabel('我的评论', { exact: true }).fill(privateComment);
    await host.getByLabel('私密评论（仅自己可见）', { exact: true }).check();
    await host.getByRole('button', { name: '显式发布评论', exact: true }).click();
    await expect(host.locator('.own-comments')).toContainText(privateComment);
    await expect(host.locator('.own-comments')).toContainText('已发布 · 仅自己可见');
    await expect(host.locator('.public-comments')).not.toContainText(privateComment);
    await expect(member.getByText(privateComment, { exact: true })).toHaveCount(0);

    await host.reload();
    await expect(host.locator('.public-comments')).toContainText(publicDraft);
    await expect(host.locator('.own-comments')).toContainText(privateComment);
    await member.reload();
    await expect(member.locator('.public-comments')).toContainText(publicDraft);
    await expect(member.getByText(privateComment, { exact: true })).toHaveCount(0);
    await host.screenshot({ path: `${screenshotDir}/web-comments-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-comments-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：候选修订草稿、重开撤票/取消、局部重评与CARRIED来源恢复', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const revisedBody = '方案 B 第二版：缩小承诺范围，只重评这个实质变化版本。';
  const candidateB = (page: Page) => page.locator('article.candidate-card').filter({
    has: page.getByRole('heading', { name: '方案 B', exact: true }),
  });

  try {
    await openTwoCandidateDiscussion(host, member, `双身份局部重评 ${Date.now()}`);
    await expect(revealedCard(host, '方案 A')).not.toContainText(/来源轮次|来源版本|沿用评价/);

    await candidateB(host).getByText('修订候选', { exact: true }).click();
    await candidateB(host).getByLabel('修订具体安排', { exact: true }).fill('未保存的修订草稿必须在刷新后恢复');
    await host.reload();
    await candidateB(host).getByText('修订候选', { exact: true }).click();
    await expect(candidateB(host).getByLabel('修订具体安排', { exact: true }))
      .toHaveValue('未保存的修订草稿必须在刷新后恢复');
    await candidateB(host).getByLabel('修订具体安排', { exact: true }).fill(revisedBody);
    await candidateB(host).getByRole('button', { name: '保存修订版本', exact: true }).click();
    await expect(candidateB(host)).toContainText('版本 2');
    await expect(candidateB(member)).toContainText(revisedBody);
    await host.reload();
    await candidateB(host).getByText('修订候选', { exact: true }).click();
    await expect(candidateB(host).getByLabel('修订具体安排', { exact: true })).toHaveValue(revisedBody);

    await host.getByText('需要重新评价？发起局部重评（可选）', { exact: true }).click();
    await host.getByRole('checkbox', { name: '方案 B · 版本 2', exact: true }).check();
    await host.getByRole('button', { name: '发起局部重评申请', exact: true }).click();
    await expect(host.getByLabel('进行中的重开申请')).toContainText('方案 B（版本 2）');
    await expect(member.getByLabel('进行中的重开申请')).toContainText('方案 B（版本 2）');
    await expect(host.getByLabel('重开支持进度').getByText('支持重开').locator('..').getByText('1', { exact: true })).toBeVisible();
    await host.reload();
    await host.getByText('需要重新评价？发起局部重评（可选）', { exact: true }).click();
    await member.getByText('需要重新评价？发起局部重评（可选）', { exact: true }).click();
    await expect(host.getByRole('button', { name: '撤回我的重开支持', exact: true })).toBeVisible();

    await host.getByRole('button', { name: '撤回我的重开支持', exact: true }).click();
    await expect(host.getByLabel('重开支持进度').getByText('支持重开').locator('..').getByText('0', { exact: true })).toBeVisible();
    await expect(member.getByLabel('重开支持进度').getByText('支持重开').locator('..').getByText('0', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: '支持局部重评', exact: true }).click();
    await expect(host.getByRole('button', { name: '撤回我的重开支持', exact: true })).toBeVisible();
    await host.getByRole('button', { name: '取消重开申请', exact: true }).click();
    await expect(host.getByRole('button', { name: '发起局部重评申请', exact: true })).toBeVisible();
    await expect(member.getByRole('button', { name: '发起局部重评申请', exact: true })).toBeVisible();

    await host.getByRole('checkbox', { name: '方案 B · 版本 2', exact: true }).check();
    await host.getByRole('button', { name: '发起局部重评申请', exact: true }).click();
    await expect(member.getByRole('button', { name: '支持局部重评', exact: true })).toBeVisible();
    await member.getByRole('button', { name: '支持局部重评', exact: true }).click();
    await expect(host.getByText('独立评价中', { exact: true })).toBeVisible();
    await expect(member.getByText('独立评价中', { exact: true })).toBeVisible();
    await expect(evaluationCard(host, '方案 B')).toContainText('版本 2');
    await expect(evaluationCard(member, '方案 B')).toContainText(revisedBody);
    await expect(evaluationCard(host, '方案 A')).toHaveCount(0);
    await expect(evaluationCard(member, '方案 A')).toHaveCount(0);

    for (const page of [host, member]) {
      const card = evaluationCard(page, '方案 B');
      await card.getByLabel('支持', { exact: true }).check();
      await card.getByLabel('理由（可选，结束后公开）').fill('方案 B 第二版重评理由');
      await card.getByRole('button', { name: '保存评价' }).click();
      await expect(card.getByText('已保存', { exact: true })).toBeVisible();
    }
    await expect(host.getByText('已完成全部', { exact: true }).locator('..').getByText('2', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: '结束评价并统一揭示' }).click();
    await expect(host.getByText('共同讨论中', { exact: true })).toBeVisible();
    await expect(member.getByText('共同讨论中', { exact: true })).toBeVisible();

    for (const page of [host, member]) {
      const carried = revealedCard(page, '方案 A');
      await expect(carried.getByText('沿用评价', { exact: true })).toBeVisible();
      await expect(carried).not.toContainText(/来源轮次|来源版本/);
      await expect(carried).toContainText('方案 A 首轮已揭示理由');
      const revised = revealedCard(page, '方案 B');
      await expect(revised).not.toContainText(/来源轮次|来源版本|沿用评价/);
      await expect(revised).toContainText('方案 B 第二版重评理由');
    }

    await reloadAndExpect(host, '沿用评价');
    await reloadAndExpect(member, '方案 B 第二版重评理由');
    await host.screenshot({ path: `${screenshotDir}/web-revision-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-revision-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

async function startFinalConfirmation(host: Page, member: Page): Promise<void> {
  await host.getByLabel('确认候选及版本').selectOption({ label: '方案 A · 版本 1' });
  await expect(host.getByLabel('最终确认截止时间')).toHaveValue(/.+/);
  await host.getByRole('button', { name: '发起最终确认' }).click();
  await expect(host.getByText('最终确认中', { exact: true })).toBeVisible();
  await expect(member.getByText('最终确认中', { exact: true })).toBeVisible();
  await expect(host.locator('.final-candidate')).toContainText('方案 A');
  await expect(member.locator('.final-candidate')).toContainText('版本 1');
}

async function expectFinalAggregate(page: Page, label: string, count: number): Promise<void> {
  await expect(page.getByLabel('最终响应聚合').getByText(label, { exact: true })
    .locator('..').getByText(String(count), { exact: true })).toBeVisible();
}

test('双独立上下文：从创建到全员明确接受的AGREED结果、刷新恢复与安全复制', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const privateComment = `私密评论不应进入复制结果 ${Date.now()}`;

  try {
    await openTwoCandidateDiscussion(host, member, `双身份最终共识 ${Date.now()}`);
    await member.getByText('讨论评论（可选）', { exact: false }).click();
    await member.getByLabel('我的评论').fill(privateComment);
    await member.getByLabel('私密评论（仅自己可见）').check();
    await member.getByRole('button', { name: '显式发布评论' }).click();
    await expect(member.getByText(privateComment, { exact: true })).toBeVisible();
    await expect(host.getByText(privateComment, { exact: true })).toHaveCount(0);

    await startFinalConfirmation(host, member);
    await expect(host.locator('.final-panel')).not.toContainText(/候选版本 ID|冻结名单/);
    await expect(host.locator('.final-candidate')).toHaveCSS('background-color', 'rgb(43, 30, 51)');
    await host.getByRole('button', { name: '房间信息', exact: true }).click();
    await host.getByRole('button', { name: '演示模式', exact: true }).click();
    await expect(host.locator('.final-candidate')).toHaveCSS('background-color', 'rgb(43, 30, 51)');
    await host.getByRole('button', { name: '退出演示', exact: true }).click();
    await expectFinalAggregate(host, '未响应', 2);
    await host.getByRole('button', { name: '明确接受', exact: true }).click();
    await expect(host.getByText('我的最终响应：明确接受', { exact: true })).toBeVisible();
    await expectFinalAggregate(member, '明确接受', 1);
    await expectFinalAggregate(member, '未响应', 1);
    await expect(member.getByText('我的最终响应：', { exact: false })).toHaveCount(0);

    await member.reload();
    await expect(member.locator('.final-candidate')).toContainText('方案 A');
    await member.getByRole('button', { name: '明确接受', exact: true }).click();
    await expect(host.getByText('已完成', { exact: true })).toBeVisible();
    await expect(member.getByText('已完成', { exact: true })).toBeVisible();
    await expect(host.locator('.decision-record')).toHaveCount(1);
    await expect(member.locator('.decision-record')).toHaveCount(1);
    await expect(host.locator('.decision-record')).toContainText('已达成共识');
    await expect(host.locator('.decision-record')).toContainText('方案 A · 版本 1');

    await host.reload();
    await member.reload();
    await expect(host.locator('.decision-record')).toHaveCount(1);
    await expect(member.locator('.decision-record')).toHaveCount(1);
    for (const page of [host, member]) {
      const counts = page.getByLabel('结果响应计数');
      await expect(counts.getByText('明确接受', { exact: true }).locator('..').getByText('2', { exact: true })).toBeVisible();
      await expect(counts.getByText('未响应', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
      await expect(page.locator('.decision-record')).not.toContainText(/候选版本 ID|冻结名单|结果记录/);
    }

    await host.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await host.getByRole('button', { name: '复制结果' }).click();
    await expect(host.getByText('公开结果已复制，不包含私密输入、草稿或私密评论。', { exact: true })).toBeVisible();
    const copied = await host.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('结果：已达成共识');
    expect(copied).toContain('方案 A（版本 1');
    expect(copied).toMatch(/版本 1，[a-z0-9-]+）/i);
    expect(copied).toContain('明确接受 2');
    expect(copied).not.toContain(privateComment);

    await host.screenshot({ path: `${screenshotDir}/web-final-agreed-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-final-agreed-member-${testInfo.workerIndex}.png`, fullPage: true });
    await expect(host.locator('.decision-record')).toHaveCSS('background-color', 'rgb(43, 30, 51)');
    await host.getByRole('button', { name: '房间信息', exact: true }).click();
    await host.getByRole('button', { name: '归档房间', exact: true }).click();
    await expect(host.getByRole('region', { name: '只读历史' })).toHaveCSS('background-color', 'rgb(32, 22, 36)');
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：被移除成员刷新后显示明确终态且无提交入口', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');
  const title = `双身份移除成员 ${Date.now()}`;

  try {
    const roomUrl = await createRoom(host, title);
    const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
    await joinRoom(member, inviteLink, roomUrl);
    await expect(host.getByText('2 位成员')).toBeVisible();

    await host.getByRole('button', { name: '移除', exact: true }).click();
    await expect(host.getByText('1 位成员')).toBeVisible();

    await member.reload();
    await expect(member.getByRole('heading', { name: '你已不在这个房间' })).toBeVisible();
    await expect(member.getByText('你不能再读取或提交房间内容', { exact: false })).toBeVisible();
    await expect(member.getByText('正在读取真实房间快照…', { exact: false })).toHaveCount(0);
    await expect(member.getByLabel('我的方案或想法')).toHaveCount(0);
    await expect(member.getByRole('heading', { name: title })).toHaveCount(0);

    await member.screenshot({ path: `${screenshotDir}/web-removed-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('双独立上下文：弃权改拒绝后显式结束UNRESOLVED，双方刷新仅保留一条未采用结果', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');

  try {
    await openTwoCandidateDiscussion(host, member, `双身份最终未达成 ${Date.now()}`);
    await startFinalConfirmation(host, member);
    await host.getByRole('button', { name: '明确接受', exact: true }).click();
    await member.getByRole('button', { name: '弃权', exact: true }).click();
    await expect(member.getByText('我的最终响应：弃权', { exact: true })).toBeVisible();
    await expectFinalAggregate(host, '弃权', 1);
    await expectFinalAggregate(host, '明确接受', 1);

    await member.reload();
    await expect(member.getByText('我的最终响应：弃权', { exact: true })).toBeVisible();
    await member.getByRole('button', { name: '明确拒绝', exact: true }).click();
    await expect(member.getByText('我的最终响应：明确拒绝', { exact: true })).toBeVisible();
    await expectFinalAggregate(host, '弃权', 0);
    await expectFinalAggregate(host, '明确拒绝', 1);
    await expectFinalAggregate(host, '未响应', 0);
    await expect(host.getByText('我的最终响应：明确拒绝', { exact: true })).toHaveCount(0);

    await host.getByRole('button', { name: '结束为未达成共识' }).click();
    await expect(host.getByText('已完成', { exact: true })).toBeVisible();
    await expect(member.getByText('已完成', { exact: true })).toBeVisible();
    await expect(host.locator('.decision-record')).toContainText('未达成共识');
    await expect(host.locator('.decision-record')).toContainText('候选未被采用');
    await expect(host.locator('.decision-record')).toHaveCSS('background-color', 'rgb(43, 30, 51)');
    await expect(host.locator('.decision-record')).not.toContainText('已达成共识');

    await host.reload();
    await member.reload();
    await expect(host.locator('.decision-record')).toHaveCount(1);
    await expect(member.locator('.decision-record')).toHaveCount(1);
    for (const page of [host, member]) {
      const record = page.locator('.decision-record');
      await expect(record).toContainText('方案 A · 版本 1');
      await expect(record).toContainText('未全员明确接受');
      const counts = record.getByLabel('结果响应计数');
      await expect(counts.getByText('明确接受', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(counts.getByText('明确拒绝', { exact: true }).locator('..').getByText('1', { exact: true })).toBeVisible();
      await expect(counts.getByText('弃权', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
      await expect(counts.getByText('未响应', { exact: true }).locator('..').getByText('0', { exact: true })).toBeVisible();
    }

    await host.screenshot({ path: `${screenshotDir}/web-final-unresolved-host-${testInfo.workerIndex}.png`, fullPage: true });
    await member.screenshot({ path: `${screenshotDir}/web-final-unresolved-member-${testInfo.workerIndex}.png`, fullPage: true });
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('圆桌骑士：收集阶段提交后保持展开，Escape关闭并归还焦点', async ({ browser }) => {
  const host = await openIdentity(browser, 'host');

  try {
    await createRoom(host, `骑士阶段切换 ${Date.now()}`);
    const trigger = host.locator('.assistant-dock-trigger');
    const panel = host.locator('#assistant-dock-panel');
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(panel).toBeVisible();
    await expect(host.getByRole('button', { name: '关闭对话' })).toBeFocused();

    await host.getByLabel('我的方案或想法').fill('公开输入：阶段切换保持骑士挂边');
    await host.getByRole('button', { name: '提交我的输入' }).click();
    await expect(host.locator('article.own-idea')).toContainText('公开输入：阶段切换保持骑士挂边');
    await expect(panel).toBeVisible();

    await host.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  } finally {
    await host.context().close();
  }
});

test('圆桌骑士：双身份候选页、键盘焦点、真实网关反馈与模拟长回答布局', async ({ browser }, testInfo) => {
  const host = await openIdentity(browser, 'host');
  const member = await openIdentity(browser, 'member');

  try {
    await host.setViewportSize({ width: 1440, height: 900 });
    await member.setViewportSize({ width: 390, height: 844 });
    const roomUrl = await createRoom(host, `骑士双身份候选 ${Date.now()}`);
    const inviteLink = await host.getByLabel('本次邀请链接').inputValue();
    await joinRoom(member, inviteLink, roomUrl);
    await expect(host.getByText('2 位成员')).toBeVisible();

    await host.getByLabel('我的方案或想法').fill('公开输入：骑士桌面与移动布局');
    await host.getByRole('button', { name: '提交我的输入' }).click();
    await expect(host.locator('article.own-idea')).toContainText('公开输入：骑士桌面与移动布局');
    await member.getByLabel('我的方案或想法').fill('公开输入：骑士长回答与降级');
    await member.getByRole('button', { name: '提交我的输入' }).click();
    await expect(member.locator('article.own-idea')).toContainText('公开输入：骑士长回答与降级');
    await expect(host.getByText('已提交').locator('..').getByText('2')).toBeVisible();
    await host.getByRole('button', { name: '结束收集并揭示公开输入' }).click();
    await expect(host.getByText('候选核对中')).toBeVisible();
    await expect(member.getByText('候选核对中')).toBeVisible();

    for (const page of [host, member]) {
      const trigger = page.locator('.assistant-dock-trigger');
      await expect(trigger).toBeVisible();
      await expect(trigger.locator('canvas')).toBeVisible();
      await trigger.click();
      await expect(page.locator('#assistant-dock-panel')).toBeVisible();
      await expect(page.locator('.assistant-dock-toss')).toBeVisible();
      await expect(page.locator('.assistant-dock-toss')).toHaveCSS('animation-name', 'knight-toss');
      await expect(trigger.locator('canvas')).toHaveCSS('animation-name', 'knight-hop');
      const closeButton = page.getByRole('button', { name: '关闭对话' });
      await expect(closeButton).toBeFocused();
      if (page === member) await closeButton.click();
      else await page.keyboard.press('Escape');
      await expect(page.locator('#assistant-dock-panel')).toBeHidden();
      await expect(trigger).toBeFocused();
    }

    await host.locator('.assistant-dock-trigger').click();
    await host.getByRole('button', { name: '梳理分歧', exact: true }).click();
    if (process.env.GQ_E2E_REAL_AI === '1') {
      const realAnswerCard = host.locator('.assistant-answer-card').first();
      await expect(realAnswerCard).toContainText('AI 建议', { timeout: 45_000 });
      await expect(realAnswerCard.locator('p').first()).toBeVisible({ timeout: 45_000 });
      const realAnswer = await realAnswerCard.locator('p').first().innerText();
      expect(realAnswer.trim().length).toBeGreaterThan(0);
      expect(realAnswer).not.toContain('模拟回答');
      await host.screenshot({ path: `${screenshotDir}/knight-real-ai-${testInfo.workerIndex}.png` });
    } else {
      await expect(host.getByRole('alert')).toContainText('AI 服务暂未配置或暂时不可用');
    }
    await host.keyboard.press('Escape');

    const roomId = roomUrl.split('/rooms/')[1]?.split(/[?#]/)[0] ?? '';
    const longAnswer = `【模拟回答，仅用于本地布局验收，不是真实模型输出】\n${'这是一段用于验证圆桌骑士长回答滚动、文本换行和移动端宽度的模拟内容。'.repeat(42)}`;
    await host.route('**/gateway', async route => {
      const action = route.request().postDataJSON()?.action as string | undefined;
      if (action !== 'getRoomAssistantMessages') {
        await route.continue();
        return;
      }
      const now = new Date().toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 200,
          body: {
            ok: true,
            value: {
              status: 'ok',
              roomId,
              messages: [{
                schemaVersion: 2,
                id: 'assistant-mock-layout',
                roomId,
                cycleId: 'cycle-mock-layout',
                requestId: 'request-mock-layout',
                actorUid: 'dev-host-1',
                action: 'ASK',
                question: '请给一份用于滚动验收的长回答（模拟）',
                status: 'SUCCEEDED',
                scope: 'PUBLIC',
                contextVersion: 1,
                sourceIds: ['idea-mock-layout'],
                answer: longAnswer,
                createdAt: now,
                updatedAt: now,
                stale: false,
              }],
            },
          },
        }),
      });
    });

    await host.reload();
    const trigger = host.locator('.assistant-dock-trigger');
    const panel = host.locator('#assistant-dock-panel');
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(panel).toBeVisible();
    await expect(host.getByText('【模拟回答，仅用于本地布局验收，不是真实模型输出】')).toBeVisible();
    await expect.poll(() => panel.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);

    const headingTopBefore = (await host.locator('.assistant-dock-heading').boundingBox())?.y ?? 0;
    await panel.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => panel.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    const headingTopAfter = (await host.locator('.assistant-dock-heading').boundingBox())?.y ?? 0;
    expect(Math.abs(headingTopAfter - headingTopBefore)).toBeLessThanOrEqual(1);

    const sources = host.locator('.assistant-sources');
    await sources.locator('summary').click();
    await expect(sources).toHaveAttribute('open', '');
    await sources.locator('summary').click();
    await expect(sources).not.toHaveAttribute('open', '');
    await host.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();

    for (const size of [
      { width: 1440, height: 900, label: 'desktop' },
      { width: 390, height: 844, label: '390' },
      { width: 320, height: 720, label: '320' },
    ]) {
      await host.setViewportSize({ width: size.width, height: size.height });
      const triggerBox = await trigger.boundingBox();
      expect(triggerBox).not.toBeNull();
      expect(Math.abs((triggerBox?.x ?? 0) + (triggerBox?.width ?? 0) - size.width)).toBeLessThanOrEqual(1);
      await host.keyboard.press('Enter');
      await expect(panel).toBeVisible();
      const layout = await host.evaluate(() => {
        const panelElement = document.querySelector('#assistant-dock-panel')?.getBoundingClientRect();
        const answer = document.querySelector('.assistant-answer-card');
        return {
          documentWidth: document.documentElement.scrollWidth,
          panelLeft: panelElement?.left ?? -1,
          panelRight: panelElement?.right ?? -1,
          answerOverflow: answer ? answer.scrollWidth - answer.clientWidth : -1,
        };
      });
      expect(layout.documentWidth).toBeLessThanOrEqual(size.width);
      expect(layout.panelLeft).toBeGreaterThanOrEqual(0);
      expect(layout.panelRight).toBeLessThanOrEqual(size.width);
      expect(layout.answerOverflow).toBeLessThanOrEqual(1);
      await host.screenshot({ path: `${screenshotDir}/knight-dock-${size.label}-${testInfo.workerIndex}.png` });
      await host.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  } finally {
    await Promise.all([host.context().close(), member.context().close()]);
  }
});

test('圆桌骑士：WebGL不可用时使用SVG降级', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    sessionStorage.setItem('gongqi.dev.identity', 'host');
    sessionStorage.setItem('gongqi.dev.token', 'gq-dev-host-7c2fbfa7f7a24b3d');
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(target, thisArg, args) {
        if (['webgl', 'webgl2', 'experimental-webgl'].includes(args[0])) return null;
        return Reflect.apply(target, thisArg, args);
      },
    });
  });
  const page = await context.newPage();
  page.on('dialog', dialog => void dialog.accept());

  try {
    await createRoom(page, `骑士SVG降级 ${Date.now()}`);
    const trigger = page.locator('.assistant-dock-trigger');
    const fallback = trigger.locator('img');
    await expect(fallback).toBeVisible();
    await expect(trigger.locator('canvas')).toHaveCount(0);
    await expect.poll(() => fallback.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(fallback).toHaveAttribute('src', /card-knight\.svg$/);
    await trigger.click();
    await expect(page.locator('#assistant-dock-panel')).toBeVisible();
    await page.screenshot({ path: `${screenshotDir}/knight-dock-svg-fallback-${testInfo.workerIndex}.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('#assistant-dock-panel')).toBeHidden();
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});
