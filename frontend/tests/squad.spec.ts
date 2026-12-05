import { expect, test } from '@playwright/test';

test('import, edit selling price, find replacements, apply swap, and optimize', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.getByText('GW 12 snapshot', { exact: false })).toBeVisible();
  await expect(page.locator('.player-card')).toHaveCount(15);
  await expect(page.locator('.player-card').first().locator('.fixture-badge')).toHaveCount(5);
  await page.getByRole('button', { name: 'Edit Player 3', exact: true }).click();
  await page.getByLabel('Selling price', { exact: true }).fill('4.8');
  await page.getByRole('button', { name: 'Save player' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('tab', { name: 'Player replacements' }).click();
  await page.getByRole('button', { name: 'Find replacements' }).click();
  const replacement = page.locator('.replacement-row').filter({ has: page.getByRole('heading', { name: 'Player 3', exact: true }) });
  await expect(replacement.getByText('Save £0.3m')).toBeVisible();
  await expect(replacement.locator('.replacement-current .fixture-badge')).toHaveCount(5);
  await expect(replacement.locator('.candidate .fixture-badge')).toHaveCount(5);
  await replacement.getByRole('button', { name: 'Apply locally' }).click();
  await expect(page.getByText('Added Value Defender.', { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await page.getByLabel('Money in the bank').fill('2');
  await page.getByLabel('Maximum transfers').fill('1');
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByText('OPTIMAL SQUAD FOUND')).toBeVisible();
  await expect(page.locator('.result-player')).toHaveCount(15);
  await expect(page.locator('.result-player-entry').first().locator('.fixture-badge')).toHaveCount(5);
  await expect(page.locator('.transfer-summary')).toContainText('Budget Midfielder');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('ideal squad works without import, including infeasible budget', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build ideal squad' }).click();
  await page.getByLabel('Squad budget').fill('1');
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No feasible squad' })).toBeVisible();
  await page.getByLabel('Squad budget').fill('100');
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByText('OPTIMAL SQUAD FOUND')).toBeVisible();
  await expect(page.locator('.result-player')).toHaveCount(15);
});

test('import errors are actionable and preserve the page', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('404');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.getByRole('alert')).toContainText('not found');
  await page.getByLabel('FPL team ID').fill('503');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.getByRole('alert')).toContainText('rate limiting');
});

test('a data refresh conflict lets users reload data without losing edits', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.locator('.player-card')).toHaveCount(15);
  await page.route('**/api/optimize', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ detail: 'Player data has refreshed. Reload player data, then try again.' }) }));
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Player data has refreshed');
  await page.getByRole('button', { name: 'Reload player data' }).click();
  await expect(page.getByRole('alert')).not.toBeVisible();
  await page.getByRole('tab', { name: 'Your squad' }).click();
  await expect(page.locator('.player-card')).toHaveCount(15);
});

