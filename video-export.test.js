const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeMov, formatTime, frameTime, drawFrame, frameRate, mp4MimeType, recordMp4 } = require('./video-export.js');

test('optical digit placement centers narrow and overhanging glyphs without changing cell width', () => {
    const { digitOffset } = require('./video-export.js');
    for (const metrics of [
        { actualBoundingBoxLeft: -70, actualBoundingBoxRight: 84 },
        { actualBoundingBoxLeft: 4, actualBoundingBoxRight: 90 },
        { actualBoundingBoxLeft: 0, actualBoundingBoxRight: 84 }
    ]) {
        const offset = digitOffset(metrics, 84);
        const left = offset - metrics.actualBoundingBoxLeft;
        const right = offset + metrics.actualBoundingBoxRight;
        assert.equal((left + right) / 2, 42);
    }
});

test('every numeral is optically centered in a stable cell', () => {
    const { alignedDigitOffset } = require('./video-export.js');
    const ctx = { measureText(char) {
        return char === '1'
            ? { width: 100, actualBoundingBoxLeft: -80, actualBoundingBoxRight: 100 }
            : { width: 100, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 100 };
    } };
    for (const text of ['1', '11', '10', '01', '1.11', '11:11:11.111']) {
        [...text].forEach((char, index) => {
            if (!/[0-9]/.test(char)) return;
            const metrics = ctx.measureText(char);
            const offset = alignedDigitOffset(ctx, char, 100);
            const inkCenter = index * 100 + offset +
                (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2;
            assert.equal(inkCenter, index * 100 + 50, text);
        });
    }
});

test('all 24 minimum formats and rollover boundaries', () => {
    const whole = ['0', '00', '0:00', '00:00', '0:00:00', '00:00:00'];
    for (let format = 0; format < 24; format++) {
        const precision = format % 4;
        assert.equal(formatTime(0, format), whole[Math.floor(format / 4)] + (precision ? '.' + '0'.repeat(precision) : ''));
    }
    assert.equal(formatTime(9999, 2), '9.99');
    assert.equal(formatTime(10000, 2), '10.00');
    assert.equal(formatTime(60000, 2), '1:00.00');
    assert.equal(formatTime(3600000, 2), '1:00:00.00');
    assert.equal(formatTime(6250, 3), '6.250');
});

test('export includes delay, speed and exact stop time', () => {
    assert.equal(frameTime(29, 30, 1, 6250, 2), 0);
    assert.equal(frameTime(60, 30, 1, 6250, 2), 2000);
    assert.equal(frameTime(200, 30, 1, 6250, 2), 6250);
});

function atoms(buffer, start = 0, end = buffer.length) {
    const result = [];
    while (start < end) {
        const length = buffer.readUInt32BE(start);
        assert.ok(length >= 8 && start + length <= end);
        result.push({ name: buffer.toString('ascii', start + 4, start + 8), start, end: start + length });
        start += length;
    }
    assert.equal(start, end);
    return result;
}

test('MOV sample offsets, dimensions, timing and RGBA sample description', async () => {
    const frames = [new Blob(['frame-one']), new Blob(['second-frame'])];
    const movie = makeMov(frames, 320, 180, 30);
    const buffer = Buffer.from(await movie.arrayBuffer());
    const top = atoms(buffer);
    assert.deepEqual(top.map(a => a.name), ['ftyp', 'mdat', 'moov']);
    const descend = (parent, name) => atoms(buffer, parent.start + 8, parent.end).find(a => a.name === name);
    const moov = top[2];
    const mvhd = descend(moov, 'mvhd');
    assert.equal(buffer.readUInt32BE(mvhd.start + 20), 30);
    assert.equal(buffer.readUInt32BE(mvhd.start + 24), 2);
    const stbl = descend(descend(descend(descend(moov, 'trak'), 'mdia'), 'minf'), 'stbl');
    const stco = descend(stbl, 'stco');
    assert.equal(buffer.readUInt32BE(stco.start + 16), top[1].start + 8);
    assert.equal(buffer.readUInt32BE(stco.start + 20), top[1].start + 8 + frames[0].size);
    const stsd = descend(stbl, 'stsd');
    const sample = stsd.start + 16;
    assert.equal(buffer.toString('ascii', sample + 4, sample + 8), 'png ');
    assert.equal(buffer.readUInt16BE(sample + 32), 320);
    assert.equal(buffer.readUInt16BE(sample + 34), 180);
    assert.equal(buffer.readUInt16BE(sample + 82), 32);
    assert.equal(buffer.toString('ascii', top[1].start + 8, top[1].end), 'frame-onesecond-frame');
});

test('preview/export renderer centers shapes, uses borders and supports text-only output', () => {
    const calls = [];
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, setLineDash() {}, fillText() {}, strokeText() {},
        ellipse: (...args) => calls.push(['ellipse', ...args]),
        roundRect: (...args) => calls.push(['rect', ...args]),
        fill: () => calls.push(['fill']), stroke: () => calls.push(['stroke'])
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px sans-serif', size: 20,
        padding: { x: 0, y: 0 },
        includeShape: true, custom: true, oval: true, shapeWidth: 200, shapeHeight: 100,
        radius: 12, borderWidth: 4, borderStyle: 'solid', borderColour: '#fff', background: '#000',
        colour: '#f00', stroke: 0, strokeColour: '#fff'
    };
    drawFrame(canvas, '0.00', settings);
    assert.deepEqual(calls[0].slice(0, 5), ['ellipse', 320, 240, 100, 50]);
    assert.ok(calls.some(c => c[0] === 'stroke'));
    calls.length = 0;
    drawFrame(canvas, '0.00', { ...settings, oval: false });
    assert.deepEqual(calls[0], ['rect', 220, 190, 200, 100, 12]);
    calls.length = 0;
    drawFrame(canvas, '0.00', { ...settings, includeShape: false });
    assert.deepEqual(calls, []);
    const bounds = drawFrame(canvas, '0.00', { ...settings, shapeWidth: 1000 });
    assert.ok(bounds.width > canvas.width, 'oversize shapes are reported for cropping warnings');
});

