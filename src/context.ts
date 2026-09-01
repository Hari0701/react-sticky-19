import { createContext } from 'react';

export interface ContainerEvent {
  distanceFromTop: number;
  distanceFromBottom: number;
  eventSource: HTMLElement;
}

export type Handler = (event: ContainerEvent) => void;

export interface StickyContext {
  subscribe(handler: Handler): void;
  unsubscribe(handler: Handler): void;
  getParent(): HTMLElement | null;
}

export const Context = createContext<StickyContext | null>(null);
