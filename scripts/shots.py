"""Takes the README screenshots and checks each page for overflow and script errors. Needs: pip install playwright."""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8095"
OUT = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
SIZES = {"desktop": (1440, 900), "tablet": (768, 1024), "mobile": (390, 844)}


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, (width, height) in SIZES.items():
            for lang in ("fr", "en"):
                page = browser.new_context(viewport={"width": width, "height": height}, locale=lang, reduced_motion="reduce").new_page()
                problems = []
                page.on("pageerror", lambda e: problems.append(str(e)))
                page.goto(URL)
                page.wait_for_selector("#examples .sign")
                page.evaluate("document.fonts.ready")
                page.screenshot(path=OUT / f"{name}-{lang}-home.png")
                page.fill("#q", "soigner les animaux" if lang == "fr" else "work with animals")
                page.select_option("#level", "3")
                page.select_option("#region", "ile-de-france")
                page.press("#q", "Enter")
                page.wait_for_selector(".course", timeout=30000)
                page.screenshot(path=OUT / f"{name}-{lang}-results.png", full_page=name != "desktop")
                page.evaluate("document.querySelector('#results').scrollIntoView()")
                if name == "desktop":
                    page.screenshot(path=OUT / f"{name}-{lang}-results.png")
                wide = page.evaluate("document.documentElement.scrollWidth - innerWidth")
                page.goto(URL + "/method.html")
                page.wait_for_selector("h1")
                page.screenshot(path=OUT / f"{name}-{lang}-method.png", full_page=True)
                wide = max(wide, page.evaluate("document.documentElement.scrollWidth - innerWidth"))
                print(name, lang, "overflow", wide, "errors", problems)
        browser.close()


if __name__ == "__main__":
    main()
