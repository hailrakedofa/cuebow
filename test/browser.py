"""Exercise the offline file exactly like a viewer. Requires the Python Playwright package."""
import argparse
from pathlib import Path
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory
import wave

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("html", nargs="?", type=Path, default=ROOT / "Cuebow.html")
parser.add_argument("--preview", action="store_true", help="refresh the README screenshot")
args = parser.parse_args()
checks = 0


def check(condition, note):
    global checks
    if not condition:
        raise AssertionError(note)
    checks += 1


def fixture(name, content, mime="text/plain"):
    payload = content if isinstance(content, bytes) else content.encode("utf-8")
    return {"name": name, "mimeType": mime, "buffer": payload}


def render(page):
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")


def run(browser, tmp):
    context = browser.new_context(offline=True, accept_downloads=True, viewport={"width": 1440, "height": 875})
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    network = []
    page.on("pageerror", lambda e: errors.append(e.stack))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.on("dialog", lambda d: d.dismiss())
    page.goto(args.html.resolve().as_uri())
    render(page)
    el = page.locator
    txt = lambda selector: el(selector).text_content()
    value = lambda selector: el(selector).input_value()
    click = lambda selector: el(selector).click()

    def export(filename, confirm=False):
        with page.expect_download() as event:
            click("#download")
            if confirm:
                click("#accept")
        dl = event.value
        check(dl.suggested_filename == filename, "download: " + dl.suggested_filename)
        check(dl.failure() is None, "download completed")
        path = tmp / filename
        dl.save_as(path)
        return path.read_bytes()

    def open_file(data):
        with page.expect_file_chooser() as chooser:
            click("#load")
        chooser.value.set_files(data)

    def scan(name):
        path = os.environ.get("AXE_PATH")
        if not path:
            return
        if not page.evaluate("() => typeof axe !== 'undefined'"):
            page.add_script_tag(content=Path(path).read_text(encoding="utf-8"))
        findings = page.evaluate("""async () => {
          const report = await axe.run(document, {runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']});
          return report.violations.map(v=>[v.id, v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])]);
        }""")
        check(not findings, name + ": " + str(findings))

    check(not errors, str(errors))
    check(page.title() == "Cuebow • Subtitle sync", "title")
    check(txt("#name") == "Last-Light.srt" and txt("#fileCount") == "9 cues", "demo")
    check(txt("#caption") == "I'll leave the light on.", "demo caption")
    check(value("#targetA") == "00:02.000" and value("#targetB") == "00:28.000", "demo anchors")
    check(txt("#delta") == "+1.000 s → +3.000 s", "demo drift")
    check(el(".row[aria-current=true]").count() == 1, "active cue highlighted")
    check(page.evaluate("() => document.querySelectorAll('[id]').length === new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size"), "unique IDs")
    check(page.evaluate("() => [...document.querySelectorAll('use')].every(e=>document.querySelector(e.getAttribute('href')))"), "all icons resolve")
    if args.preview:
        page.screenshot(path=ROOT / "docs" / "preview.png")
    scan("demo")
    click("#original")
    check(not txt("#caption"), "original line is already gone at 15.6 seconds")
    click("#synced")
    check(txt("#caption") == "I'll leave the light on.", "toggle corrected captions back")
    click("#shift")
    check(txt("#delta") == "+1.000 s", "inspect a flat shift")
    click("#drift")
    check(value("#targetB") == "00:28.000", "preserve B when comparing modes")
    click("#guide")
    check(el("#help").is_visible() and "hh:mm:ss.mmm" in txt("#help"), "guide opens")
    scan("guide")
    page.keyboard.press("Escape")
    check(el("#help").is_hidden(), "guide closes")
    demo = export("Last-Light.synced.srt").decode()
    check("00:00:02,000 --> 00:00:03,950" in demo, "demo opening")
    check("00:00:15,000 --> 00:00:17,329" in demo, "demo midpoint")
    check("00:00:28,000 --> 00:00:30,665" in demo, "demo end")
    click("#rows .row:first-child")
    check(txt("#now") == "00:02.000", "seek synced")
    click("#original")
    click("#rows .row:first-child")
    check(txt("#now") == "00:01.000", "seek original")
    click("#synced")
    click("#play")
    page.wait_for_function("() => Number(document.querySelector('#scrub').value) > 1080")
    click("#play")
    check(int(value("#scrub")) > 1080, "silent-clock playback")
    el("#mapScrub").press("Home")
    el("#mapScrub").press("ArrowRight")
    el("#scrub").press("Shift+ArrowRight")
    check(txt("#now") == "00:01.100", "precise seeking")
    page.mouse.click(5, 100)
    page.keyboard.press("Shift+ArrowLeft")
    check(txt("#now") == "00:00.100", "document keyboard seeking")
    page.keyboard.press("Space")
    page.wait_for_function("() => Number(document.querySelector('#scrub').value) > 185")
    page.keyboard.press("Space")
    check(el("#play").get_attribute("aria-label") == "Play", "space pauses")
    click("#lessA")
    check(value("#targetA") == "00:01.900", "decrement anchor")
    click("#moreA")
    check(value("#targetA") == "00:02.000", "increment anchor")
    el("#targetB").fill("0:01")
    check(el("#download").is_disabled() and "later than A" in txt("#alert"), "out-of-order points")
    el("#targetB").fill("wrong")
    check(el("#download").is_disabled(), "invalid field blocks export")
    el("#targetB").fill("28,000")
    el("#targetB").press("Enter")
    check(value("#targetB") == "00:28.000" and el("#download").is_enabled(), "decimal comma normalized")
    click("#chooseB")
    check(el("#choices button").count() == 8, "B cannot precede or equal A")
    el("#filter").fill("West")
    check(el("#choices button").count() == 1, "filter choices without case sensitivity")
    scan("picker")
    click("#choices button")
    check(txt("#wordsB") == "Look to the west." and value("#targetB") == "00:18.250", "new point inherits current correction")
    click("#demo")
    check(el("#confirm").is_visible(), "confirm replacing dirty track")
    scan("discard warning")
    click("#cancel")
    check(txt("#wordsB") == "Look to the west.", "cancel keeps edits")
    click("#demo")
    click("#accept")
    page.wait_for_function("() => document.querySelector('#wordsB').textContent.endsWith('home.')")
    check(txt("#wordsB") == "We're almost home.", "replace confirmed")
    click("#reset")
    check(txt("#delta") == "0.000 s → 0.000 s", "reset")
    check(export("Last-Light.synced.srt") == (ROOT / "examples/Last-Light.srt").read_bytes(), "reset exports original bytes exactly")

    open_file(ROOT / "examples/Signal.vtt")
    page.wait_for_function("() => document.querySelector('#format').textContent === 'VTT'")
    check(el("#empty").is_visible() and el("#landscape").is_hidden(), "personal files have no demo art")
    click("#shift")
    check(el("#pointB").is_hidden(), "one-point mode")
    el("#targetA").fill("2")
    el("#targetA").press("Enter")
    check(txt("#delta") == "+1.000 s", "one second shift")
    result = export("Signal.synced.vtt").decode()
    check("00:02.000 --> 00:03.500 align:start" in result, "VTT setting")
    check("00:05.250 --> 00:07.000" in result and "<v Boat>Loud and clear.</v>" in result, "VTT voice")
    check("NOTE A one-second shift" in result, "VTT note remains")
    click("#drift")
    check(value("#targetB") == "00:05.250", "two-point mode starts from current map")

    # A custom file with a BOM, markup-like text and enough rows to exercise pagination.
    rows = ["%s\r\n00:00:%02d,000 --> 00:00:%02d,500\r\nLine %02d" % (i, i, i + 1, i) for i in range(1, 29)]
    rows[0] += " <img src=x onerror=alert(1)>"
    rows[1] += "\r\nЗдравствуйте!"
    custom = "\uFEFF" + "\r\n\r\n".join(rows)
    open_file(fixture("Mine.SRT", custom))
    page.wait_for_function("() => document.querySelector('#confirm').open || document.querySelector('#name').textContent === 'Mine.SRT'")
    if el("#confirm").is_visible():
        click("#accept")
    page.wait_for_function("() => document.querySelector('#name').textContent === 'Mine.SRT'")
    check(el("#rows img, #caption img, #points img").count() == 0, "subtitle body cannot create elements")
    check("<img" in txt("#caption"), "untrusted text is inert")
    check(el("#rows .row").count() == 12, "page size")
    click("#next")
    check(txt("#range") == "13–24 of 28", "second page")
    click("#next")
    check(txt("#range") == "25–28 of 28" and el("#next").is_disabled(), "last page")
    click("#prev")
    check(txt("#range") == "13–24 of 28", "previous page")
    el("#searchText").fill("здра")
    check(el("#rows .row").count() == 1, "Unicode search")
    click("#rows .row")
    click("#reveal")
    check(txt("#range") == "1–12 of 28" and not value("#searchText"), "reveal current cue")
    click("#chooseA")
    click("#pickNext")
    check(txt("#pickCount") == "13–24 of 27", "picker pages")
    click("#pickPrev")
    el("#filter").fill("Line 04")
    click("#choices button")
    click("#shift")
    el("#targetA").fill("0")
    check("2 cues omitted" in txt("#alert") and "1 cue trimmed" in txt("#alert"), "negative shift preview")
    click("#download")
    click("#cancel")
    check(el("#confirm").is_hidden(), "trim cancelled")
    trimmed = export("Mine.synced.srt", confirm=True)
    check(trimmed.startswith(b"\xef\xbb\xbf3\r\n00:00:00,000 --> 00:00:00,500"), "BOM + numbering + CRLF + clipping")
    check(b"Line 01" not in trimmed and b"Line 03" in trimmed, "correct omission")
    for fixture_name, payload in [("Invalid.srt", b"unreadable"), ("NotUTF8.srt", b"\xff\xfe"), ("TooBig.srt", b" " * (5 * 1024 * 1024 + 1))]:
        open_file(fixture(fixture_name, payload))
        el("#message").wait_for(state="visible")
        check(txt("#name") == "Mine.SRT", "broken replacement preserves the previous file")
        click("#message button")

    # Real local audio with a finite duration, independent of the demo clock.
    audio = tmp / "Clock.wav"
    with wave.open(str(audio), "w") as wavefile:
        wavefile.setnchannels(1)
        wavefile.setsampwidth(2)
        wavefile.setframerate(16000)
        wavefile.writeframes(bytes(2 * 16000 * 6))
    with page.expect_file_chooser() as picker:
        click("#media")
    picker.value.set_files(audio)
    page.wait_for_function("() => document.querySelector('#total').textContent.includes('00:06.000')")
    check(txt("#mediaLabel") == "Clock.wav", "audio attached")
    check("beyond" in txt("#alert"), "cue beyond movie warning")
    el("#speed").select_option("1.25")
    click("#play")
    page.wait_for_function("() => document.querySelector('#player').currentTime > .1")
    click("#play")
    check(page.evaluate("() => document.querySelector('#player').playbackRate") == 1.25, "speed applied")
    el("#scrub").press("Home")
    el("#scrub").press("Shift+ArrowRight")
    click("#pinA")
    check(value("#targetA") == "00:01.000", "use actual media playhead")
    click("#detach")
    check(el("#detach").is_hidden() and not page.evaluate("() => document.querySelector('#player').hasAttribute('src')"), "detach")
    click("#reset")
    check(export("Mine.synced.srt") == custom.encode(), "edited file can be restored byte for byte")

    if shutil.which("ffmpeg"):
        film = tmp / "Steps.webm"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=12:duration=4",
                        "-c:v", "libvpx", "-deadline", "realtime", "-threads", "1", str(film)], check=True)
        el("#mediaFile").set_input_files(film)
        page.wait_for_function("() => document.querySelector('#total').textContent.includes('00:04.000')")
        check(el("#player").is_visible(), "video visible")
        click("#play")
        page.wait_for_function("() => document.querySelector('#player').currentTime > .09")
        click("#play")
        check(page.evaluate("() => document.querySelector('#player').videoWidth") == 320, "real decoded frames")
        click("#detach")
    else:
        print("No ffmpeg: skipped optional WebM playback.")

    # A WebVTT cue survives a negative offset, but some karaoke markers do not.
    karaoke = (
        "\ufeffWEBVTT\r\n\r\nNOTE Local timing sample\r\n\r\nintro\r\n"
        "00:01.000 --> 00:05.000 align:start\r\n"
        "<v Keeper>First<00:01.200> words\r\n<00:01.750>\r\n"
        "<00:02.000>stay<00:03.000> visible<00:04.000> here.</v>\r\n\r\n"
        "anchor\r\n00:03.000 --> 00:06.000\r\nCalibration anchor.\r\n"
    )
    open_file(fixture("Karaoke.vtt", karaoke))
    page.wait_for_function("() => document.querySelector('#name').textContent === 'Karaoke.vtt'")
    click("#shift")
    click("#chooseA")
    el("#filter").fill("Calibration anchor")
    click("#choices button")
    el("#targetA").fill("1")
    el("#targetA").press("Enter")
    check(el("#download").is_enabled(), "karaoke cue with expired markers can still be saved")
    check("3 word markers removed" in txt("#alert"), "expired word markers disclosed in preview")
    click("#download")
    check("3 word markers removed" in txt("#confirmBody"), "export confirmation discloses marker removal")
    click("#cancel")
    check(el("#confirm").is_hidden() and el("#download").is_enabled(), "cancel leaves the correction available")
    trimmed_vtt = export("Karaoke.synced.vtt", confirm=True).decode()
    expected_vtt = (
        "\ufeffWEBVTT\r\n\r\nNOTE Local timing sample\r\n\r\nintro\r\n"
        "00:00.000 --> 00:03.000 align:start\r\n"
        "<v Keeper>First words\r\nstay<00:01.000> visible<00:02.000> here.</v>\r\n\r\n"
        "anchor\r\n00:01.000 --> 00:04.000\r\nCalibration anchor.\r\n"
    )
    check(trimmed_vtt == expected_vtt, "export preserves text, cue settings, NOTE, BOM and CRLF")
    native = page.evaluate(r"""content => new Promise((resolve, reject) => {
        const video = document.createElement('video');
        const track = document.createElement('track');
        const url = URL.createObjectURL(new Blob([content], {type:'text/vtt'}));
        function done(cb, result) { URL.revokeObjectURL(url); video.remove(); cb(result); }
        track.onload = () => done(resolve, Array.from(track.track.cues,
          c => [c.id, c.startTime, c.endTime, c.getCueAsHTML().textContent.replace(/\s+/g,' ')]));
        track.onerror = () => done(reject, new Error('Native WebVTT track failed to load'));
        track.src = url;
        video.hidden = true;
        video.append(track);
        document.body.append(video);
        track.track.mode = 'hidden';
    })""", trimmed_vtt)
    check(native == [["intro", 0, 3, "First words stay visible here."],
                     ["anchor", 1, 4, "Calibration anchor."]], "native Chromium WebVTT parser keeps both cues and all words")

    page.evaluate("""() => {
      const input = new DataTransfer();
      input.items.add(new File(['1\\n00:00:01,000 --> 00:00:02,000\\nOne line only'], 'Drop.srt', {type:'text/plain'}));
      document.dispatchEvent(new DragEvent('drop', {dataTransfer:input,bubbles:true,cancelable:true}));
    }""")
    page.wait_for_function("() => document.querySelector('#name').textContent === 'Drop.srt'")
    check(el("#drift").is_disabled() and el("#pointB").is_hidden(), "single-cue drag-and-drop")
    click("#demo")
    page.wait_for_function("() => !document.querySelector('#demoBadge').hidden")

    for w in [320, 360, 375, 390, 412, 535, 536, 680, 729, 730, 768, 821, 822, 900, 965, 966, 1024, 1110, 1111, 1280, 1440, 1920]:
        page.set_viewport_size({"width": w, "height": 830})
        render(page)
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"page width {w}")
        check(page.evaluate("""() => [...document.querySelectorAll('button')].filter(b=>b.offsetWidth && !b.matches('.choose,.row,#media'))
          .every(b=>b.scrollWidth <= b.clientWidth+1)"""), f"visible button text at {w}")
        check(page.evaluate("() => document.querySelector('#chart').clientWidth > 165"), f"map at {w}")
        if w in (320, 768, 1024):
            scan(f"width {w}")
    page.set_viewport_size({"width": 375, "height": 790})
    click("#chooseA")
    check(el("#picker").bounding_box()["width"] <= 375, "picker fits phone")
    el("#filter").fill("The fog")
    click("#choices button")
    check(txt("#wordsA") == "The fog is lifting.", "phone-size picker")
    click("#demo")
    click("#accept")
    page.wait_for_function("() => document.querySelector('#wordsA').textContent.startsWith('Can')")
    check(not errors, str(errors))
    check(not network, "no remote HTTP(S) requests: " + str(network))
    context.close()

    mobile = browser.new_context(offline=True, viewport={"width": 390, "height": 844},
                                 has_touch=True, is_mobile=True, accept_downloads=True)
    phone = mobile.new_page()
    phone.goto(args.html.resolve().as_uri())
    for selector in ["#original", "#synced", "#shift", "#moreA", "#drift"]:
        phone.locator(selector).tap()
    check(phone.locator("#targetA").input_value() == "00:02.100", "touch nudge")
    check(phone.locator("#targetB").input_value() == "00:26.100", "touch drift")
    with phone.expect_download() as saved:
        phone.locator("#download").tap()
    check(saved.value.suggested_filename == "Last-Light.synced.srt", "touch save")
    mobile.close()


if __name__ == "__main__":
    with sync_playwright() as p, TemporaryDirectory() as temp:
        b = p.chromium.launch(headless=True, executable_path=os.environ.get("BROWSER_PATH"))
        print("Chromium", b.version, flush=True)
        try:
            run(b, Path(temp))
            print(f"{checks} offline browser checks passed.")
        finally:
            b.close()