test('fixture details support focus, tap, dismissal, and missing schedules', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'FPL squad analyser', exact: true })).toBeVisible();
  await expect(page.locator('.hero, .sidebar-note, .hero-number')).toHaveCount(0);
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const card = page.locator('.player-card').first();
  const strip = card.getByRole('group', { name: 'Upcoming fixtures for Player 1', exact: true });
  const first = strip.getByRole('button').first();
  await first.focus();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(strip.locator('.fixture-info')).toContainText('Opponent 1 (Home)');
  await expect(strip.locator('.fixture-info')).toContainText('Difficulty: 1 / 5');
  await first.press('Escape');
  await expect(strip.locator('.fixture-info')).toHaveCount(0);
  await strip.getByRole('button').last().click();
  await expect(strip.locator('.fixture-info')).toContainText('Date TBC');
  await page.getByRole('heading', { name: 'Your squad', exact: true }).click();
  await expect(strip.locator('.fixture-info')).toHaveCount(0);
  const last = page.locator('.player-card').filter({ has: page.getByRole('heading', { name: 'Player 15', exact: true }) });
  await expect(last.getByText('No upcoming fixtures')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('fixture click toggles, switches, and reopens without a focus race', async ({ page, isMobile }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const strip = page.locator('.player-card').first().locator('.fixture-strip');
  const first = strip.getByRole('button').first();
  const second = strip.getByRole('button').nth(1);
  async function activate(target: typeof first) { if (isMobile) await target.tap(); else await target.click(); }
  await activate(first);
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await activate(first);
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(strip.locator('.fixture-info')).toHaveCount(0);
  await activate(first);
  await expect(strip.locator('.fixture-info')).toContainText('Opponent 1 (Home)');
  await activate(second);
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(second).toHaveAttribute('aria-expanded', 'true');
  await expect(strip.locator('.fixture-info')).toContainText('Opponent 2 (Away)');
  await activate(second);
  await expect(strip.locator('.fixture-info')).toHaveCount(0);
  await second.press('Enter');
  await expect(strip.locator('.fixture-info')).toBeVisible();
  await second.press('Space');
  await expect(strip.locator('.fixture-info')).toHaveCount(0);
});


test('player popovers toggle with one click, keyboard, or touch without resizing cards', async ({ page, isMobile }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const card = page.locator('.player-card').first();
  const name = card.getByRole('button', { name: 'Player 1 statistics', exact: true });
  const popup = page.getByRole('dialog', { name: 'Player 1 statistics', exact: true });
  await expect(popup).toHaveCount(0);
  await name.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const before = await card.boundingBox();
  if (isMobile) await name.tap(); else await name.click();
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute('data-pinned', 'true');
  expect(await card.boundingBox()).toEqual(before);
  expect(await card.boundingBox()).toEqual(before);
  if (isMobile) await name.tap(); else await name.click();
  await expect(popup).toHaveCount(0);
  await expect(name).toHaveAttribute('aria-expanded', 'false');
  await name.focus();
  await name.press('Enter');
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Close player statistics' })).toBeFocused();
  await popup.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.press('Space');
  await expect(popup).toBeVisible();
  await popup.getByRole('button', { name: 'Close player statistics' }).click();
  await expect(popup).toHaveCount(0);
  await expect(name).toBeFocused();
});

test('hover previews remain usable, pin on click, and stay dismissed until re-entry', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Hover is a desktop interaction; touch toggles are covered separately.');
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const name = page.getByRole('button', { name: 'Player 1 statistics', exact: true });
  const popup = page.getByRole('dialog', { name: 'Player 1 statistics', exact: true });
  await page.evaluate(() => document.fonts.ready);
  await name.scrollIntoViewIfNeeded();
  await page.mouse.move(0,0);
  await name.hover();
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute('data-pinned', 'false');
  await popup.hover();
  await expect(popup).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(popup).toHaveCount(0);
  await name.hover();
  await expect(popup).toBeVisible();
  await name.click();
  await expect(popup).toHaveAttribute('data-pinned', 'true');
  await page.mouse.move(0, 0);
  await expect(popup).toBeVisible();
  await name.click();
  await expect(popup).toHaveCount(0);
  // Returning focus to the still-hovered name must not immediately reopen it.
  await name.focus();
  await expect(popup).toHaveCount(0);
  await page.mouse.move(0, 0);
  await name.hover();
  await expect(popup).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await page.mouse.move(0, 0);
  await name.hover();
  await expect(popup).toBeVisible();
  await page.getByRole('heading', { name: 'Your squad', exact: true }).click();
  await expect(popup).toHaveCount(0);
});

