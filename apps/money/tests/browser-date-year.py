import json
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={"width": 390, "height": 800}, accept_downloads=True)
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith("http://localhost:8123") else route.abort())
    context.add_init_script("""() => {
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem('mt2_migration_backup_day', today);
    }""")
    page = context.new_page()
    page.goto("http://localhost:8123/apps/money/index.html#today")
    page.wait_for_selector("#splash", state="detached", timeout=10000)
    page.click("#fab")
    page.wait_for_selector(".ui-sheet")
    page.locator(".add-more").evaluate("(el) => { el.open = true; }")
    page.locator(".add-more input[type=date]").evaluate("""el => {
      el.value = '0026-10-03';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }""")
    page.locator(".add-amount").fill("12")
    page.locator(".add-save").click()
    page.get_by_role("alertdialog", name="This day is locked").get_by_role("button", name="Unlock for this change").click()
    page.wait_for_function("() => localStorage.getItem('mt_26_10_3') !== null", timeout=5000)
    assert page.evaluate("() => JSON.parse(localStorage.getItem('mt_26_10_3')).entries[0].amt") == 12

    page.evaluate("() => localStorage.setItem('mt_2026_11_1', '{broken')")
    page.evaluate("() => { location.hash = 'more'; }")
    page.get_by_text("Data recovery", exact=True).wait_for()
    assert "excluded from totals" in page.locator(".card").filter(has_text="Data recovery").inner_text()
    with page.expect_download() as download_info:
        page.get_by_role("button", name="Download backup (JSON)").click()
    download = download_info.value
    with open(download.path(), encoding="utf-8") as backup_file:
        backup = json.load(backup_file)
    assert backup["unreadableDays"]["mt_2026_11_1"] == "{broken"
    print("PASS  two-digit year saved to the intended day; unreadable day warned and included in backup")
    browser.close()
