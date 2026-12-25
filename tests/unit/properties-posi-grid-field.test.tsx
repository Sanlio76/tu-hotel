// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PosiGrid } from "../../src/app/(studio)/dashboard/[hotelId]/website/properties-posi-grid";
import type { CanvasObject } from "../../src/lib/website";

type Patch = Partial<Pick<CanvasObject, "x" | "y" | "w" | "h" | "rotation">>;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => cleanup());

function campo(nombre: string): HTMLInputElement {
  return screen.getByLabelText(nombre) as HTMLInputElement;
}

function renderGrilla(onCommit: (patch: Patch) => void) {
  render(
    <PosiGrid x={80.4} y={10} w={100} h={50} rotation={0} onCommit={onCommit} />,
  );
  return onCommit;
}

describe("grilla de posición: el campo en funcionamiento", () => {
  it("Esc descarta siempre: ni su blur aplica lo tipeado y el campo vuelve al valor anterior", () => {
    const onCommit = vi.fn<(patch: Patch) => void>();
    renderGrilla(onCommit);
    const x = campo("X");
    expect(x.value).toBe("80.4");

    fireEvent.change(x, { target: { value: "999" } });
    expect(x.value).toBe("999");

    fireEvent.keyDown(x, { key: "Escape" });
    fireEvent.blur(x);

    expect(onCommit).not.toHaveBeenCalled();
    expect(x.value).toBe("80.4");
  });

  it("salir sin cambiar el texto no aplica el redondeo: un 80,4 decimal queda 80,4 y no se guarda 80", () => {
    const onCommit = vi.fn<(patch: Patch) => void>();
    renderGrilla(onCommit);
    const x = campo("X");

    x.focus();
    fireEvent.blur(x);

    expect(onCommit).not.toHaveBeenCalled();
    expect(x.value).toBe("80.4");
  });

  it("Tab entre campos conserva el foco en el campo siguiente y no remonta la grilla", () => {
    const onCommit = vi.fn<(patch: Patch) => void>();
    renderGrilla(onCommit);
    const x = campo("X");
    const y = campo("Y");

    x.focus();
    expect(document.activeElement).toBe(x);

    // El navegador, ante Tab, pasa el foco a Y (y eso dispara el blur de X).
    fireEvent.keyDown(x, { key: "Tab" });
    y.focus();
    fireEvent.blur(x);

    expect(onCommit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(y);
    expect(campo("X")).toBe(x);
    expect(campo("Y")).toBe(y);
    expect(x.value).toBe("80.4");
  });

  it("Tab tras escribir aplica una sola vez y el foco queda en el campo siguiente", () => {
    const onCommit = vi.fn<(patch: Patch) => void>();
    renderGrilla(onCommit);
    const x = campo("X");
    const y = campo("Y");

    x.focus();
    fireEvent.change(x, { target: { value: "120" } });
    y.focus();
    fireEvent.blur(x);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({ x: 120 });
    expect(document.activeElement).toBe(y);
    expect(campo("Y")).toBe(y);
  });
});
