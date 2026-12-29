# Cubing video timer

Customisable stopwatch for displaying the solve time in speedcubing videos. Preview it on the page and screen record or download a timer video to overlay in your editor. Available at https://cameronstollery.com/cubing-video-timer/.

Features:
- Choose when the timer stops so that it finishes on exactly your solve time
- Adjust the speed at which the timer updates - useful for time lapse and (especially for) slow-motion videos
- Display the time in the desired format, and it will update when necessary (e.g. if the format is set to S.XX, the timer will only show one seconds digit up to 9.99, and then update to show two digits for 10.00 onwards)
- Customisable timer and background colours, fonts, font size and text stroke
- Adjustable background shape, size, border and corner roundness, with automatic fitting to the final time
- Up to 8 named splits
- Multiple presets can be saved and reused
- Video exports of the timer/splits/both as MP4 (in-browser) or MOV (requires running local server)

Potential future features:
- Improved video exports from browser
- More visual customisation of timer
- Option to display frames rather than deciseconds/centiseconds/milliseconds
- Multi-phase mode to have timer run at different speeds (e.g. 5 seconds normal speed, 59 minutes of 100x speed, then 20 seconds of normal speed for a multiBLD attempt)
- Add different types of counters, e.g. number counter, counting from one time/date to another

## Settings

Settings save automatically in browser local storage and restore on refresh, including timing,
appearance, dimensions, ratio locks and export options. Use the same browser and site address/port
to access those settings. Refresh resets playback to zero; it does not resume a running timer or export.

Use **Presets** to name a setup and **Save as new**. Select a saved preset and choose **Load** to
restore it (the page reloads and playback resets). **Update** replaces that preset with the current
settings and name. **Delete** removes it, with an **Undo delete** action available until the page reloads.
Presets are stored locally in the same browser and include all timing, appearance and export settings.

## Background size

**Fit to final time** (on by default) sizes the background around the time the timer stops at, so it
never resizes while the timer runs. **Horizontal padding** and **Vertical padding** set the space around
the visible digits. Ovals are sized so the padded time fits inside the curve.

Turn it off to choose an exact width and height. This starts from the fitted size. **X offset** and
**Y offset** move the time from the centre of the background without changing its size, and
**Centre time** resets both. For an exact circle, set equal width and height.

## Named splits

Enable **Include named splits** to add up to eight named segments. **Starts at (seconds)** is the
elapsed main-timer time when that segment begins. For example, Cube at 0 and Drink at 9.37 makes
Cube last 9.37 seconds; Drink starts counting from zero at 9.37. Each segment ends at the next start,
and the last ends at the main stop time.
Rows display in start-time order and reserve space so playback stays stable. With **Live split times**,
the active segment counts up from zero; completed durations freeze and future segments show a dash.
Without live updates, durations appear only when segments finish. This applies to previews and exports.
**Give splits their own background** adds a panel with its own colour, opacity, corner roundness, border and spacing; split text has
independent font, size, colour, opacity, bold and italic controls. Font highlighting previews live, and size
uses a slider with an editable value. These styles apply to both names and split times. Splits are included in MOV/MP4 exports,
saved settings, and named presets. Use **Fit frame to timer** to include the full panel in your video.
Splits after the stop time remain pending and show a warning in the editor.

## Video export

