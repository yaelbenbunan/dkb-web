import { describe, expect, test } from "vitest";
import { FASES, type Fase } from "../ventas/dominio";
import {
  columnasTablero,
  MAX_TARJETAS_COLUMNA,
  agruparEnColumnas,
  calcularPosicionMenu,
  columnaDeFase,
  estadoSeguimiento,
  fasesDestino,
  iniciales,
  ordenarPorUrgencia,
  siguienteFase,
} from "../ventas/tablero";

const HOY = "2026-09-17";

describe("columnas del tablero", () => {
  test("las columnas van en orden, con Descartados al final y sin destino único", () => {
    expect(columnasTablero("hydrup").map((c) => c.id)).toEqual(["nuevo", "contactado", "volver_a_llamar", "interesado", "muestras", "cliente", "descartados"]);
    expect(columnasTablero("hydrup").map((c) => c.titulo)).toEqual(["Nuevo", "Contactado", "Volver a llamar", "Interesado", "Muestras enviadas", "Cliente", "Descartados"]);
    const descartados = columnasTablero("hydrup").find((c) => c.id === "descartados")!;
    expect(descartados.fases).toEqual(["perdido", "no_interesa", "ilocalizable"]);
    expect(descartados.destino).toBeNull();
    expect(columnasTablero("hydrup").find((c) => c.id === "muestras")!.destino).toBe("muestras");
  });

  test("cada fase está en una columna como mucho, y las archivadas en ninguna", () => {
    // «Fuera de perfil» se archiva: es la única que no se pinta en el tablero.
    const ARCHIVADAS: readonly string[] = ["fuera_de_perfil"];
    // «Propuesta», «Landing lista» y «Revisión del cliente» no son de Hydrup: sin columna propia (caen en «Otros»).
    for (const fase of FASES.filter((f) => f !== "propuesta" && f !== "landing_lista" && f !== "revision_cliente")) {
      const columnas = columnasTablero("hydrup").filter((c) => c.fases.includes(fase));
      expect(columnas).toHaveLength(ARCHIVADAS.includes(fase) ? 0 : 1);
    }
    expect(columnaDeFase("nuevo", "hydrup")).toBe("nuevo");
    expect(columnaDeFase("cliente", "hydrup")).toBe("cliente");
    expect(columnaDeFase("perdido", "hydrup")).toBe("descartados");
    expect(columnaDeFase("no_interesa", "hydrup")).toBe("descartados");
    expect(columnaDeFase("ilocalizable", "hydrup")).toBe("descartados");
    expect(columnaDeFase("volver_a_llamar", "hydrup")).toBe("volver_a_llamar");
  });

  test("una fase archivada no tiene columna: desaparece del tablero", () => {
    // «Fuera de perfil» es el lead que nunca fue válido. No se arrastra a
    // ningún sitio ni ocupa espacio en el embudo; sigue en la lista de leads.
    expect(columnaDeFase("fuera_de_perfil", "hydrup")).toBeNull();
  });

  test("agrupar reparte los leads y Descartados junta las tres fases cerradas, manteniendo el orden", () => {
    const leads: { id: string; fase: Fase }[] = [
      { id: "1", fase: "nuevo" },
      { id: "2", fase: "perdido" },
      { id: "3", fase: "muestras" },
      { id: "4", fase: "ilocalizable" },
      { id: "5", fase: "nuevo" },
      { id: "6", fase: "no_interesa" },
    ];
    const g = agruparEnColumnas(leads, "hydrup");
    expect(g.nuevo.map((l) => l.id)).toEqual(["1", "5"]);
    expect(g.contactado).toEqual([]);
    expect(g.interesado).toEqual([]);
    expect(g.muestras.map((l) => l.id)).toEqual(["3"]);
    expect(g.cliente).toEqual([]);
    expect(g.descartados.map((l) => l.id)).toEqual(["2", "4", "6"]);
  });
});

describe("siguienteFase", () => {
  test("avanza por el camino principal y se para en Cliente y en las cerradas", () => {
    expect(siguienteFase("nuevo", "hydrup")).toBe("contactado");
    expect(siguienteFase("contactado", "hydrup")).toBe("interesado");
    expect(siguienteFase("interesado", "hydrup")).toBe("muestras");
    expect(siguienteFase("muestras", "hydrup")).toBe("cliente");
    expect(siguienteFase("cliente", "hydrup")).toBeNull();
    expect(siguienteFase("perdido", "hydrup")).toBeNull();
    expect(siguienteFase("no_interesa", "hydrup")).toBeNull();
    expect(siguienteFase("ilocalizable", "hydrup")).toBeNull();
  });
});

