# Cuebow · Fix subtitle drift offline

A one-second delay fixes the first line, but by the credits the subtitles are three seconds early. **Cuebow** lets you sync an SRT or WebVTT file to video using two lines. Pick the moments you actually hear them, compare the original and corrected captions, then save a separate copy. Nothing to install or upload.

[**Get Cuebow.html**](https://github.com/hailrakedofa/cuebow/blob/main/Cuebow.html) · Choose **Download raw file** on GitHub, then open the downloaded HTML in a browser.

![Cuebow's built-in lighthouse animation at 15.600 seconds. The timing map connects the original captions in purple to the adjusted ones in green, showing an increasing delay.](docs/preview.png)

## Quick start: try it without a video

1. Open the downloaded **Cuebow.html**. A silent lighthouse animation and [nine example captions](examples/Last-Light.srt) are built in.
2. At **15.600 s**, switch to **Original**. The line “I'll leave the light on.” has already disappeared. Switch back to **Synced** and it returns.
3. Select **Save SRT** to download `Last-Light.synced.srt`. Check the middle line: its start moved from **13.000 s** to **15.000 s**. Play from the start to match all nine lines to the lamp flashes.

| Point | Caption | Original start | Flash | Change |
| :--- | :--- | ---: | ---: | ---: |
| A | Can you hear me? | 1.000 s | 2.000 s | +1.000 s |
| Between | I'll leave the light on. | 13.000 s | 15.000 s | +2.000 s |
| B | We're almost home. | 25.000 s | 28.000 s | +3.000 s |

## Sync your own subtitles

**Open subtitles** loads a UTF-8 `.srt` or `.vtt`. **Add video** attaches local video or audio for playback. You can also drop both files at once. If your browser cannot decode the recording, keep it open in your usual player and enter times manually.

- **Same delay all the way through?** Select **Shift only**. Pick a distinctive line under A. Pause at its first sound and choose **Use playhead**, or type the correct time. To shift WebVTT timestamps by one second, for instance, open [Signal.vtt](examples/Signal.vtt) and set A to `2` instead of `1`.
- **The error grows or shrinks?** Select **Fix drift**. Choose an early line for A and a late line for B. Enter both times from the recording. Use lines far apart for a more stable fit. Only distinct start times are eligible.
- **Check the middle.** Click a caption row to seek. Toggle **Original** and **Synced**, drag either timeline or slow playback. The timing map shows both tracks on one clock. On long tracks, its bands show caption density rather than every ribbon.
- **Save SRT** or **Save VTT** downloads a new `.synced` file. It does not edit the recording or overwrite your source. **Reset** restores original timing. Save before closing the tab; edits are held in memory.

Type seconds (`92.45`), a short time (`01:32.450`) or a full timestamp (`00:01:32,450`). With focus outside controls, **Space** plays or pauses; **← / →** step 0.1 seconds, or a second with **Shift**. On a time field use **↑ / ↓** to nudge that point.

## How the correction works

One point shifts the whole track. Two fit a straight line:

```text
adjusted(t) = videoA + (t - subtitleA) × (videoB - videoA) / (subtitleB - subtitleA)
```

Cue starts, ends and recognized inline WebVTT timestamps use the same transform, rounded to the nearest millisecond. The correction continues outside the chosen interval. A subtitle beginning before zero is shortened; one ending at or before zero is omitted. For a surviving WebVTT cue, word-timing markers at or before the new start are removed so the file stays valid; the caption words are kept. Cuebow reports and asks before exporting these changes. Cues after the recording's end are preserved.

**Know the limits.** This is a manual timing tool, not speech recognition. It cannot fix different cuts, missing scenes or sudden ad breaks with a single pair of points. Preview is plain text, not a full subtitle renderer. Export retains cue identifiers, text, tags and timing settings; it does not renumber surviving cues. Start with UTF-8, blank-line-separated subtitle blocks, up to 5 MiB and 50,000 cues. Segmented WebVTT with `X-TIMESTAMP-MAP` is unsupported. Browser playback depends on the local codecs available.

## Privacy and development

The downloaded app runs from a local file without a server, network requests, telemetry, external fonts or dependencies. The demo is an original canvas animation, not a remote movie. The video stays in your browser; Cuebow references it through a temporary object URL.

**To use Cuebow, only the HTML is needed.** For development, use a recent Node.js version (tested with Node 24) from the repository root:

```sh
node --test test/timing.test.mjs
node scripts/build.mjs --check
```

Edit `src/` and rebuild with `node scripts/build.mjs`. The check compares the committed file with a fresh build. The offline browser suite is optional and needs Python 3 and Playwright:

```sh
python -m pip install playwright
python -m playwright install chromium
python test/browser.py
```

Set `BROWSER_PATH` to use another Chromium executable, or `AXE_PATH` to a local `axe.min.js` for accessibility checks. FFmpeg with libvpx enables a real WebM playback check. The suite also generates a WAV file, tests local file selection and drag-and-drop, verifies the downloaded bytes, and checks narrow layouts and touch input. Pass `--preview` to refresh the screenshot. Browser emulation is not a physical phone test.

## Share with a friend

> Subtitles drifting out of sync? [Cuebow](https://github.com/hailrakedofa/cuebow) lets you line up two moments and save a corrected SRT or VTT without uploading your video.
