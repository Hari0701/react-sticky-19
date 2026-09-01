import { createElement, PureComponent, HTMLAttributes, SyntheticEvent } from 'react';
import { Context, Handler, StickyContext } from './context';

const EVENTS = ['resize', 'scroll', 'touchstart', 'touchmove', 'touchend', 'pageshow', 'load'];

export class StickyContainer extends PureComponent<HTMLAttributes<HTMLDivElement>> {
  subscribers: Handler[] = [];
  node: HTMLDivElement | null = null;
  private frame: number | null = null;

  private context_: StickyContext = {
    subscribe: (handler) => {
      this.subscribers = this.subscribers.concat(handler);
    },
    unsubscribe: (handler) => {
      this.subscribers = this.subscribers.filter((current) => current !== handler);
    },
    getParent: () => this.node,
  };

  notifySubscribers = (event: Event | SyntheticEvent) => {
    if (this.frame !== null) return;
    const { currentTarget } = event;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      const node = this.node;
      if (!node) return;
      const { top, bottom } = node.getBoundingClientRect();
      const eventSource = currentTarget === window ? document.body : node;
      this.subscribers.forEach((handler) =>
        handler({ distanceFromTop: top, distanceFromBottom: bottom, eventSource }),
      );
    });
  };

  private setNode = (node: HTMLDivElement | null) => {
    this.node = node;
  };

  componentDidMount() {
    EVENTS.forEach((name) => window.addEventListener(name, this.notifySubscribers));
  }

  componentWillUnmount() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    EVENTS.forEach((name) => window.removeEventListener(name, this.notifySubscribers));
  }

  render() {
    return createElement(
      Context.Provider,
      { value: this.context_ },
      createElement('div', {
        ...this.props,
        ref: this.setNode,
        onScroll: this.notifySubscribers,
        onTouchStart: this.notifySubscribers,
        onTouchMove: this.notifySubscribers,
        onTouchEnd: this.notifySubscribers,
      }),
    );
  }
}
