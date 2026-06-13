import { test, expect, type Page } from "@playwright/test";

/** Wait until main.ts has finished wiring the 3D scene (dynamic import resolved). */
async function waitForAppReady(page: Page): Promise<void> {
  // #vSep text is written by JS after scene.ts loads; HTML default is "0.32"
  // We check that it is non-empty — any value means the module resolved.
  await page.waitForFunction(
    () => (document.getElementById("vSep")?.textContent ?? "").length > 0,
    { timeout: 20_000 },
  );
}

test.describe("Anaglyph 3D Studio — smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await waitForAppReady(page);
  });

  // ── Page structure ──────────────────────────────────────────────────────────

  test("page title", async ({ page }) => {
    await expect(page).toHaveTitle("Anaglyph 3D Studio");
  });

  test("3D canvas is visible", async ({ page }) => {
    await expect(page.locator("#c3d")).toBeVisible();
  });

  test("side panel is visible", async ({ page }) => {
    await expect(page.locator("#panel")).toBeVisible();
  });

  test("infobar is visible", async ({ page }) => {
    await expect(page.locator("#infobar")).toBeVisible();
  });

  test("2D modal is hidden by default", async ({ page }) => {
    const modal = page.locator("#modal");
    await expect(modal).not.toHaveClass(/show/);
    await expect(modal).toHaveAttribute("aria-hidden", "true");
  });

  // ── Panel toggle ────────────────────────────────────────────────────────────

  test("panel toggle collapses and expands the panel", async ({ page }) => {
    const panel = page.locator("#panel");
    const toggle = page.locator("#ptoggle");

    // Initially expanded
    await expect(panel).not.toHaveClass(/collapsed/);

    await toggle.click();
    await expect(panel).toHaveClass(/collapsed/);

    await toggle.click();
    await expect(panel).not.toHaveClass(/collapsed/);
  });

  // ── Sliders ─────────────────────────────────────────────────────────────────

  test("eye-separation slider updates display value", async ({ page }) => {
    const slider = page.locator("#sSep");
    const display = page.locator("#vSep");

    // Range inputs don't always play nice with fill(); use evaluate + dispatch events
    await slider.evaluate((el: HTMLInputElement) => {
      el.value = "0.50";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(display).toHaveText("0.50");
  });

  test("FOV slider updates display value", async ({ page }) => {
    const slider = page.locator("#sFov");
    const display = page.locator("#vFov");

    await slider.evaluate((el: HTMLInputElement) => {
      el.value = "80";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(display).toHaveText("80");
  });

  test("render-scale slider updates display value", async ({ page }) => {
    const slider = page.locator("#sRenderScale");
    const display = page.locator("#vRenderScale");

    await slider.evaluate((el: HTMLInputElement) => {
      el.value = "1.5";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(display).toHaveText("1.5");
  });

  // ── Mode selector ───────────────────────────────────────────────────────────

  test("mode selector changes infobar text", async ({ page }) => {
    const select = page.locator("#selMode");
    const infobar = page.locator("#infobarMode");

    // Default: rc-dubois → shows Red / Cyan
    await expect(infobar).toContainText("Red");

    // Switch to cross-eye — no glasses needed
    await select.selectOption("ce");
    await expect(infobar).not.toContainText("Red");
  });

  // ── URL hash persistence ─────────────────────────────────────────────────────

  test("URL hash updates when eye-separation changes", async ({ page }) => {
    await page.locator("#sSep").evaluate((el: HTMLInputElement) => {
      el.value = "0.60";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // notifyChange debounces to 300 ms; poll because slow CI runners can
    // delay the setTimeout past the debounce window under load.
    await expect.poll(
      async () => page.evaluate(() => window.location.hash),
      { timeout: 2000 },
    ).toMatch(/s=0\.6/);
  });

  // ── Reset All ───────────────────────────────────────────────────────────────

  test("Reset All restores slider defaults and shows toast", async ({
    page,
  }) => {
    // Change a value first
    await page.locator("#sSep").evaluate((el: HTMLInputElement) => {
      el.value = "0.80";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(page.locator("#vSep")).toHaveText("0.80");

    await page.locator("#bResetAll").click();

    // Eye-sep should be back to default 0.32
    await expect(page.locator("#vSep")).toHaveText("0.32");
    // Toast notification appears
    await expect(page.locator("#toast")).toBeVisible();
  });

  // ── 2D modal ─────────────────────────────────────────────────────────────────

  test("2D modal opens when button clicked", async ({ page }) => {
    await page.locator("#b2d").click();
    const modal = page.locator("#modal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });
    await expect(modal).toHaveAttribute("aria-hidden", "false");
  });

  test("2D modal closes with X button", async ({ page }) => {
    await page.locator("#b2d").click();
    const modal = page.locator("#modal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });

    await page.locator("#mclose").click();
    await expect(modal).not.toHaveClass(/show/);
    await expect(modal).toHaveAttribute("aria-hidden", "true");
  });

  test("2D modal closes with ESC key", async ({ page }) => {
    await page.locator("#b2d").click();
    const modal = page.locator("#modal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });

    await page.keyboard.press("Escape");
    await expect(modal).not.toHaveClass(/show/);
  });

  // ── Debug overlay ────────────────────────────────────────────────────────────

  test("?debug flag shows the HUD overlay", async ({ page }) => {
    await page.goto("/?debug");
    await waitForAppReady(page);
    await expect(page.locator("#perf")).toBeVisible();
  });

  // ── Video Sandbox modal ───────────────────────────────────────────────────────

  test("Video Sandbox button is visible in the panel", async ({ page }) => {
    await expect(page.locator("#bVid")).toBeVisible();
  });

  test("video modal is hidden by default", async ({ page }) => {
    const modal = page.locator("#videoModal");
    await expect(modal).not.toHaveClass(/show/);
    await expect(modal).toHaveAttribute("aria-hidden", "true");
  });

  test("video modal opens when button clicked", async ({ page }) => {
    await page.locator("#bVid").click();
    const modal = page.locator("#videoModal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });
    await expect(modal).toHaveAttribute("aria-hidden", "false");
  });

  test("video modal closes with X button", async ({ page }) => {
    await page.locator("#bVid").click();
    const modal = page.locator("#videoModal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });

    await page.locator("#vidClose").click();
    await expect(modal).not.toHaveClass(/show/);
    await expect(modal).toHaveAttribute("aria-hidden", "true");
  });

  test("video modal closes with ESC key", async ({ page }) => {
    await page.locator("#bVid").click();
    const modal = page.locator("#videoModal");
    await expect(modal).toHaveClass(/show/, { timeout: 10_000 });

    await page.keyboard.press("Escape");
    await expect(modal).not.toHaveClass(/show/);
  });

  test("video parallax slider updates display value", async ({ page }) => {
    await page.locator("#bVid").click();
    await expect(page.locator("#videoModal")).toHaveClass(/show/, {
      timeout: 10_000,
    });

    await page.locator("#sVidOff").evaluate((el: HTMLInputElement) => {
      el.value = "20";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page.locator("#vVidOff")).toHaveText("20px");
  });

  test("video convergence slider updates display value", async ({ page }) => {
    await page.locator("#bVid").click();
    await expect(page.locator("#videoModal")).toHaveClass(/show/, {
      timeout: 10_000,
    });

    await page.locator("#sVidConv").evaluate((el: HTMLInputElement) => {
      el.value = "0.55";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page.locator("#vVidConv")).toHaveText("0.55");
  });

  test("video mode selector contains all 7 layout options", async ({
    page,
  }) => {
    await page.locator("#bVid").click();
    await expect(page.locator("#videoModal")).toHaveClass(/show/, {
      timeout: 10_000,
    });

    const options = await page.locator("#selVidMode option").allTextContents();
    expect(options).toHaveLength(7);
    // Spot-check key entries
    expect(options.some((t) => t.includes("Dubois"))).toBe(true);
    expect(options.some((t) => t.includes("Cross-Eye"))).toBe(true);
    expect(options.some((t) => t.includes("Parallel"))).toBe(true);
    expect(options.some((t) => t.includes("Over"))).toBe(true);
  });

  test("2D modal auto-tune button is present", async ({ page }) => {
    await page.locator("#b2d").click();
    await expect(page.locator("#modal")).toHaveClass(/show/, {
      timeout: 10_000,
    });
    await expect(page.locator("#bAutoTune")).toBeVisible();
  });

  test("video modal auto-tune button is present", async ({ page }) => {
    await page.locator("#bVid").click();
    await expect(page.locator("#videoModal")).toHaveClass(/show/, {
      timeout: 10_000,
    });
    await expect(page.locator("#bVidAutoTune")).toBeVisible();
  });
});
