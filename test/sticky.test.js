// The scenarios of react-sticky's own tests, run against real React
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<div></div>');
const { window } = dom;
Object.assign(global, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (!global.navigator) global.navigator = window.navigator;
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
global.cancelAnimationFrame = clearTimeout;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { renderToStaticMarkup } = require('react-dom/server');
const lib = require('..');
const { Sticky, StickyContainer } = lib;

const h = React.createElement;
const act = (fn) => React.act(async () => { await fn(); });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(props = {}, { strict = false, child } = {}) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const container = React.createRef();
  const sticky = React.createRef();
  const seen = [];
  const children = (p) => { seen.push(p); return child ? child(p) : h('header', { style: p.style }, 'title'); };
  const tree = h(StickyContainer, { ref: container }, h(Sticky, { ...props, ref: sticky, children }));
  await act(() => root.render(strict ? h(React.StrictMode, null, tree) : tree));
  return {
    host,
    seen,
    container: container.current,
    sticky: sticky.current,
    unmount: () => act(() => { root.unmount(); host.remove(); }),
  };
}

// jsdom has no layout, so the rectangles are set by hand
function measure(sticky, rect = { left: 10, width: 100, height: 100 }) {
  sticky.placeholder.getBoundingClientRect = () => rect;
  sticky.content.getBoundingClientRect = () => rect;
}

const send = (sticky, distanceFromTop, distanceFromBottom, eventSource = document.body) =>
  act(() => sticky.handleContainerEvent({ distanceFromTop, distanceFromBottom, eventSource }));

const fixed = { position: 'fixed', top: 0, left: 10, width: 100, transform: 'translateZ(0)' };

test('exports', async () => {
  assert.strictEqual(lib.default, Sticky);
  const esm = await import('../dist/index.mjs');
  assert.strictEqual(esm.default, Sticky);
  assert.strictEqual(esm.StickyContainer, StickyContainer);
});

test('throws outside a StickyContainer', () => {
  assert.throws(() => renderToStaticMarkup(h(Sticky, { children: () => h('div') })), /within StickyContainer/);
});

test('renders on the server', () => {
  const html = renderToStaticMarkup(
    h(StickyContainer, { className: 'c' }, h(Sticky, { children: () => h('header', null, 'x') })),
  );
  assert.strictEqual(html, '<div class="c"><div><div></div><header>x</header></div></div>');
});

test('becomes sticky and releases, with compensation', async () => {
  const view = await mount();
  const { sticky } = view;
  measure(sticky);
  assert.deepStrictEqual(sticky.state, { isSticky: false, wasSticky: false, style: {} });

  await send(sticky, 0, 1000);
  assert.deepStrictEqual(sticky.state.style, fixed);
  assert.strictEqual(sticky.state.distanceFromBottom, 900);
  assert.strictEqual(sticky.state.calculatedHeight, 100);
  assert.strictEqual(sticky.placeholder.style.paddingBottom, '100px');
  assert.strictEqual(sticky.content.style.position, 'fixed');

  await send(sticky, -2, 998);
  assert.strictEqual(sticky.state.wasSticky, true);

  await send(sticky, -901, 99);
  assert.strictEqual(sticky.state.style.top, -1);

  await send(sticky, 1, 1001);
  assert.deepStrictEqual(sticky.state.style, { transform: 'translateZ(0)' });
  assert.strictEqual(sticky.placeholder.style.paddingBottom, '0px');
  await view.unmount();
});

test('topOffset, bottomOffset and the disable options', async () => {
  let view = await mount({ topOffset: 1 });
  measure(view.sticky);
  await send(view.sticky, 0, 100);
  assert.strictEqual(view.sticky.state.isSticky, false);
  await send(view.sticky, -1, 99);
  assert.strictEqual(view.sticky.state.isSticky, true);
  await view.unmount();

  view = await mount({ bottomOffset: -50, disableCompensation: true, disableHardwareAcceleration: true });
  measure(view.sticky);
  await send(view.sticky, -1, 40);
  assert.strictEqual(view.sticky.state.isSticky, false);
  await send(view.sticky, -1, 60);
  assert.strictEqual(view.sticky.state.isSticky, true);
  assert.strictEqual(view.sticky.state.style.transform, undefined);
  assert.strictEqual(view.sticky.placeholder.style.paddingBottom, '0px');
  await view.unmount();
});

test('relative mode only follows the container', async () => {
  const view = await mount({ relative: true });
  const { sticky, container } = view;
  measure(sticky);
  const node = container.node;
  let scrollTop = 0;
  let offsetTop = 0;
  const parentScroll = { scrollTop: 0 };
  Object.defineProperties(node, {
    scrollTop: { get: () => scrollTop },
    scrollHeight: { get: () => 1000 },
    offsetTop: { get: () => 0 },
    offsetParent: { get: () => parentScroll },
  });
  Object.defineProperty(sticky.placeholder, 'offsetTop', { get: () => offsetTop });

  offsetTop = 1;
  await send(sticky, 100, 500, node);
  assert.strictEqual(sticky.state.isSticky, false);
  scrollTop = 1;
  await send(sticky, 100, 500, node);
  assert.strictEqual(sticky.state.isSticky, true);
  await send(sticky, 100, 500, document.body);
  assert.strictEqual(sticky.state.isSticky, true);
  parentScroll.scrollTop = 1;
  await send(sticky, 100, 500, node);
  assert.strictEqual(sticky.state.style.top, -1);
  await view.unmount();
});

test('window and container events reach the sticky element', async () => {
  for (const strict of [false, true]) {
    const view = await mount({}, { strict });
    const { sticky, container } = view;
    assert.strictEqual(container.subscribers.length, 1);
    measure(sticky);
    container.node.getBoundingClientRect = () => ({ top: -5, bottom: 500 });
    for (const [target, name] of [[window, 'scroll'], [window, 'resize'], [container.node, 'scroll'], [container.node, 'touchmove']]) {
      const before = view.seen.length;
      await act(async () => {
        target.dispatchEvent(new window.Event(name, { bubbles: target !== window }));
        await sleep(20);
      });
      assert.ok(view.seen.length > before, `${name} (strict=${strict})`);
      assert.strictEqual(sticky.state.distanceFromTop, -5);
    }
    await view.unmount();
    assert.strictEqual(container.subscribers.length, 0);
  }
});

test('works with custom components and keeps their refs', async () => {
  const own = React.createRef();
  class Header extends React.Component {
    render() { return h('header', { style: this.props.style }, 'class'); }
  }
  const view = await mount({}, { child: (p) => h(Header, { style: p.style, ref: own }) });
  measure(view.sticky);
  await send(view.sticky, -1, 500);
  assert.ok(own.current instanceof Header, 'the child ref is not overwritten');
  assert.strictEqual(view.sticky.content.tagName, 'HEADER');
  assert.strictEqual(view.sticky.content.style.position, 'fixed');
  await view.unmount();

  const Fn = ({ style }) => h('nav', { style }, 'function');
  const second = await mount({}, { child: (p) => h(Fn, { style: p.style }) });
  assert.strictEqual(second.sticky.content.tagName, 'NAV');
  await second.unmount();
});

test('a child that renders nothing is ignored', async () => {
  const Empty = () => null;
  const view = await mount({}, { child: () => h(Empty) });
  await send(view.sticky, -1, 500);
  assert.strictEqual(view.sticky.state.isSticky, false);
  await view.unmount();
});

// React 16 and 17 keep a handle open on the fake window
test.after(() => { window.close(); setImmediate(() => process.exit()); });