test('stop time reserves room so the background and decimal point stay still as digits appear', () => {
    let rects = [], glyphs = [];
    const ctx = {
        measureText: char => ({ width: /[.:]/.test(char) ? 4 : 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, setLineDash() {}, strokeText() {}, fill() {}, stroke() {},
        fillText: (char, x) => glyphs.push([char, x]),
        roundRect: (...args) => rects.push(args)
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px sans-serif', size: 20,
        padding: { x: 20, y: 5 }, includeShape: true,
        radius: 0, borderWidth: 0, borderStyle: 'none', background: '#000', colour: '#f00', stroke: 0
    };
    const draw = (text, extra) => {
        rects = []; glyphs = [];
        const bounds = drawFrame(canvas, text, { ...settings, ...extra });
        return { bounds, rect: rects[0], glyphs, decimal: glyphs.find(([char]) => char === '.')[1] };
    };
    for (const size of [{}, { custom: true, shapeWidth: 300, shapeHeight: 100 }]) {
        const frames = ['0.00', '9.99', '10.00', '59.99', '1:00.00'].map(text => draw(text, { ...size, endText: '1:00.00' }));
        for (const frame of frames) {
            assert.equal(frame.decimal, frames[0].decimal);
            assert.deepEqual(frame.rect, frames[0].rect);
            assert.deepEqual(frame.bounds, frames[0].bounds);
        }
    }
    // One extra digit widens the background by one digit, all of it to the left of the text.
    const short = draw('0.00', { endText: '6.25' });
    const long = draw('0.00', { endText: '36.00' });
    assert.equal(long.rect[2] - short.rect[2], 10);
    assert.equal(short.glyphs[0][1] - short.rect[0], settings.padding.x);
    assert.equal(long.glyphs[0][1] - long.rect[0], settings.padding.x + 10);
});

test('fitted backgrounds pad the visible digits, and ovals enclose the padded time', () => {
    const { timerLayout } = require('./video-export.js');
    const ctx = { measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }) };
    const settings = { font: '20px Arial', endText: '10', padding: { x: 30, y: 7 }, borderStyle: 'solid', borderWidth: 4,
        custom: false, offset: { x: 50, y: 50 } };
    const rectangle = timerLayout(ctx, '5', settings);
    assert.deepEqual([rectangle.width, rectangle.height], [20 + 60 + 8, 20 + 14 + 8]);
    assert.equal(rectangle.baseline, 5, 'visible digits are vertically centred');
    assert.equal(rectangle.textLeft, 0, 'offsets do not apply to a fitted background');
    const oval = timerLayout(ctx, '5', { ...settings, oval: true });
    const corner = (40 / (oval.width / 2 - 4)) ** 2 + (17 / (oval.height / 2 - 4)) ** 2;
    assert.ok(Math.abs(corner - 1) < 1e-9, 'padded corners touch the inside of the curve');
});

