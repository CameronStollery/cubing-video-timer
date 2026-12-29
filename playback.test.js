const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('script.js', 'utf8');

// Run script.js against a minimal page and a clock that only moves when told to.
function page(values = {}) {
    const defaults = { delay: '0', stopTimerHours: '0', stopTimerMinutes: '0', stopTimerSeconds: '50',
        speedmult: '1', textcolour: '#ff0000', bgcolour: '#000000', ...values };
    const elements = {};
    function element(id) {
        const listeners = {};
        const classes = new Set();
        return {
            value: defaults[id] ?? '0', selectedIndex: 2, checked: false, disabled: false, dataset: {},
            style: { setProperty() {} },
            classList: { contains: name => classes.has(name), toggle: name => classes.has(name) ? classes.delete(name) : classes.add(name) },
            addEventListener(type, callback) { (listeners[type] ??= []).push(callback); },
            fire(type) { for (const callback of listeners[type] ?? []) callback(); },
            // Like a real button, ignore clicks while disabled.
            click() { if (!this.disabled) this.fire('click'); }
        };
    }
    const get = id => elements[id] ??= element(id);
    let now = 1000000;
    let nextId = 1;
    const intervals = new Map();
    vm.runInNewContext(source, {
        document: { getElementById: get }, window: {}, Date: { now: () => now },
        setInterval(callback, period) { intervals.set(nextId, { callback, period, due: now + period }); return nextId++; },
        clearInterval(id) { intervals.delete(id); }
    });
    return {
        get, intervals,
        elapsed: () => Number(get('timer').dataset.elapsed),
        set(id, value) { get(id).value = value; get(id).fire('input'); get(id).fire('change'); },
        advance(milliseconds) {
            for (const end = now + milliseconds; now < end;) {
                now++;
                for (const [id, interval] of [...intervals]) {
                    if (!intervals.has(id) || now < interval.due) continue;
                    interval.due = now + interval.period;
                    interval.callback();
                }
            }
        }
    };
}

function near(actual, expected, tolerance = 25) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

test('the timer waits for the start delay, then finishes on exactly the stop time', () => {
    const { get, intervals, elapsed, advance } = page({ delay: '1', stopTimerSeconds: '2.34' });
    get('start').click();
    advance(900);
    assert.equal(elapsed(), 0);
    advance(600);
    near(elapsed(), 500);
    advance(3000);
    assert.equal(elapsed(), 2340);
    assert.equal(get('start').disabled, true);
    assert.equal(intervals.size, 0);
});

for (const button of ['stop', 'reset']) {
    test(`${button} cancels a pending start delay and allows a new start`, () => {
        const { get, intervals, elapsed, advance } = page({ delay: '1' });
        get('start').click();
        advance(500);
        get(button).click();
        assert.equal(intervals.size, 0);
        advance(5000);
        assert.equal(elapsed(), 0);
        assert.equal(get('start').disabled, false);
        // The new start waits for the full delay again.
        get('start').click();
        advance(900);
        assert.equal(elapsed(), 0);
        advance(600);
        near(elapsed(), 500);
    });
}

test('changing the timing during the start delay cancels it', () => {
    const { intervals, get, set, elapsed, advance } = page({ delay: '1' });
    get('start').click();
    advance(500);
    set('speedmult', '2');
    advance(5000);
    assert.equal(intervals.size, 0);
    assert.equal(elapsed(), 0);
    assert.equal(get('start').disabled, false);
});

test('pressing start twice during the delay runs only one timer', () => {
    const { get, intervals, elapsed, advance } = page({ delay: '1' });
    get('start').click();
    assert.equal(get('start').disabled, true);
    assert.equal(get('stop').disabled, false);
    advance(100);
    get('start').click();
    advance(1500);
    assert.equal(intervals.size, 1);
    get('stop').click();
    const stopped = elapsed();
    advance(1000);
    assert.equal(elapsed(), stopped);
});

for (const speed of [0.5, 1, 2, 10]) {
    test(`resuming at ${speed}x speed continues from the stopped time`, () => {
        const { get, elapsed, advance } = page({ speedmult: String(speed) });
        get('start').click();
        advance(1000);
        get('stop').click();
        const stopped = elapsed();
        near(stopped, 1000 * speed, 25 * speed);
        advance(3000);
        assert.equal(elapsed(), stopped);
        get('start').click();
        advance(100);
        near(elapsed(), stopped + 100 * speed, 25 * speed);
        // A second pause and resume must not drift either.
        get('stop').click();
        const again = elapsed();
        get('start').click();
        advance(100);
        near(elapsed(), again + 100 * speed, 25 * speed);
    });
}

test('a blank speed leaves the timer at zero', () => {
    const { get, elapsed, advance } = page({ speedmult: '' });
    get('start').click();
    advance(500);
    assert.equal(elapsed(), 0);
});

test('resuming skips the start delay, but starting after a reset does not', () => {
    const { get, elapsed, advance } = page({ delay: '1' });
    get('start').click();
    advance(2000);
    get('stop').click();
    const stopped = elapsed();
    near(stopped, 1000);
    get('start').click();
    advance(100);
    near(elapsed(), stopped + 100);
    get('reset').click();
    get('start').click();
    advance(900);
    assert.equal(elapsed(), 0);
    advance(600);
    near(elapsed(), 500);
});
