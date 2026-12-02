/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/ads/adsterra-config.ts", () => {
  const popunder = {
    scriptUrl: "",
    key: "",
    delayMs: 0,
    sessionStorageKey: "rtm_adsterra_popunder_cargado",
  };
  const socialBar = { scriptUrl: "", key: "", delayMs: 0 };
  const native = { key: "", scriptUrl: "", containerId: "" };
  const normalize = (url: string) => (url.startsWith("//") ? `https:${url}` : url.trim());
  return {
    ADSTERRA_POPUNDER: popunder,
    ADSTERRA_SOCIAL_BAR: socialBar,
    ADSTERRA_NATIVE: native,
    normalizeAdsterraScriptUrl: normalize,
    isAdsterraPopunderReady: () => Boolean(normalize(popunder.scriptUrl)),
    isAdsterraSocialBarReady: () => Boolean(normalize(socialBar.scriptUrl)),
    adsterraNativeContainerId: () => native.containerId || (native.key ? `container-${native.key}` : ""),
    isAdsterraNativeReady: () => Boolean(native.key && normalize(native.scriptUrl)),
  };
});

import AdsterraGlobalFormats from "@/components/ads/AdsterraGlobalFormats.tsx";
import AdsterraNativeBanner from "@/components/ads/AdsterraNativeBanner.tsx";
import { openCookieSettings } from "@/components/ads/adsterra-consent.ts";
import { ImmediateIntersectionObserver } from "@/components/ads/intersection-observer-mock.ts";
import {
  ADSTERRA_NATIVE,
  ADSTERRA_POPUNDER,
  ADSTERRA_SOCIAL_BAR,
} from "@/components/ads/adsterra-config.ts";

type TestWindow = Window & {
  __tcfapi?: (
    command: string,
    version: number,
    callback: (data: unknown, success: boolean) => void,
    parameter?: unknown,
  ) => void;
  dataLayer?: unknown[];
  googlefc?: {
    callbackQueue?: unknown[];
    showRevocationMessage?: () => void;
  };
};

function nativeRoot(container: HTMLElement) {
  return container.querySelector("aside");
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
  (window as TestWindow).dataLayer = [];
  (window as TestWindow).__tcfapi = (command, _version, callback) => {
    if (command === "addEventListener") {
      callback({ gdprApplies: false, eventStatus: "tcloaded", listenerId: 1 }, true);
    }
    if (command === "removeEventListener") callback(true, true);
  };
});

afterEach(() => {
  cleanup();
  ADSTERRA_POPUNDER.scriptUrl = "";
  ADSTERRA_SOCIAL_BAR.scriptUrl = "";
  ADSTERRA_NATIVE.key = "";
  ADSTERRA_NATIVE.scriptUrl = "";
  ADSTERRA_NATIVE.containerId = "";
  window.sessionStorage.clear();
  document.querySelectorAll("script[data-adsterra-format]").forEach((script) => script.remove());
  vi.unstubAllGlobals();
});

describe("formatos Adsterra", () => {
  it("popunder y social bar cargan una vez por sesión tras el consentimiento", async () => {
    ADSTERRA_POPUNDER.scriptUrl = "//example.test/popunder.js";
    ADSTERRA_SOCIAL_BAR.scriptUrl = "https://example.test/social.js";

    const first = render(
      <MemoryRouter initialEntries={["/blog/"]}>
        <AdsterraGlobalFormats />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(document.querySelector('script[data-adsterra-format="popunder"]')).toBeTruthy();
      expect(document.querySelector('script[data-adsterra-format="social-bar"]')).toBeTruthy();
    });
    const popunderScript = document.querySelector('script[data-adsterra-format="popunder"]');
    expect(popunderScript?.getAttribute("src")).toBe(
      "https://example.test/popunder.js",
    );
    expect(window.sessionStorage.getItem("rtm_adsterra_popunder_cargado")).toBe("1");

    first.unmount();
    render(
      <MemoryRouter initialEntries={["/multas/"]}>
        <AdsterraGlobalFormats />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelectorAll('script[data-adsterra-format="popunder"]').length).toBe(1);
    expect(document.querySelectorAll('script[data-adsterra-format="social-bar"]').length).toBe(1);
  });

  it("native carga su script y se muestra al recibir anuncio", async () => {
    ADSTERRA_NATIVE.key = "test-native";
    ADSTERRA_NATIVE.scriptUrl = "https://example.test/native.js";

    const { container } = render(<AdsterraNativeBanner />);
    expect(nativeRoot(container)?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("#container-test-native")).toBeTruthy();

    await waitFor(() => {
      expect(document.querySelector('script[data-adsterra-format="native"]')).toBeTruthy();
    });

    await act(async () => {
      container.querySelector("#container-test-native")?.appendChild(document.createElement("div"));
    });
    await waitFor(() => {
      expect(nativeRoot(container)?.getAttribute("aria-hidden")).toBe("false");
      expect(screen.getByText("Publicidad")).toBeTruthy();
    });
  });

  it("sin códigos no carga scripts globales ni native", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/blog/"]}>
        <AdsterraGlobalFormats />
        <AdsterraNativeBanner />
      </MemoryRouter>,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.innerHTML).toBe("");
    expect(document.querySelector("script[data-adsterra-format]")).toBeNull();
  });

  it("abre la revocación de Funding Choices", () => {
    const showRevocationMessage = vi.fn();
    (window as TestWindow).googlefc = { callbackQueue: [], showRevocationMessage };

    openCookieSettings();

    expect(showRevocationMessage).toHaveBeenCalledTimes(1);
  });
});