test('custom dimensions are exact, and offsets only move the text', () => {
    const { timerLayout } = require('./video-export.js');
    const ctx = { measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }) };
    const settings = { font: '20px Arial', endText: '10', padding: { x: 400, y: 400 }, borderStyle: 'none',
        custom: true, shapeWidth: 50, shapeHeight: 30 };
    const centred = timerLayout(ctx, '10', { ...settings, offset: { x: 0, y: 0 } });
    const moved = timerLayout(ctx, '10', { ...settings, offset: { x: 200, y: -60 } });
    for (const layout of [centred, moved]) assert.deepEqual([layout.width, layout.height], [50, 30]);
    assert.deepEqual([moved.textLeft - centred.textLeft, moved.baseline - centred.baseline], [200, -60]);
});

test('common FPS values include exact fractional MOV time bases', async () => {
    for (const value of ['23.976', '24', '25', '29.97', '30', '48', '50', '59.94', '60', '120']) {
        const rate = frameRate(value);
        const data = Buffer.from(await makeMov([new Blob(['sample'])], 64, 64, value).arrayBuffer());
        const mvhd = data.indexOf('mvhd') - 4;
        const stts = data.indexOf('stts') - 4;
        assert.equal(data.readUInt32BE(mvhd + 20), rate.numerator);
        assert.equal(data.readUInt32BE(mvhd + 24), rate.denominator);
        assert.equal(data.readUInt32BE(stts + 20), rate.denominator);
    }
    assert.equal(frameRate('29.97').fps, 30000 / 1001);
    assert.throws(() => frameRate('0'));
});

test('ten-minute 120 fps MOV does not overflow argument limits', () => {
    assert.ok(makeMov(Array(72001).fill(new Blob(['x'])), 64, 64, 120).size > 72001);
});

test('MP4 detects support, returns the correct MIME, and cleans up on success and cancellation', async () => {
    const original = global.MediaRecorder;
    let stoppedTracks = 0;
    let capturedFps;
    const canvas = { captureStream(fps) {
        capturedFps = fps;
        return { getTracks: () => [{ stop() { stoppedTracks++; } }] };
    } };
    try {
        global.MediaRecorder = undefined;
        assert.equal(mp4MimeType(), null);
        await assert.rejects(recordMp4(canvas, {}), /not supported/);
        global.MediaRecorder = class {
            static isTypeSupported(type) { return type === 'video/mp4' || type === 'video/mp4;codecs=avc1'; }
            state = 'inactive';
            start() { this.state = 'recording'; }
            stop() {
                this.state = 'inactive';
                queueMicrotask(() => {
                    this.ondataavailable({ data: new Blob(['test encoded bytes']) });
                    this.onstop();
                });
            }
        };
        assert.equal(mp4MimeType(), 'video/mp4;codecs=avc1');
        let draws = 0;
        const options = { fps: 60, duration: 0.001, draw: () => draws++, isCancelled: () => false, onProgress() {} };
        const movie = await recordMp4(canvas, options);
        assert.equal(movie.type, 'video/mp4');
        assert.ok(movie.size > 0);
        assert.ok(draws >= 2);
        assert.equal(capturedFps, 60);
        assert.equal(stoppedTracks, 1);
        await assert.rejects(recordMp4(canvas, { ...options, isCancelled: () => true }), /cancelled/);
        assert.equal(stoppedTracks, 2);
        global.MediaRecorder = class { static isTypeSupported(type) { return type === 'video/mp4'; } };
        assert.equal(mp4MimeType(), null, 'generic MP4 support must not silently select VP9');
        global.MediaRecorder = class {
            static isTypeSupported() { return true; }
            constructor() { throw new Error('Encoder unavailable'); }
        };
        await assert.rejects(recordMp4(canvas, options), /Encoder unavailable/);
        assert.equal(stoppedTracks, 3);
    } finally {
        global.MediaRecorder = original;
    }
});

