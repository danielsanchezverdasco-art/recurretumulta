/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ads/adsterra-config.ts", () => {
  const slots = {
    leaderboard728x90: { key: "", invokeUrl: "", width: 728, height: 90 },
    rectangle300x250: { key: "", invokeUrl: "", width: 300, height: 250 },
    mobile320x50: { key: "", invokeUrl: "", width: 320, height: 50 },
  };
  return {
    ADSTERRA_SLOTS: slots,
    adsterraInvokeUrl: (slot: { key: string; invokeUrl: string }) =>
      slot.invokeUrl || (slot.key ? `https://www.highperformanceformat.com/${slot.key}/invoke.js` : ""),
    isAdsterraSlotReady: (slot: { key: string; invokeUrl: string }) =>
      Boolean(slot.key && (slot.invokeUrl || slot.key)),
    adsterraSlotKeyForFormat: (format: string, isMobile: boolean) =>
      format === "rectangle"
        ? "rectangle300x250"
        : format === "horizontal" || format === "auto"
          ? isMobile
            ? "mobile320x50"
            : "leaderboard728x90"
          : null,
  };
});

import AdsterraBanner from "@/components/ads/AdsterraBanner.tsx";
import { ADSTERRA_SLOTS } from "@/components/ads/adsterra-config.ts";
import { ImmediateIntersectionObserver } from "@/components/ads/intersection-observer-mock.ts";

type TestWindow = Window & {
  __tcfapi?: (
    command: string,
    version: number,
    callback: (data: unknown, success: boolean) => void,
    parameter?: unknown,
  ) => void;
  atOptions?: { key: string; width: number; height: number };
  dataLayer?: unknown[];
};

function setTcf(granted: boolean) {
  (window as TestWindow).__tcfapi = (command, _version, callback) => {
    if (command === "addEventListener") {
      callback(
        granted
          ? { gdprApplies: false, eventStatus: "tcloaded", listenerId: 1 }
          : { gdprApplies: true, eventStatus: "tcloaded", listenerId: 1, purpose: { consents: { "1": false } } },
        true,
      );
    }
    if (command === "removeEventListener") callback(true, true);
  };
}

function bannerRoot(container: HTMLElement) {
  return container.querySelector("aside");
}

function keyScript(key: string) {
  return document.querySelector(`script[data-adsterra-key="${key}"]`);
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  (window as TestWindow).dataLayer = [];
  setTcf(true);
});

afterEach(() => {
  cleanup();
  for (const slot of Object.values(ADSTERRA_SLOTS)) {
    slot.key = "";
    slot.invokeUrl = "";
  }
  delete (window as TestWindow).atOptions;
  vi.unstubAllGlobals();
});

describe("AdsterraBanner", () => {
  it("sin claves no pinta hueco ni carga scripts", () => {
    const { container } = render(<AdsterraBanner format="rectangle" />);
    expect(container.innerHTML).toBe("");
    expect(document.querySelector("script[data-adsterra-key]")).toBeNull();
  });

  it("con clave carga el banner y muestra Publicidad solo con anuncio", async () => {
    ADSTERRA_SLOTS.rectangle300x250.key = "test-key-300";
    ADSTERRA_SLOTS.rectangle300x250.invokeUrl =
      "https://www.highperformanceformat.com/test-key-300/invoke.js";

    const { container } = render(<AdsterraBanner format="rectangle" />);
    expect(bannerRoot(container)?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector('[data-adsterra-slot="rectangle"]')?.className).toContain("h-[250px]");

    await waitFor(() => {
      expect(keyScript("test-key-300")).toBeTruthy();
    });
    const key300 = "test-key-300";
    const script300 = keyScript(key300);
    expect(script300?.getAttribute("src")).toBe(
      "https://www.highperformanceformat.com/test-key-300/invoke.js",
    );
    expect((window as TestWindow).atOptions).toMatchObject({ key: "test-key-300", width: 300, height: 250 });

    await act(async () => {
      const slot = container.querySelector('[data-adsterra-slot="rectangle"]');
      slot?.appendChild(document.createElement("iframe"));
    });
    await waitFor(() => {
      expect(bannerRoot(container)?.getAttribute("aria-hidden")).toBe("false");
      expect(screen.getByText("Publicidad")).toBeTruthy();
    });
  });

  it("sin consentimiento publicitario no inyecta el script", async () => {
    setTcf(false);
    ADSTERRA_SLOTS.rectangle300x250.key = "test-key-denied";
    ADSTERRA_SLOTS.rectangle300x250.invokeUrl =
      "https://www.highperformanceformat.com/test-key-denied/invoke.js";

    render(<AdsterraBanner format="rectangle" />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector('script[data-adsterra-key$="denied"]')).toBeNull();
  });

  it("inyecta si el consentimiento llega tarde", async () => {
    let tcfCallback: ((data: unknown, success: boolean) => void) | undefined;
    (window as TestWindow).__tcfapi = (command, _version, callback) => {
      if (command === "addEventListener") {
        tcfCallback = callback;
        callback(
          { gdprApplies: true, eventStatus: "tcloaded", listenerId: 7, purpose: { consents: { "1": false } } },
          true,
        );
      }
      if (command === "removeEventListener") callback(true, true);
    };
    ADSTERRA_SLOTS.rectangle300x250.key = "test-key-late";
    ADSTERRA_SLOTS.rectangle300x250.invokeUrl =
      "https://www.highperformanceformat.com/test-key-late/invoke.js";

    render(<AdsterraBanner format="rectangle" />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(keyScript("test-key-late")).toBeNull();

    await act(async () => {
      tcfCallback?.(
        { gdprApplies: true, eventStatus: "useractioncomplete", listenerId: 7, purpose: { consents: { "1": true } } },
        true,
      );
    });
    await waitFor(() => {
      expect(keyScript("test-key-late")).toBeTruthy();
    }, { timeout: 4_000 });
  });
});
