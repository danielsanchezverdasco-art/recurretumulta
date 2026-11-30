// Mock de IntersectionObserver para los tests de Adsterra: marca el
// elemento como visible en cuanto se observa.

export class ImmediateIntersectionObserver {
  constructor(private callback: IntersectionObserverCallback) {}
  observe() {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}