test('MOV conversion sends contiguous bytes and retries an interrupted transfer', async () => {
    const { convertMov } = require('./video-export.js');
    const input = new Blob(['frame1', 'frame2']);
    const output = new Blob(['converted'], { type: 'video/quicktime' });
    let calls = 0;
    const result = await convertMov(input, new AbortController().signal, async (url, options) => {
        assert.equal(url, '/api/mov');
        assert.ok(options.body instanceof ArrayBuffer);
        assert.equal(new TextDecoder().decode(options.body), 'frame1frame2');
        calls++;
        if (calls === 1) throw new TypeError('Failed to fetch');
        return { ok: true, blob: async () => output };
    });
    assert.equal(calls, 2);
    assert.equal(result, output);
});

test('MOV conversion reports errors and respects cancellation', async () => {
    const { convertMov } = require('./video-export.js');
    const input = new Blob(['frames']);
    const controller = new AbortController();
    await assert.rejects(convertMov(input, controller.signal, async () => {
        throw new TypeError('Failed to fetch');
    }), /connection.*interrupted/);
    await assert.rejects(convertMov(input, controller.signal, async () => ({
        ok: false, json: async () => ({ error: 'Encoder failed' })
    })), /Encoder failed/);
    controller.abort();
    await assert.rejects(convertMov(input, controller.signal, async () => {
        assert.fail('Cancelled exports must not upload');
    }), /cancelled/);
});

test('end hold controls export length independently of timer speed', () => {
    const { exportTiming } = require('./video-export.js');
    for (const fps of [24, 30, 60, 30000 / 1001]) {
        for (const hold of [0, 0.1, 1, 5, 60]) {
            const { duration, count } = exportTiming(2, 6250, 2, hold, fps);
            const firstFinal = Math.ceil((2 + 6.25 / 2) * fps);
            assert.equal(count - firstFinal, Math.max(1, Math.ceil(hold * fps)));
            assert.equal(duration, count / fps);
            assert.equal(frameTime(count - 1, fps, 2, 6250, 2), 6250);
        }
    }
    assert.equal(exportTiming(0, 0, 1, 0, 30).count, 1);
});

