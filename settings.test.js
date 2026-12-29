const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('settings.js', 'utf8');

function page(storage) {
    const controls = [
        { id: 'font-size', type: 'range', value: '112', min: '16', max: '400' },
        { id: 'fit-final-time', type: 'checkbox', checked: true },
        { id: 'padding-horizontal', type: 'range', value: '32', min: '0', max: '400', disabled: true },
        { id: 'padding-vertical', type: 'range', value: '37', min: '0', max: '400' },
        { id: 'shape-width', type: 'range', value: '400', min: '1', max: '4000' },
        { id: 'shape-height', type: 'range', value: '400', min: '1', max: '4000' },
        { id: 'offset-x', type: 'range', value: '0', min: '-1000', max: '1000' },
        { id: 'offset-y', type: 'range', value: '0', min: '-1000', max: '1000' },
        { id: 'textcolour', type: 'color', value: '#ff0000' },
        { id: 'reverse-text', type: 'checkbox', checked: false },
        { id: 'text-opacity', type: 'range', value: '100', min: '0', max: '100' },
        { id: 'split-background-colour', type: 'color', value: '#000000' },
        { id: 'split-background-opacity', type: 'range', value: '100', min: '0', max: '100' },
        { id: 'split-corner-radius', type: 'range', value: '12', min: '0', max: '2000' },
        { id: 'video-format', tagName: 'SELECT', value: 'mov', options: [{ value: 'mov' }, { value: 'mp4' }] }
    ].map(c => ({ tagName: 'INPUT', validity: { valid: true }, closest: () => true, ...c }));
    const elements = Object.fromEntries(controls.map(c => [c.id, c]));
    for (const id of ['bold-toggle', 'italic-toggle']) {
        let active = id === 'italic-toggle';
        elements[id] = { setAttribute() {}, classList: { contains: () => active, toggle: (_, value) => { active = value; } } };
    }
    elements['settings-status'] = {};
    const events = {};
    const window = { addEventListener(type, callback) { events[type] = callback; } };
    const document = {
        querySelectorAll: () => controls,
        getElementById: id => elements[id],
        addEventListener(type, callback) { events[type] = callback; }
    };
    vm.runInNewContext(source, { document, window, localStorage: storage });
    return { elements, events, window, controls };
}

test('settings round-trip includes disabled fields, toggles and hidden lock ratios', () => {
    let saved;
    const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
    const first = page(storage);
    first.elements['font-size'].value = '200';
    first.elements['fit-final-time'].checked = false;
    first.elements['padding-horizontal'].value = '75.5';
    first.elements.textcolour.value = '#123456';
    first.elements['video-format'].value = 'mp4';
    first.elements['bold-toggle'].classList.toggle('active', true);
    first.elements['italic-toggle'].classList.toggle('active', false);
    first.window.TimerSettings.registerState('videoRatio', () => 16 / 9);
    first.events.input({ target: first.controls[0] });
    const next = page(storage);
    for (const control of first.controls) {
        assert.equal(next.elements[control.id][control.type === 'checkbox' ? 'checked' : 'value'], control[control.type === 'checkbox' ? 'checked' : 'value']);
    }
    assert.equal(next.elements['bold-toggle'].classList.contains('active'), true);
    assert.equal(next.elements['italic-toggle'].classList.contains('active'), false);
    assert.equal(next.window.TimerSettings.state.videoRatio, 16 / 9);
});

test('corrupt or unavailable storage leaves usable defaults', () => {
    const broken = page({ getItem: () => '{broken', setItem() { throw new Error('blocked'); } });
    assert.equal(broken.elements['font-size'].value, '112');
    assert.doesNotThrow(() => broken.events.pagehide());
    assert.match(broken.elements['settings-status'].textContent, /could not be saved/);
    const invalid = page({ getItem: () => JSON.stringify({ controls: { 'font-size': '-1', 'video-format': 'invalid', textcolour: 'invalid' } }) });
    assert.equal(invalid.elements['font-size'].value, '112');
    assert.equal(invalid.elements['video-format'].value, 'mov');
    assert.equal(invalid.elements.textcolour.value, '#ff0000');
});

test('loading a preset survives pagehide and restores its values on reload', () => {
    let saved;
    const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
    const current = page(storage);
    let reloaded = false;
    current.window.location = { reload() { reloaded = true; } };
    current.window.TimerSettings.loadSnapshot({ controls: { 'font-size': '240' }, toggles: { 'bold-toggle': true }, state: { videoRatio: 1 } });
    current.events.pagehide();
    assert.equal(reloaded, true);
    const next = page(storage);
    assert.equal(next.elements['font-size'].value, '240');
    assert.equal(next.elements['bold-toggle'].classList.contains('active'), true);
    assert.equal(next.window.TimerSettings.state.videoRatio, 1);
});