test('only one player popover opens and fixture and edit controls keep working', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const card = page.locator('.player-card').first();
  const first = card.getByRole('button', { name: 'Player 1 statistics', exact: true });
  const second = page.getByRole('button', { name: 'Player 2 statistics', exact: true });
  await first.click();
  await second.click();
  await expect(page.locator('.player-popover')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'Player 2 statistics', exact: true })).toBeVisible();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await card.locator('.fixture-badge').first().click();
  await expect(page.locator('.player-popover')).toHaveCount(0);
  await expect(card.locator('.fixture-info')).toBeVisible();
  await card.locator('.fixture-badge').first().click();
  await expect(card.locator('.fixture-info')).toHaveCount(0);
  await first.click();
  await card.getByRole('button', { name: 'Edit Player 1', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit squad player' })).toBeVisible();
  await expect(page.locator('.player-popover')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close editor' }).click();
});

test('replacement and optimizer popovers escape clipping and expose points components', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  await page.getByRole('tab', { name: 'Player replacements' }).click();
  await page.getByRole('button', { name: 'Find replacements' }).click();
  const row = page.locator('.replacement-row').filter({ has: page.getByRole('heading', { name: 'Player 3', exact: true }) });
  const candidate = row.locator('.candidate').first();
  await row.getByRole('button', { name: 'Player 3 statistics', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Player 3 statistics', exact: true })).toContainText('Experimental points');
  await candidate.getByRole('button', { name: 'Value Defender statistics', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Value Defender statistics', exact: true });
  await expect(popup).toContainText('Experimental points');
  await expect(page.locator('.player-popover')).toHaveCount(1);
  expect(await popup.evaluate(element => element.parentElement === document.body)).toBe(true);
  await row.locator('.replacement-options').evaluate(element => {
    element.style.maxHeight = '60px';
    element.scrollTop = 20;
  });
  await expect(popup).toHaveCount(0);
  await row.locator('.replacement-options').evaluate(element => { element.style.maxHeight = ''; element.scrollTop = 0; });
  await candidate.getByRole('button', { name: 'Apply locally' }).click();
  await expect(page.getByText('Added Value Defender.', { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByText('OPTIMAL SQUAD FOUND')).toBeVisible();
  await page.getByRole('tab', { name: 'Squad & budget' }).click();
  const result = page.locator('.result-player-entry').first();
  await result.locator('.player-name').click();
  await expect(page.locator('.player-popover')).toContainText('Experimental points');
  await expect(page.locator('.player-popover')).toContainText('uncalibrated');
  await result.locator('.fixture-badge').first().click();
  await expect(page.locator('.player-popover')).toHaveCount(0);
  await expect(result.locator('.fixture-info')).toBeVisible();
});

test('popover fits a narrow viewport and dismisses when the anchor moves or disappears', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  const name = page.getByRole('button', { name: 'Player 15 statistics', exact: true });
  await name.click();
  const popup = page.getByRole('dialog', { name: 'Player 15 statistics', exact: true });
  await expect(popup).toBeVisible();
  const rect = await popup.boundingBox();
  expect(rect!.x).toBeGreaterThanOrEqual(11);
  expect(rect!.y).toBeGreaterThanOrEqual(11);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(309);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(469);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.evaluate(() => window.scrollBy(0, -150));
  await expect(popup).toHaveCount(0);
  await name.click();
  await expect(popup).toBeVisible();
  await page.getByRole('tab', { name: 'Player replacements' }).click();
  await expect(popup).toHaveCount(0);
});

test('replacement info icons stay aligned for short and wrapped names', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  await page.getByRole('tab', { name: 'Player replacements' }).click();
  await page.getByRole('button', { name: 'Find replacements' }).click();
  const row = page.locator('.replacement-row').filter({ has: page.getByRole('heading', { name: 'Player 3', exact: true }) });
  const name = row.locator('.candidate').first().getByRole('button', { name: 'Value Defender statistics', exact: true });
  const icon = name.locator('svg.player-info-icon');
  const label = name.locator('.player-name-label');
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  const checkAlignment = async () => {
    const iconRect = await icon.boundingBox();
    const labelRect = await label.boundingBox();
    expect(iconRect!.width).toBe(12);
    expect(iconRect!.height).toBe(12);
    expect(Math.abs(iconRect!.y + iconRect!.height / 2 - labelRect!.y - labelRect!.height / 2)).toBeLessThan(1);
    expect(iconRect!.x - labelRect!.x - labelRect!.width).toBeCloseTo(4, 0);
    expect(await icon.evaluate(element => getComputedStyle(element).marginTop)).toBe('0px');
    expect(await label.evaluate(element => getComputedStyle(element).fontSize)).toBe('12px');
  };
  await checkAlignment();
  // Constrain the existing label to exercise wrapping without changing player data.
  await name.evaluate(element => { element.style.width = '80px'; });
  expect((await label.boundingBox())!.height).toBeGreaterThan(20);
  await checkAlignment();
  await name.click();
  await expect(page.getByRole('dialog', { name: 'Value Defender statistics', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('recent history exposes measured statistics, missing metrics and incomplete coverage', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad', exact: true }).click();
  await expect(page.locator('.player-card').first()).toContainText('Low minutes · 48/GW');
  await page.getByRole('button', { name: 'Player 1 statistics', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Player 1 statistics', exact: true });
  await expect(popup).toContainText('Last 5 completed GWs');
  await expect(popup).toContainText('GW 6–10 · 5/5 covered');
  await expect(popup.locator('.recent-form .recent-values dd')).toHaveText(['14', '240', '3', '2.8', '48.0', '5.3', '0.15', 'Unavailable']);
  await expect(popup).toContainText('uncalibrated');
  await page.getByRole('button', { name: 'Player 2 statistics', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Player 2 statistics', exact: true })).toContainText('No minutes recorded');
  await page.getByRole('button', { name: 'Player 3 statistics', exact: true }).click();
  const incomplete = page.getByRole('dialog', { name: 'Player 3 statistics', exact: true });
  await expect(incomplete).toContainText('History incomplete');
  await expect(incomplete.locator('.recent-form .recent-values')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('optimizer diagnostics explain allocation, club exposure and objective limits', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build ideal squad' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await page.getByRole('tab', { name: 'Squad & budget' }).click();
  const diagnostics = page.getByRole('region', { name: 'Squad diagnostics' });
  await expect(diagnostics).toContainText('Projected weekly XIs');
  await expect(diagnostics).toContainText('captain bonuses');
  await expect(diagnostics.locator('.budget-allocation dd')).toHaveCount(4);
  await expect(diagnostics).toContainText('At least £5m remains');
  await expect(diagnostics).toContainText('Club selections:');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('points mode plans weekly XIs, captaincy, cover and explicit minutes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build ideal squad' }).click();
  await page.getByText('Playing-time assumptions', { exact: false }).click();
  await page.getByLabel('Player for minutes assumptions').selectOption('16');
  await page.getByLabel('Value Defender GW 11 minutes per fixture').fill('60');
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  const planner = page.getByRole('tabpanel', { name: 'Weekly lineup' });
  await expect(planner).toBeVisible();
  await expect(planner.locator('.weekly-xi .weekly-player')).toHaveCount(11);
  await page.getByRole('tab', { name: 'Five-week rotation' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Five-week rotation' }).locator('.five-week-table tbody tr')).toHaveCount(15);
  await page.getByRole('tab', { name: 'Weekly lineup' }).click();
  // A hidden grid overflow can clip controls/results without widening the page.
  const panelsFit = await page.locator('.optimizer-controls,.optimizer-output').evaluateAll(elements =>
    elements.every(element => {
      const bounds = element.getBoundingClientRect();
      const parent = element.parentElement!.getBoundingClientRect();
      return bounds.left >= parent.left && bounds.right <= parent.right;
    }));
  expect(panelsFit).toBe(true);
  await expect(planner).toContainText('Captain (C)');
  await expect(planner).toContainText('Vice-captain (VC)');
  await expect(planner).toContainText('Bench 3');
  await expect(planner).toContainText('These are stress tests, not forecast probabilities');
  await planner.getByRole('button', { name: 'GW 15', exact: true }).click();
  await expect(planner.getByRole('heading', { name: 'GW 15: starting XI' })).toBeVisible();
  await planner.locator('.weekly-xi .player-name').first().click();
  await expect(page.getByRole('dialog')).toContainText('Experimental points');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('replacement and optimizer searches show a loading animation until results arrive', async ({ page }) => {
  const hold = (path: string) => {
    let release!: () => void;
    const released = new Promise<void>(resolve => { release = resolve; });
    void page.route(`**/api/${path}`, async route => { await released; await route.continue(); });
    return release;
  };
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.locator('.player-card')).toHaveCount(15);

  const releaseReplacements = hold('replacements');
  await page.getByRole('tab', { name: 'Player replacements' }).click();
  await page.getByRole('button', { name: 'Find replacements' }).click();
  const searching = page.locator('.search-loading');
  await expect(searching).toBeVisible();
  await expect(searching).toHaveAttribute('role', 'status');
  await expect(searching).toContainText('Finding replacements');
  await expect(searching.locator('.search-loading-ball')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finding…' })).toBeDisabled();
  releaseReplacements();
  await expect(searching).toHaveCount(0);
  await expect(page.locator('.replacement-row').first()).toBeVisible();

  const releaseOptimizer = hold('optimize');
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(searching).toBeVisible();
  await expect(searching).toContainText('Optimizing your squad');
  await expect(page.locator('.optimizer-output .search-loading')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Optimizing…' })).toBeDisabled();
  releaseOptimizer();
  await expect(searching).toHaveCount(0);
  await expect(page.getByRole('tabpanel', { name: 'Weekly lineup' }).locator('.weekly-player').first()).toBeVisible();
});

test('optimizer results are split into lineup, rotation and squad tabs', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('FPL team ID').fill('123');
  await page.getByRole('button', { name: 'Import squad' }).click();
  await expect(page.locator('.player-card')).toHaveCount(15);
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByText('OPTIMAL SQUAD FOUND')).toBeVisible();

  const tabs = page.getByRole('tablist', { name: 'Optimizer result views' });
  await expect(tabs.getByRole('tab')).toHaveText(['Weekly lineup', 'Five-week rotation', 'Squad & budget']);
  const lineupTab = tabs.getByRole('tab', { name: 'Weekly lineup' });
  const rotationTab = tabs.getByRole('tab', { name: 'Five-week rotation' });
  const squadTab = tabs.getByRole('tab', { name: 'Squad & budget' });
  const lineup = page.getByRole('tabpanel', { name: 'Weekly lineup' });
  await expect(lineupTab).toHaveAttribute('aria-selected', 'true');
  await expect(lineup.locator('.weekly-xi .weekly-player')).toHaveCount(11);
  await expect(page.locator('.five-week-table')).toBeHidden();
  await expect(page.locator('.result-player').first()).toBeHidden();
  // The headline result and transfer decision stay visible above every tab.
  const summary = page.locator('.result-summary');
  await expect(summary.locator('.transfer-summary')).toContainText('IN');

  await lineup.getByRole('button', { name: 'GW 15', exact: true }).click();
  await rotationTab.click();
  await expect(rotationTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Five-week rotation' }).locator('.five-week-table tbody tr')).toHaveCount(15);
  await expect(lineup).toBeHidden();
  await expect(summary).toBeVisible();

  await rotationTab.press('ArrowRight');
  await expect(squadTab).toBeFocused();
  await expect(squadTab).toHaveAttribute('aria-selected', 'true');
  const squadPanel = page.getByRole('tabpanel', { name: 'Squad & budget' });
  await expect(squadPanel.locator('.result-player')).toHaveCount(15);
  await expect(squadPanel.getByRole('region', { name: 'Squad diagnostics' })).toBeVisible();
  await squadTab.press('ArrowRight');
  await expect(lineupTab).toBeFocused();
  await expect(lineup.getByRole('heading', { name: 'GW 15: starting XI' })).toBeVisible();

  await squadTab.click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  await expect(page.getByText('OPTIMAL SQUAD FOUND')).toBeVisible();
  await expect(lineupTab).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('weekly lineup shows the starting XI on a pitch in its formation with a bench strip', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Build ideal squad' }).click();
  await page.getByRole('button', { name: 'Optimize squad', exact: true }).click();
  const lineup = page.getByRole('tabpanel', { name: 'Weekly lineup' });
  const pitch = lineup.locator('.lineup-pitch');
  await expect(pitch).toBeVisible();
  const rows = pitch.locator('.lineup-row');
  await expect(rows).toHaveCount(4);
  const counts = await rows.evaluateAll(elements => elements.map(element => element.querySelectorAll('.weekly-player').length));
  expect(counts[0]).toBe(1);
  expect(counts.reduce((a, b) => a + b, 0)).toBe(11);
  await expect(lineup.locator('.formation-label')).toHaveText(`${counts[1]}-${counts[2]}-${counts[3]}`);
  for (const [index, position] of ['GK', 'DEF', 'MID', 'FWD'].entries()) {
    await expect(rows.nth(index)).toHaveAttribute('aria-label', new RegExp(`^${position}`));
  }
  await expect(pitch.locator('.armband.captain')).toHaveText('C');
  await expect(pitch.locator('.armband.vice')).toHaveText('VC');
  const bench = lineup.locator('.lineup-bench .weekly-player');
  await expect(bench).toHaveCount(4);
  await expect(bench.first()).toContainText('GK');
  // Every slot stays inside the pitch, and the page does not scroll sideways.
  const contained = await pitch.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll('.weekly-player')].every(slot => {
      const box = slot.getBoundingClientRect();
      return box.left >= bounds.left - 0.5 && box.right <= bounds.right + 0.5;
    });
  });
  expect(contained).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await pitch.locator('.player-name').first().click();
  await expect(page.getByRole('dialog')).toContainText('Experimental points');
});

test('workspace tools are ordered squad, optimizer, then replacements', async ({ page }) => {
  await page.goto('/');
  const order = ['Your squad', 'Squad optimizer', 'Player replacements'];
  await expect(page.getByRole('tablist', { name: 'Squad tools' }).getByRole('tab')).toHaveText([/^Your squad/, order[1], order[2]]);
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('button')).toHaveText(order.map(name => new RegExp(name)));
});

test('optimizer explains expected points in plain language above the controls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  const explainer = page.getByRole('region', { name: 'How expected points are worked out' });
  await expect(explainer).toBeVisible();
  await expect(explainer.getByRole('listitem')).toHaveCount(4);
  for (const idea of ['recent', 'injury', 'chances', 'opponent', 'captain', 'estimates']) {
    await expect(explainer).toContainText(new RegExp(idea, 'i'));
  }
  const above = await page.evaluate(() => {
    const box = document.querySelector('.xp-explainer')!.getBoundingClientRect();
    const controls = document.querySelector('.optimizer-layout')!.getBoundingClientRect();
    return box.bottom <= controls.top;
  });
  expect(above).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('the expected points explainer collapses under "How this works" and remembers the choice', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  const toggle = page.locator('.xp-explainer > summary');
  await expect(toggle).toHaveText(/How this works/);
  const explainer = page.getByRole('region', { name: 'How expected points are worked out' });
  await expect(explainer).toBeVisible();
  await toggle.click();
  await expect(explainer).toBeHidden();
  await page.reload();
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await expect(page.locator('.xp-explainer > summary')).toBeVisible();
  await expect(page.getByRole('region', { name: 'How expected points are worked out' })).toBeHidden();
  await page.locator('.xp-explainer > summary').press('Enter');
  await expect(page.getByRole('region', { name: 'How expected points are worked out' })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Squad optimizer' }).click();
  await expect(page.getByRole('region', { name: 'How expected points are worked out' })).toBeVisible();
});