test('splits reveal at elapsed milestones and reserve stable space below the main timer', () => {
    const calls = [];
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, setLineDash() {}, strokeText() {}, save() {}, restore() {},
        roundRect: (...args) => calls.push(['rect', ...args]),
        fill() {}, fillText: (...args) => calls.push(['text', ...args])
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px sans-serif', size: 20, padding: { x: 0, y: 0 },
        includeShape: true, custom: true, shapeWidth: 200, shapeHeight: 100, radius: 12,
        borderStyle: 'none', background: '#000', colour: '#f00', stroke: 0,
        splits: [{ name: 'Cross', time: 0 }, { name: 'F2L', time: 1500 }], stopTime: 5500, splitsBackground: true
    };
    const before = drawFrame(canvas, '1', { ...settings, elapsed: 1499 });
    const geometry = calls.filter(c => c[0] === 'rect');
    assert.equal(calls.filter(c => c[1] === '—').length, 2);
    calls.length = 0;
    const after = drawFrame(canvas, '1', { ...settings, elapsed: 1500 });
    assert.deepEqual(before, after);
    assert.deepEqual(calls.filter(c => c[0] === 'rect'), geometry);
    assert.ok(calls.some(c => c[1] === '1.50'));
    assert.equal(calls.filter(c => c[1] === '—').length, 1);
    assert.ok(geometry[1][2] > geometry[0][2] + geometry[0][4]);
    calls.length = 0;
    drawFrame(canvas, '4', { ...settings, elapsed: 5500, splitsBackground: false });
    assert.equal(calls.filter(c => c[0] === 'rect').length, 1);
    assert.ok(calls.some(c => c[1] === '4.00'));
    calls.length = 0;
    const paddedBounds = drawFrame(canvas, '4', { ...settings,
        splitPadding: { top: 30, right: 70, bottom: 50, left: 90 }
    });
    const paddedPanel = calls.filter(c => c[0] === 'rect')[1];
    const paddedName = calls.find(c => c[0] === 'text' && c[1] === 'Cross');
    assert.equal(paddedName[2] - paddedPanel[1], 90, 'left padding positions the name within the panel');
    assert.equal(paddedName[3] - paddedPanel[2], 30 + Math.ceil(14 * 1.8) / 2);
    assert.equal(paddedPanel[3] - geometry[1][3], (90 + 70) - 32);
    assert.equal(paddedBounds.height - after.height, (30 + 50) - 20);
    calls.length = 0;
    drawFrame(canvas, '4', { ...settings, splitPadding: { top: 0, right: 0, bottom: 0, left: 0 } });
    const tightPanel = calls.filter(c => c[0] === 'rect')[1];
    const tightName = calls.find(c => c[0] === 'text' && c[1] === 'Cross');
    assert.equal(tightName[2], tightPanel[1], 'zero padding reaches the content edge');
    assert.ok(tightPanel[3] < settings.shapeWidth, 'split padding is independent of main timer width');
    const strokes = [];
    ctx.stroke = function() { strokes.push({ colour: this.strokeStyle, width: this.lineWidth, cap: this.lineCap }); };
    const noShapeBounds = drawFrame(canvas, '4', { ...settings, includeShape: false });
    for (const borderStyle of ['none', 'solid', 'dashed', 'dotted', 'double']) {
        strokes.length = 0;
        const bordered = drawFrame(canvas, '4', { ...settings, includeShape: false,
            borderStyle, borderWidth: 6, borderColour: '#123456'
        });
        assert.equal(strokes.length, borderStyle === 'none' ? 0 : borderStyle === 'double' ? 2 : 1);
        assert.ok(strokes.every(stroke => stroke.colour === '#123456'));
        if (borderStyle === 'dotted') assert.equal(strokes[0].cap, 'round');
        assert.equal(bordered.height, noShapeBounds.height + (borderStyle === 'none' ? 0 : 12));
        strokes.length = 0;
        drawFrame(canvas, '4', { ...settings, includeShape: false, splitsBackground: false,
            borderStyle, borderWidth: 6, borderColour: '#123456'
        });
        assert.equal(strokes.length, 0, 'no split border when its background is disabled');
    }
    const positions = [];
    for (const columnGap of [0, 80, 400]) {
        calls.length = 0;
        const bounds = drawFrame(canvas, '4', { ...settings, elapsed: 5500,
            splitText: { size: 22, columnGap }
        });
        const name = calls.find(c => c[0] === 'text' && c[1] === 'Cross');
        const time = calls.find(c => c[0] === 'text' && c[1] === '1.50');
        positions.push(time[2] - name[2]);
        assert.ok(bounds.width >= time[2] - name[2] + 32, 'fit bounds include both columns and panel padding');
    }
    assert.equal(positions[1] - positions[0], 80);
    assert.equal(positions[2] - positions[0], 400);
    const styled = [];
    ctx.fillText = function(text) { styled.push({ text, font: this.font, colour: this.fillStyle, opacity: this.globalAlpha }); };
    const larger = drawFrame(canvas, '4', { ...settings, elapsed: 4000,
        splitText: { size: 40, font: 'italic 700 40px Georgia', colour: '#00ff00', opacity: .6 }
    });
    assert.deepEqual(styled.find(item => item.text === 'Cross'), {
        text: 'Cross', font: 'italic 700 40px Georgia', colour: '#00ff00', opacity: .6
    });
    assert.ok(larger.height > after.height, 'split font size expands the panel and fit bounds');
    for (const elapsed of [0, 1500, 4000]) {
        for (const opacity of [1, .4, 0]) {
            styled.length = 0;
            drawFrame(canvas, '0', { ...settings, elapsed,
                splitText: { size: 22, font: '22px Arial', colour: '#000000', opacity }
            });
            for (const name of ['Cross', 'F2L']) {
                const label = styled.find(item => item.text === name);
                assert.equal(label.colour, '#000000');
                assert.equal(label.opacity, opacity, 'pending and completed splits respect selected opacity');
            }
        }
    }
});