describe("estadoSeguimiento", () => {
  const AHORA = { fecha: HOY, hora: "10:00" };

  test("atrasado, hoy o futuro en fases activas", () => {
    expect(estadoSeguimiento("2026-09-16", null, "contactado", AHORA)).toBe("atrasado");
    expect(estadoSeguimiento("2026-09-17", null, "interesado", AHORA)).toBe("hoy");
    expect(estadoSeguimiento("2026-09-18", null, "muestras", AHORA)).toBe("futuro");
  });

  test("sin fecha o en fase cerrada no hay estado", () => {
    expect(estadoSeguimiento(null, null, "nuevo", AHORA)).toBeNull();
    expect(estadoSeguimiento("2026-09-01", null, "cliente", AHORA)).toBeNull();
    expect(estadoSeguimiento("2026-09-01", null, "perdido", AHORA)).toBeNull();
  });
});

describe("estadoSeguimiento con hora", () => {
  const ahora = { fecha: "2026-10-20", hora: "10:01" };
  test("sin fecha o en fase cerrada no hay estado", () => {
    expect(estadoSeguimiento(null, null, "nuevo", ahora)).toBeNull();
    expect(estadoSeguimiento("2026-10-19", null, "cliente", ahora)).toBeNull();
  });
  test("días anteriores y posteriores", () => {
    expect(estadoSeguimiento("2026-10-19", "23:59", "contactado", ahora)).toBe("atrasado");
    expect(estadoSeguimiento("2026-10-21", "00:00", "contactado", ahora)).toBe("futuro");
  });
  test("hoy: con la hora pasada está atrasado; sin hora o con hora futura es de hoy", () => {
    expect(estadoSeguimiento("2026-10-20", "10:00", "contactado", ahora)).toBe("atrasado");
    expect(estadoSeguimiento("2026-10-20", "10:01", "contactado", ahora)).toBe("hoy");
    expect(estadoSeguimiento("2026-10-20", "16:30", "contactado", ahora)).toBe("hoy");
    expect(estadoSeguimiento("2026-10-20", null, "contactado", ahora)).toBe("hoy");
  });
  test("la hora de Postgres (HH:MM:SS) se compara recortada", () => {
    expect(estadoSeguimiento("2026-10-20", "16:30:00", "contactado", ahora)).toBe("hoy");
  });
});

describe("ordenarPorUrgencia", () => {
  test("atrasados (el más antiguo primero), luego hoy, luego el resto por fecha de alta descendente", () => {
    const l = (id: string, proximo: string | null, alta: string, fase: Fase = "contactado") => ({
      id,
      fase,
      proximo_seguimiento: proximo,
      proximo_seguimiento_hora: null,
      created_at: alta,
    });
    const leads = [
      l("futuro-viejo", "2026-10-01", "2026-09-01T10:00:00Z"),
      l("sin-fecha-nuevo", null, "2026-09-15T10:00:00Z"),
      l("hoy", HOY, "2026-08-01T10:00:00Z"),
      l("atrasado-reciente", "2026-09-16", "2026-09-10T10:00:00Z"),
      l("atrasado-antiguo", "2026-09-02", "2026-09-11T10:00:00Z"),
      l("cerrado-con-fecha-pasada", "2026-09-01", "2026-09-12T10:00:00Z", "perdido"),
    ];
    const entrada = [...leads];
    expect(ordenarPorUrgencia(leads, { fecha: HOY, hora: "10:00" }).map((x) => x.id)).toEqual([
      "atrasado-antiguo",
      "atrasado-reciente",
      "hoy",
      "sin-fecha-nuevo",
      "cerrado-con-fecha-pasada",
      "futuro-viejo",
    ]);
    expect(leads).toEqual(entrada);
  });

  test("a igual día, primero las que tienen hora, de más temprana a más tardía", () => {
    const ahora = { fecha: "2026-10-20", hora: "08:00" };
    const l = (id: string, hora: string | null) => ({ id, fase: "contactado" as const, proximo_seguimiento: "2026-10-20", proximo_seguimiento_hora: hora, created_at: "2026-10-01T00:00:00Z" });
    expect(ordenarPorUrgencia([l("sin", null), l("tarde", "16:30"), l("pronto", "09:00")], ahora).map((x) => x.id)).toEqual(["pronto", "tarde", "sin"]);
  });

  test("límite de tarjetas por columna", () => {
    expect(MAX_TARJETAS_COLUMNA).toBe(50);
  });
});

describe("fasesDestino", () => {
  test("las cinco fases movibles salvo la actual, en el orden del camino principal", () => {
    expect(fasesDestino("nuevo", "hydrup")).toEqual(["contactado", "interesado", "muestras", "cliente"]);
    expect(fasesDestino("interesado", "hydrup")).toEqual(["nuevo", "contactado", "muestras", "cliente"]);
    expect(fasesDestino("cliente", "hydrup")).toEqual(["nuevo", "contactado", "interesado", "muestras"]);
  });

  test("un lead descartado puede recuperarse a cualquier fase movible", () => {
    expect(fasesDestino("perdido", "hydrup")).toEqual(["nuevo", "contactado", "interesado", "muestras", "cliente"]);
    expect(fasesDestino("no_interesa", "hydrup")).toEqual(["nuevo", "contactado", "interesado", "muestras", "cliente"]);
    expect(fasesDestino("ilocalizable", "hydrup")).toEqual(["nuevo", "contactado", "interesado", "muestras", "cliente"]);
  });
});

