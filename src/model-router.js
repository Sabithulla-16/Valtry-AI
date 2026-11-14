import { routeIncomingMessage, getTextModelChain, getVisionModel } from './model-registry.js';

/** Routing is intentionally deterministic: image present => vision, otherwise text. */
export function classifyIncomingMessage({ image } = {}) {
  return routeIncomingMessage({ image });
}

export function getTextFallbackChain() {
  return getTextModelChain();
}

export function getVisionRouteModel() {
  return getVisionModel();
}