test('split timestamps are starts, with per-segment durations and a final stop boundary', () => {
    const { splitTimeLabels } = require('./video-export.js');
    const splits = [{ time: 0 }, { time: 9370 }];
    assert.deepEqual(splitTimeLabels(splits, 0, true, 15000), ['0.00', '—']);
    assert.deepEqual(splitTimeLabels(splits, 1234, true, 15000), ['1.23', '—']);
    assert.deepEqual(splitTimeLabels(splits, 9370, true, 15000), ['9.37', '0.00']);
    assert.deepEqual(splitTimeLabels(splits, 10000, true, 15000), ['9.37', '0.63']);
    assert.deepEqual(splitTimeLabels(splits, 18000, true, 15000), ['9.37', '5.63']);
    assert.deepEqual(splitTimeLabels(splits, 9000, false, 15000), ['—', '—']);
    assert.deepEqual(splitTimeLabels(splits, 10000, false, 15000), ['9.37', '—']);
    assert.deepEqual(splitTimeLabels(splits, 15000, false, 15000), ['9.37', '5.63']);
    assert.deepEqual(splitTimeLabels([{ time: 2000 }, { time: 8000 }], 1000, true, 6000), ['—', '—']);
    assert.deepEqual(splitTimeLabels([{ time: 2000 }, { time: 8000 }], 6000, true, 6000), ['4.00', '—']);
    assert.deepEqual(splitTimeLabels([{ time: 0 }, { time: 0 }], 0, true, 6000), ['0.00', '0.00']);
    assert.notDeepEqual(splitTimeLabels(splits, 1100, true, 15000), splitTimeLabels(splits, 1200, true, 15000));
});

test('linked split styling follows main timer changes without overwriting separate settings', () => {
    const { linkedSplitSettings } = require('./video-export.js');
    const original = {
        splitsMatchMain: true, size: 112, font: 'italic 700 112px Georgia', colour: '#ff0000',
        textOpacity: .4, padding: { x: 8, y: 6 }, includeShape: false,
        splitText: { size: 22, font: '22px Arial', colour: '#ffffff', opacity: 1, columnGap: 55 },
        splitPadding: { top: 10, right: 16, bottom: 10, left: 16 }, splitsBackground: true
    };
    const linked = linkedSplitSettings(original);
    assert.deepEqual(linked.splitText, { size: 112, font: original.font, colour: '#ff0000', opacity: .4, columnGap: 55 });
    assert.deepEqual(linked.splitPadding, { top: 6, right: 8, bottom: 6, left: 8 });
    assert.equal(linked.splitsBackground, false);
    assert.equal(linkedSplitSettings({ ...original, size: 200 }).splitText.size, 200);
    const unlinked = linkedSplitSettings({ ...original, splitsMatchMain: false });
    assert.equal(unlinked.splitText.size, 22);
    assert.equal(unlinked.splitsBackground, true);
    assert.equal(unlinked.splitPadding.top, 10);
});

test('linked splits render main font, stroke, custom shape and background visibility', () => {
    const shapes = [], texts = [], strokes = [];
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, setLineDash() {}, save() {}, restore() {}, fill() {}, stroke() {},
        roundRect: (...args) => shapes.push(['rect', ...args]),
        ellipse: (...args) => shapes.push(['oval', ...args]),
        fillText(text) { texts.push({ text, font: this.font, colour: this.fillStyle }); },
        strokeText(text) { strokes.push({ text, width: this.lineWidth, colour: this.strokeStyle }); }
    };
    const canvas = { width: 1000, height: 1000, getContext: () => ctx };
    const settings = {
        font: 'italic 700 40px Georgia', size: 40,
        colour: '#ff0000', stroke: 2, strokeColour: '#00ff00', textOpacity: 1,
        padding: { x: 40, y: 30 },
        custom: true, shapeWidth: 300, shapeHeight: 200, includeShape: true,
        borderStyle: 'solid', borderWidth: 4, borderColour: '#ffffff', radius: 32, background: '#000000',
        splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, elapsed: 5000,
        splitsMatchMain: true, splitText: { size: 22, font: '22px Arial', colour: '#ffffff' }
    };
    drawFrame(canvas, '5', settings);
    assert.deepEqual(texts.find(item => item.text === 'Cross'), { text: 'Cross', font: settings.font, colour: settings.colour });
    assert.deepEqual(strokes.find(item => item.text === 'Cross'), { text: 'Cross', width: 2, colour: '#00ff00' });
    assert.deepEqual(shapes[2].slice(3), [300, 200, 32]);
    shapes.length = 0;
    drawFrame(canvas, '5', { ...settings, oval: true });
    assert.ok(shapes.every(shape => shape[0] === 'oval'));
    assert.equal(shapes.length, 4);
    shapes.length = 0;
    drawFrame(canvas, '5', { ...settings, includeShape: false });
    assert.equal(shapes.length, 0);
});