describe("calcularPosicionMenu", () => {
  const VENTANA = { width: 1400, height: 900 };
  const LIMITE_SUPERIOR = 56; // borde inferior de la cabecera fija

  test("se abre debajo del botón, alineado a su borde derecho, si cabe", () => {
    const boton = { top: 200, bottom: 220, left: 300, right: 332 };
    const menu = { width: 190, height: 180 };
    expect(calcularPosicionMenu(boton, menu, VENTANA, LIMITE_SUPERIOR)).toEqual({ top: 224, left: 142 });
  });

  test("se abre hacia arriba si no cabe debajo", () => {
    const boton = { top: 800, bottom: 820, left: 300, right: 332 };
    const menu = { width: 190, height: 180 };
    // 820 + 4 + 180 = 1004 > 900 → no cabe debajo; arriba: 800 - 4 - 180 = 616
    expect(calcularPosicionMenu(boton, menu, VENTANA, LIMITE_SUPERIOR)).toEqual({ top: 616, left: 142 });
  });

  test("no sube nunca por encima del borde inferior de la cabecera", () => {
    const boton = { top: 60, bottom: 900, left: 300, right: 332 };
    const menu = { width: 190, height: 500 };
    // Ni cabe debajo (900+4+500) ni arriba (60-4-500 sería negativo): se pega a la cabecera.
    expect(calcularPosicionMenu(boton, menu, VENTANA, LIMITE_SUPERIOR).top).toBe(LIMITE_SUPERIOR);
  });

  test("no se sale del viewport por la derecha ni por la izquierda", () => {
    const menu = { width: 190, height: 180 };
    // El botón sobresale del viewport por la derecha (p. ej. redondeos de un contenedor con scroll).
    const cercaDelBordeDerecho = { top: 200, bottom: 220, left: 1260, right: 1450 };
    expect(calcularPosicionMenu(cercaDelBordeDerecho, menu, VENTANA, LIMITE_SUPERIOR).left).toBe(VENTANA.width - menu.width);

    const cercaDelBordeIzquierdo = { top: 200, bottom: 220, left: 0, right: 20 };
    expect(calcularPosicionMenu(cercaDelBordeIzquierdo, menu, VENTANA, LIMITE_SUPERIOR).left).toBe(0);
  });

  test("no se sale del viewport por abajo ni siquiera abriendo hacia arriba", () => {
    // El botón queda por debajo del viewport (tarjeta a medio desplazar): no cabe debajo
    // ni, al abrir hacia arriba, deja de sobresalir por abajo. Se pega al borde inferior.
    const boton = { top: 950, bottom: 970, left: 300, right: 332 };
    const menu = { width: 190, height: 60 };
    expect(calcularPosicionMenu(boton, menu, VENTANA, LIMITE_SUPERIOR)).toEqual({ top: 840, left: 142 });
  });
});

describe("iniciales", () => {
  test("primera letra del primer y último nombre, en mayúsculas", () => {
    expect(iniciales("Paula Gómez")).toBe("PG");
    expect(iniciales("maría josé garcía lópez")).toBe("ML");
    expect(iniciales("  Álvaro  ")).toBe("Á");
    expect(iniciales("")).toBe("");
  });
});

describe("tablero por marca", () => {
  test("dinkbit: Propuesta enviada en lugar de Muestras", () => {
    const cols = columnasTablero("dinkbit");
    expect(cols.map((c) => c.id)).toEqual(["nuevo", "contactado", "volver_a_llamar", "landing_lista", "interesado", "revision_cliente", "propuesta", "cliente", "descartados"]);
    expect(cols.find((c) => c.id === "propuesta")?.titulo).toBe("Propuesta enviada");
    expect(siguienteFase("interesado", "dinkbit")).toBe("propuesta");
    expect(siguienteFase("propuesta", "dinkbit")).toBe("cliente");
    expect(fasesDestino("nuevo", "dinkbit")).not.toContain("muestras");
  });

  test("un lead con una fase que no es de su marca cae en «Otros», no desaparece", () => {
    expect(agruparEnColumnas([{ fase: "muestras" as const }], "dinkbit").otros).toHaveLength(1);
    expect(agruparEnColumnas([{ fase: "propuesta" as const }], "hydrup").otros).toHaveLength(1);
    expect(columnaDeFase("propuesta", "hydrup")).toBe("otros");
    expect(columnaDeFase("landing_lista", "hydrup")).toBe("otros");
  });
});

describe("«Revisión del cliente» en el tablero", () => {
  test("«→» se la salta y desde ella va a «Propuesta enviada»", () => {
    expect(siguienteFase("interesado", "dinkbit")).toBe("propuesta");
    expect(siguienteFase("revision_cliente", "dinkbit")).toBe("propuesta");
  });
  test("«Mover a…» la ofrece justo antes de «Propuesta enviada»", () => {
    const d = fasesDestino("interesado", "dinkbit");
    expect(d[d.indexOf("propuesta") - 1]).toBe("revision_cliente");
  });
});