| | MP4 | MOV |
| --- | --- | --- |
| Where it works | Online or locally, in browsers that can record H.264 MP4 | Only when [run locally](#run-locally) with `server.py` |
| Transparency | No, transparent areas become black | Yes |
| Frame timing | Approximate, frames may be dropped under load | Exact |
| Export speed | Real time (a 30-second video takes 30 seconds) | Depends on your computer |
| Codec | H.264 | ProRes 4444 with an alpha channel |

Use MP4 for a quick export without any setup. Use MOV when you need transparency or precise frame timing.

### Exporting a video

1. Set the start delay, stop time, speed and appearance of the timer. **End hold** (0–60 seconds, default 1) controls how long the final time stays visible. A zero hold still includes one final frame.
2. Under **Visual to export**, choose the main timer, the splits or both. Exporting the timer and splits separately gives you two files that you can position independently in your editor.
3. Set the video width and height, or click **Fit frame to timer** to size the frame around the final time. A warning appears if the frame may crop the timer.
4. Choose a frame rate: 23.976, 24, 25, 29.97, 30 (default), 48, 50, 59.94, 60 or 120 fps.
5. Choose the file format, then click **Download MP4** or **Download MOV**.

### Both formats

- The preview shows the exact composition of the exported video, scaled to fit the page. The checkerboard marks transparent areas; it and the frame outline are not exported.
- The timer is centred in the video frame at its actual size, without scaling.
- The background shape and border are included by default. Uncheck **Include background shape and border** for a text-only overlay.
- Videos can be up to 10 minutes long, including the start delay and end hold.
- Appearance settings are captured when the export starts, so later changes don't affect it.
- Videos are created on your computer and are not uploaded anywhere.
- Online fonts require an internet connection to load.

### MP4

- The browser records the video in real time, so keep the tab visible until it finishes. Hiding the tab stops the export.
- The selected frame rate is a target, not a guarantee.
- Cut-out text can't be exported as MP4 because it needs transparency, unless its text opacity is 100% (solid text).
- The file size limit is 256 MB.
- If the browser doesn't support H.264 MP4 recording, a message appears instead of a download. Try another browser or use MOV.

### MOV

- The browser renders each frame, then the local server encodes them using FFmpeg.
- Fractional frame rates are exact: 23.976, 29.97 and 59.94 fps are stored as 24000/1001, 30000/1001 and 60000/1001.
- The rendered frames are limited to 256 MB before encoding, but the final MOV file may be larger.
- Clicking **Cancel export** prevents the download, but the server may finish an in-progress conversion before removing its temporary files.
- To play the file, use VLC media player or QuickTime Player (macOS only), which may not show the transparency. To overlay it on your footage, use editing software such as DaVinci Resolve.

## Run locally

Most features work in the online version. For MOV downloads with exact frame timing and transparent backgrounds, clone or download the repo and run the following commands in the repo folder (requires Python to be installed):

- On macOS or Linux:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install imageio-ffmpeg
.venv/bin/python server.py
```

- On Windows (PowerShell):

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install imageio-ffmpeg
.venv\Scripts\python.exe server.py
```

Open http://localhost:8000. Stop any old Python `http.server` process first (Ctrl+C in its terminal).
If FFmpeg is already on your PATH, you can simply run `server.py` in Python.
A plain static server still supports the timer and MP4, but MOV requires this local converter.

### Using a different port

The server uses port 8000 by default. If that port is already in use, add `--port` to the last command, for example:

- On macOS or Linux:

```sh
.venv/bin/python server.py --port 8080
```

- On Windows (PowerShell):

```powershell
.venv\Scripts\python.exe server.py --port 8080
```

Then open http://localhost:8080. Browsers store settings and presets separately for each port, so keep using the same one to retain them.

## Tests

The tests use the test runner built into [Node.js](https://nodejs.org), so there are no packages to install. Run all of them from the repo folder with:

```sh
node --test
```

To run one file, add its name, e.g. `node --test video-export.test.js`.

| File | What it checks |
| --- | --- |
| `video-export.test.js` | Time formats, frame rates and timing, end hold, timer and split rendering, MOV structure and conversion requests, and MP4 recording and cancellation |
| `settings.test.js` | Saving and restoring settings, handling corrupt or unavailable browser storage, loading presets and resetting to defaults |
| `presets.test.js` | Saving, updating, renaming, deleting and restoring presets, and handling storage failures |
| `slider-values.test.js` | Keeping the split name–time gap slider and its number field synchronised |
| `playback.test.js` | Start delay, stopping, resetting and resuming the timer at different speeds |
| `font-preview.test.js` | Previewing fonts as they are highlighted in the font menu |

The tests simulate the browser and server, so they don't check real MP4 recording or FFmpeg encoding.

## Credits

- Based on [Stopwatch_timer](https://github.com/capwan/Stopwatch_timer) by Rahman Samadzade
- Developed by Cameron Stollery, with contributions from TommyCherry
- 7-segment and 14-segment fonts: [DSEG](https://www.keshikan.net/fonts-e.html) by keshikan
- Font menus: [Tom Select](https://tom-select.js.org)
- Other online fonts are loaded from [Google Fonts](https://fonts.google.com)

## Licence

This project is available under the [MIT License](LICENSE). The DSEG fonts in the `fonts` folder are licensed separately under the [SIL Open Font License 1.1](fonts/DSEG-LICENSE.txt).
