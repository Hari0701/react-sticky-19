import { createElement, Component, CSSProperties, ReactElement } from 'react';
import { Context, ContainerEvent, StickyContext } from './context';

export interface StickyRenderProps {
  isSticky: boolean;
  wasSticky: boolean;
  distanceFromTop?: number;
  distanceFromBottom?: number;
  calculatedHeight?: number;
  style: CSSProperties;
}

export interface StickyProps {
  topOffset?: number;
  bottomOffset?: number;
  relative?: boolean;
  disableCompensation?: boolean;
  disableHardwareAcceleration?: boolean;
  children: (props: StickyRenderProps) => ReactElement;
}

export class Sticky extends Component<StickyProps, StickyRenderProps> {
  static contextType = Context;
  declare context: StickyContext | null;

  static defaultProps = {
    relative: false,
    topOffset: 0,
    bottomOffset: 0,
    disableCompensation: false,
    disableHardwareAcceleration: false,
  };

  state: StickyRenderProps = { isSticky: false, wasSticky: false, style: {} };

  placeholder: HTMLDivElement | null = null;

  constructor(props: StickyProps, context?: unknown) {
    super(props);
    // React 16 to 18 pass the context here; React 19 sets this.context itself
    if (context) this.context = context as StickyContext;
  }

  // The element your function renders always sits right after the placeholder.
  // Reading it from the DOM replaces findDOMNode and leaves your own ref alone.
  get content(): HTMLElement | null {
    return (this.placeholder?.nextElementSibling as HTMLElement | null) ?? null;
  }

  componentDidMount() {
    this.context!.subscribe(this.handleContainerEvent);
  }

  componentWillUnmount() {
    this.context!.unsubscribe(this.handleContainerEvent);
  }

  componentDidUpdate() {
    if (!this.placeholder) return;
    const height = this.state.isSticky ? this.state.calculatedHeight : 0;
    this.placeholder.style.paddingBottom = this.props.disableCompensation ? '0' : `${height}px`;
  }

  handleContainerEvent = ({ distanceFromTop, distanceFromBottom, eventSource }: ContainerEvent) => {
    const parent = this.context!.getParent();
    const placeholder = this.placeholder;
    const content = this.content;
    if (!parent || !placeholder || !content) return;

    const { relative, topOffset = 0, bottomOffset = 0 } = this.props;

    let preventingStickyStateChanges = false;
    if (relative) {
      preventingStickyStateChanges = eventSource !== parent;
      distanceFromTop = -(eventSource.scrollTop + eventSource.offsetTop) + placeholder.offsetTop;
    }

    const placeholderRect = placeholder.getBoundingClientRect();
    const calculatedHeight = content.getBoundingClientRect().height;
    const bottomDifference = distanceFromBottom - bottomOffset - calculatedHeight;

    const wasSticky = this.state.isSticky;
    const isSticky = preventingStickyStateChanges
      ? wasSticky
      : distanceFromTop <= -topOffset && distanceFromBottom > -bottomOffset;

    distanceFromBottom =
      (relative ? parent.scrollHeight - parent.scrollTop : distanceFromBottom) - calculatedHeight;

    const style: CSSProperties = !isSticky
      ? {}
      : {
          position: 'fixed',
          top:
            bottomDifference > 0
              ? relative
                ? parent.offsetTop - (parent.offsetParent?.scrollTop ?? 0)
                : 0
              : bottomDifference,
          left: placeholderRect.left,
          width: placeholderRect.width,
        };

    if (!this.props.disableHardwareAcceleration) style.transform = 'translateZ(0)';

    this.setState({
      isSticky,
      wasSticky,
      distanceFromTop,
      distanceFromBottom,
      calculatedHeight,
      style,
    });
  };

  private setPlaceholder = (node: HTMLDivElement | null) => {
    this.placeholder = node;
  };

  render() {
    if (!this.context) {
      throw new TypeError('Expected Sticky to be mounted within StickyContainer');
    }
    const { isSticky, wasSticky, distanceFromTop, distanceFromBottom, calculatedHeight, style } =
      this.state;
    return createElement(
      'div',
      null,
      createElement('div', { ref: this.setPlaceholder }),
      this.props.children({
        isSticky,
        wasSticky,
        distanceFromTop,
        distanceFromBottom,
        calculatedHeight,
        style,
      }),
    );
  }
}