test('reset restores standard defaults and clears saved lock state without touching presets', () => {
    const data = new Map([
        ['cubing-video-timer.settings.v1', JSON.stringify({ controls: { 'font-size': '300', 'fit-final-time': false }, toggles: { 'bold-toggle': true, 'italic-toggle': false }, state: { videoRatio: 2 } })],
        ['cubing-video-timer.presets.v1', 'named presets remain here']
    ]);
    const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
    const current = page(storage);
    current.window.location = { reload() {} };
    current.window.TimerSettings.resetDefaults();
    current.events.pagehide();
    const next = page(storage);
    assert.equal(next.elements['font-size'].value, '112');
    assert.equal(next.elements['fit-final-time'].checked, true);
    assert.equal(next.elements['bold-toggle'].classList.contains('active'), false);
    assert.equal(next.elements['italic-toggle'].classList.contains('active'), true);
    assert.equal(Object.keys(next.window.TimerSettings.state).length, 0);
    assert.equal(data.get('cubing-video-timer.presets.v1'), 'named presets remain here');
});

test('older saved settings carry the timer background over to splits once', () => {
    const load = controls => page({ getItem: () => JSON.stringify({ controls }), setItem() {} }).elements;
    const older = load({ bgcolour: '#123456', 'background-opacity': '40', 'split-size': '16' });
    assert.equal(older['split-background-colour'].value, '#123456');
    assert.equal(older['split-background-opacity'].value, '40');
    assert.equal(older['split-corner-radius'].value, '8');
    const current = load({ bgcolour: '#123456', 'background-opacity': '40', 'split-background-colour': '#abcdef',
        'split-background-opacity': '70', 'split-corner-radius': '0' });
    assert.equal(current['split-background-colour'].value, '#abcdef');
    assert.equal(current['split-background-opacity'].value, '70');
    assert.equal(current['split-corner-radius'].value, '0');
});

test('older cut-out strength converts to text opacity once', () => {
    let saved;
    const load = settings => page({ getItem: () => JSON.stringify(settings), setItem: (_, value) => { saved = value; } });
    const opacity = settings => load(settings).elements['text-opacity'].value;
    assert.equal(opacity({ controls: { 'reverse-text': true, 'text-opacity': '100' } }), '0');
    assert.equal(opacity({ controls: { 'reverse-text': true, 'text-opacity': '30' } }), '70');
    assert.equal(opacity({ controls: { 'reverse-text': true } }), '0');
    assert.equal(opacity({ controls: { 'reverse-text': false, 'text-opacity': '30' } }), '30');
    load({ controls: { 'reverse-text': true, 'text-opacity': '30' } }).events.pagehide();
    assert.equal(opacity(JSON.parse(saved)), '70');
});

test('older spacing converts to fitted padding, or to exact dimensions and offsets', () => {
    let saved;
    const load = settings => page({ getItem: () => JSON.stringify(settings), setItem: (_, value) => { saved = value; } });
    const read = current => Object.fromEntries(['fit-final-time', 'padding-horizontal', 'padding-vertical', 'shape-width', 'shape-height', 'offset-x', 'offset-y']
        .map(id => [id, id === 'fit-final-time' ? current.elements[id].checked : Number(current.elements[id].value)]));
    const old = { 'background-shape': 'rectangle', 'custom-dimensions': false, 'lock-spacing-ratio': true, 'shape-width': '300', 'shape-height': '200',
        'padding-top': '10', 'padding-right': '20', 'padding-bottom': '30', 'padding-left': '60', 'border-style': 'solid', 'border-width': '5' };
    const fitted = load({ controls: old });
    assert.deepEqual(read(fitted), { 'fit-final-time': true, 'padding-horizontal': 40, 'padding-vertical': 20,
        'shape-width': 300, 'shape-height': 200, 'offset-x': 0, 'offset-y': 0 });
    assert.equal(fitted.window.TimerSettings.state.lineHeightSpacing, true);
    const custom = read(load({ controls: { ...old, 'custom-dimensions': true } }));
    assert.deepEqual([custom['fit-final-time'], custom['shape-width'], custom['shape-height'], custom['offset-x'], custom['offset-y']], [false, 300, 200, 20, -10]);
    const enlarged = read(load({ controls: { ...old, 'custom-dimensions': true, 'shape-width': '50' } }));
    assert.equal(enlarged['shape-width'], 90, 'keeps the size that spacing and border used to force');
    const oval = read(load({ controls: { ...old, 'background-shape': 'oval' } }));
    assert.deepEqual([oval['fit-final-time'], oval['shape-width'], oval['offset-x'], oval['offset-y']], [false, 300, 0, 0]);

    load({ controls: { ...old, 'custom-dimensions': true } }).events.pagehide();
    const stored = JSON.parse(saved);
    assert.equal(Object.keys(stored.controls).some(id => /^(custom-dimensions|lock-spacing-ratio|padding-(top|right|bottom|left))$/.test(id)), false);
    const reloaded = load(stored);
    assert.deepEqual(read(reloaded), custom, 'converts only once');
    assert.equal(reloaded.window.TimerSettings.state.lineHeightSpacing, undefined);
});
