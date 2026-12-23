import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { HtmlDesign as Pantalla } from "@/app/(site)/panel/_campanas/HtmlDesign";
import { ProveedorAccionesCampana, type AccionesCampana } from "@/app/(site)/panel/_campanas/AccionesCampana";
import { MAX_HTML_CAMPANA } from "../campaign-html";

const subirImagen = vi.fn();
function HtmlDesign(props: { html: string; onChange: (html: string) => void }) {
  return (
    <ProveedorAccionesCampana acciones={{ subirImagen } as unknown as AccionesCampana}>
      <Pantalla campaignId="c1" {...props} />
    </ProveedorAccionesCampana>
  );
}
beforeEach(() => {
  let n = 0;
  subirImagen.mockReset().mockImplementation(async () => ({ ok: true, url: `https://img.es/${++n}.png` }));
});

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

  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const JPG = "data:image/jpg;base64,/9j/4AA=";

  test("las imágenes metidas en el código se suben solas y queda su dirección", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    const html = `<img src="${PNG}"><td style="background:url('${JPG}')"><img src='${PNG}'></td>`;
    fireEvent.change(screen.getByLabelText("Archivo HTML"), { target: { files: [archivo(html)] } });
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(`<img src="https://img.es/1.png"><td style="background:url('https://img.es/2.png')"><img src='https://img.es/1.png'></td>`),
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(subirImagen).toHaveBeenCalledTimes(2);
    const [primera, segunda] = subirImagen.mock.calls.map(([fd]) => fd as FormData);
    expect(primera.get("campaignId")).toBe("c1");
    expect((primera.get("file") as File).type).toBe("image/png");
    expect((primera.get("file") as File).size).toBe(8);
    expect((segunda.get("file") as File).type).toBe("image/jpeg");
    expect(screen.getByText("2 imágenes subidas y puestas en el diseño.")).toBeInTheDocument();
  });

  test("cabe un diseño enorme si lo que pesa son las imágenes", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    const grande = `data:image/png;base64,${"AAAA".repeat(150_000)}`;
    fireEvent.change(screen.getByLabelText("Archivo HTML"), { target: { files: [archivo(`<img src="${grande}">`)] } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(`<img src="https://img.es/1.png">`));
  });

  test("si una falla, las demás se quedan y se dice cuál", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html="" onChange={onChange} />);
    const svg = "data:image/svg+xml;base64,PHN2Zz4=";
    fireEvent.change(screen.getByLabelText("Código HTML del correo"), { target: { value: `<img src="${svg}"><img src="${PNG}">` } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(`<img src="${svg}"><img src="https://img.es/1.png">`));
    expect(screen.getByRole("alert")).toHaveTextContent("la imagen 1 es un SVG");
  });

  test("una campaña ya guardada con imágenes dentro se arregla con un botón", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html={`<img src="${PNG}">`} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /dentro del código \(1\)/ }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(`<img src="https://img.es/1.png">`));
  });

  test("las imágenes sueltas se emparejan por el nombre del archivo", async () => {
    const onChange = vi.fn();
    render(<HtmlDesign html={`<img src="images/Logo%20Uno.png"><img src="https://a.es/logo uno.png"><table background="./fondo.jpg">`} onChange={onChange} />);
    expect(screen.getByText(/logo uno\.png, fondo\.jpg/)).toBeInTheDocument();
    const files = [new File(["a"], "Logo Uno.png", { type: "image/png" }), new File(["b"], "otra.png", { type: "image/png" })];
    fireEvent.change(screen.getByLabelText("Imágenes del diseño"), { target: { files } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(`<img src="https://img.es/1.png"><img src="https://a.es/logo uno.png"><table background="./fondo.jpg">`));
    expect(subirImagen).toHaveBeenCalledTimes(1);
  });
});