test('linked split opacity and cut-out composite stroked text once per panel', () => {
    const composites = [], layerText = [];
    function context() {
        const stack = [];
        return {
            globalAlpha: 1, globalCompositeOperation: 'source-over',
            measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
            clearRect() {}, beginPath() {}, roundRect() {}, fill() {}, strokeText() {},
            save() { stack.push({ globalAlpha: this.globalAlpha, globalCompositeOperation: this.globalCompositeOperation }); },
            restore() { Object.assign(this, stack.pop()); },
            fillText(text) { layerText.push({ text, align: this.textAlign }); },
            drawImage() { composites.push({ alpha: this.globalAlpha, mode: this.globalCompositeOperation }); }
        };
    }
    const previous = global.OffscreenCanvas;
    global.OffscreenCanvas = class {
        constructor(width, height) { this.width = width; this.height = height; this.ctx = context(); }
        getContext() { return this.ctx; }
    };
    try {
        const ctx = context();
        const canvas = { width: 640, height: 480, getContext: () => ctx };
        const settings = {
            font: '20px Arial', size: 20, padding: { x: 0, y: 0 },
            includeShape: true, custom: false, radius: 10, borderStyle: 'none', background: '#000000',
            colour: '#ffffff', stroke: 2, strokeColour: '#ff0000', textOpacity: .4,
            splitsMatchMain: true, splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, elapsed: 5000
        };
        for (const reverse of [false, true]) {
            composites.length = 0;
            for (let frame = 0; frame < 2; frame++) drawFrame(canvas, '5', { ...settings, reverse });
            // Two panels over two frames. Cut-outs clear a full hole first, then tint it.
            const panel = reverse
                ? [{ alpha: 1, mode: 'destination-out' }, { alpha: .4, mode: 'lighter' }]
                : [{ alpha: .4, mode: 'source-over' }];
            assert.deepEqual(composites, [panel, panel, panel, panel].flat());
        }
        assert.ok(layerText.filter(item => item.text === '5').every(item => item.align === 'left'));
    } finally {
        if (previous === undefined) delete global.OffscreenCanvas;
        else global.OffscreenCanvas = previous;
    }
});

test('split borders are independent unless main styling is linked', () => {
    const strokes = [];
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, roundRect() {}, save() {}, restore() {}, fill() {}, fillText() {},
        setLineDash(dash) { this.dash = dash; },
        stroke() { strokes.push({ colour: this.strokeStyle, width: this.lineWidth, dash: this.dash }); }
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px Arial', size: 20, padding: { x: 0, y: 0 },
        includeShape: true, custom: true, shapeWidth: 200, shapeHeight: 100, radius: 10,
        borderStyle: 'solid', borderWidth: 2, borderColour: '#ff0000', background: '#000000', colour: '#ffffff', stroke: 0,
        splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, splitsBackground: true,
        splitBorder: { style: 'dashed', width: 6, colour: '#00ff00' }
    };
    drawFrame(canvas, '5', settings);
    assert.deepEqual(strokes, [
        { colour: '#ff0000', width: 2, dash: [] },
        { colour: '#00ff00', width: 6, dash: [18, 18] }
    ]);
    strokes.length = 0;
    drawFrame(canvas, '5', { ...settings, borderStyle: 'none' });
    assert.deepEqual(strokes, [{ colour: '#00ff00', width: 6, dash: [18, 18] }]);
    strokes.length = 0;
    drawFrame(canvas, '5', { ...settings, splitBorder: { ...settings.splitBorder, style: 'none' } });
    assert.deepEqual(strokes, [{ colour: '#ff0000', width: 2, dash: [] }]);
    strokes.length = 0;
    drawFrame(canvas, '5', { ...settings, splitsMatchMain: true });
    assert.deepEqual(strokes, Array(2).fill({ colour: '#ff0000', width: 2, dash: [] }));
    assert.equal(settings.splitBorder.width, 6, 'linking preserves independent settings');
});

