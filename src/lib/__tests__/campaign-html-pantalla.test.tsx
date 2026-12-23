import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { HtmlDesign } from "@/app/(site)/panel/_campanas/HtmlDesign";
import { MAX_HTML_CAMPANA } from "../campaign-html";

const archivo = (contenido: string, nombre = "correo.html") => new File([contenido], nombre, { type: "text/html" });

describe("pantalla de HTML propio", () => {
  test("subir un archivo carga su código", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Archivo HTML"), { target: { files: [archivo("<p>Año</p>")] } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("<p>Año</p>"));
    expect(screen.getByLabelText("Código HTML del correo")).toHaveValue("<p>Año</p>");
    expect(screen.getByText("Cargado: correo.html")).toBeInTheDocument();
  });

  test("un archivo que no es HTML se rechaza", () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Archivo HTML"), { target: { files: [archivo("x", "logo.png")] } });
    expect(screen.getByRole("alert")).toHaveTextContent("no es un HTML");
    expect(onChange).not.toHaveBeenCalled();
  });

  test("pegar código avisa de lo que se vería mal", () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Código HTML del correo"), { target: { value: `<img src="img/a.png">` } });
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByText(/Una imagen no se verá/)).toBeInTheDocument();
  });

  test("si es demasiado largo lo dice y no lo guarda", () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Código HTML del correo"), { target: { value: "a".repeat(MAX_HTML_CAMPANA + 1) } });
    expect(screen.getByRole("alert")).toHaveTextContent("no se ha guardado");
    expect(onChange).not.toHaveBeenCalled();
  });
});