test('split background colour and corner rounding are independent unless main styling is linked', () => {
    const panels = [];
    let radius;
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, save() {}, restore() {}, fillText() {},
        roundRect: (...args) => { radius = args[4]; },
        fill() { panels.push({ fill: this.fillStyle, radius }); }
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px Arial', size: 20, padding: { x: 0, y: 0 },
        includeShape: true, custom: true, shapeWidth: 200, shapeHeight: 100, radius: 10,
        borderStyle: 'none', background: 'rgba(0, 0, 0, 1)', colour: '#ffffff', stroke: 0,
        splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, splitsBackground: true,
        splitBackground: { fill: 'rgba(0, 255, 0, 0.5)', radius: 4 }
    };
    const main = { fill: 'rgba(0, 0, 0, 1)', radius: 10 };
    drawFrame(canvas, '5', settings);
    assert.deepEqual(panels, [main, { fill: 'rgba(0, 255, 0, 0.5)', radius: 4 }]);
    panels.length = 0;
    drawFrame(canvas, '5', { ...settings, splitBackground: { ...settings.splitBackground, radius: 0 } });
    assert.equal(panels[1].radius, 0, 'zero gives square corners');
    panels.length = 0;
    drawFrame(canvas, '5', { ...settings, splitsMatchMain: true });
    assert.deepEqual(panels, [main, main]);
    panels.length = 0;
    drawFrame(canvas, '5', { ...settings, splitsBackground: false });
    assert.deepEqual(panels, [main]);
});

test('border corners follow the background corners on every frame', () => {
    const strokes = [];
    let clips = 0;
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, setLineDash() {}, save() {}, restore() {}, fill() {}, fillText() {}, strokeText() {},
        clip() { clips++; },
        roundRect(...args) { this.radius = args[4]; },
        stroke() { strokes.push({ join: this.lineJoin, radius: this.radius }); }
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px Arial', size: 20, padding: { x: 0, y: 0 },
        includeShape: true, custom: true, shapeWidth: 200, shapeHeight: 100, radius: 0,
        borderStyle: 'solid', borderWidth: 20, borderColour: '#ffffff', background: '#000000', colour: '#ffffff', stroke: 2,
        splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, splitsBackground: true,
        splitBackground: { fill: '#000000', radius: 0 }, splitBorder: { style: 'solid', width: 20, colour: '#00ff00' }
    };
    for (let frame = 0; frame < 2; frame++) drawFrame(canvas, '5', settings);
    assert.deepEqual(strokes, Array(4).fill({ join: 'miter', radius: 0 }));
    assert.equal(clips, 0);
    drawFrame(canvas, '5', { ...settings, radius: 4, splitBackground: { fill: '#000000', radius: 4 } });
    assert.equal(clips, 2, 'slightly rounded corners trim a thick border to the background');
});

test('separate exports draw only the selected visual, centered with independent fit bounds', () => {
    const texts = [], shapes = [];
    const ctx = {
        measureText: () => ({ width: 10, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 5 }),
        clearRect() {}, beginPath() {}, save() {}, restore() {}, fill() {}, strokeText() {},
        fillText: (...args) => texts.push(args),
        roundRect: (...args) => shapes.push(args)
    };
    const canvas = { width: 640, height: 480, getContext: () => ctx };
    const settings = {
        font: '20px Arial', size: 20, padding: { x: 0, y: 0 },
        includeShape: true, custom: true, shapeWidth: 200, shapeHeight: 100, radius: 10,
        borderStyle: 'none', background: '#000000', colour: '#ffffff', stroke: 0,
        splits: [{ name: 'Cross', time: 0 }], stopTime: 5000, elapsed: 5000, splitsBackground: true
    };
    const combined = drawFrame(canvas, '9', settings);
    assert.ok(texts.some(item => item[0] === '9'));
    assert.ok(texts.some(item => item[0] === 'Cross'));
    texts.length = shapes.length = 0;
    const main = drawFrame(canvas, '9', { ...settings, exportVisual: 'main' });
    assert.deepEqual(texts.map(item => item[0]), ['9']);
    assert.equal(shapes.length, 1);
    assert.equal(shapes[0][1] + shapes[0][3] / 2, canvas.height / 2);
    assert.equal(main.height, 100);
    texts.length = shapes.length = 0;
    const splits = drawFrame(canvas, '9', { ...settings, exportVisual: 'splits' });
    assert.deepEqual(texts.map(item => item[0]), ['Cross', '5.00']);
    assert.equal(shapes.length, 1);
    assert.equal(shapes[0][1] + shapes[0][3] / 2, canvas.height / 2);
    assert.equal(shapes[0][0] + shapes[0][2] / 2, canvas.width / 2);
    assert.deepEqual(splits, { width: shapes[0][2], height: shapes[0][3] });
    assert.ok(splits.height < combined.height);
    texts.length = shapes.length = 0;
    drawFrame(canvas, '9', { ...settings, exportVisual: 'splits', elapsed: 0 });
    assert.deepEqual(texts.map(item => item[0]), ['Cross', '—']);
});
