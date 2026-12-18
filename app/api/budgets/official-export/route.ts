import { NextResponse } from "next/server";
import { buildOfficialBudgetXlsx, type BudgetExportInput } from "@/lib/prices/budget-export";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BudgetExportInput;
    if (!body?.rows?.length) {
      return NextResponse.json({ error: "El presupuesto no tiene ítems para exportar." }, { status: 400 });
    }
    const buf = await buildOfficialBudgetXlsx({
      projectName: body.projectName || "Proyecto ObraHub",
      city: body.city || "Bogotá",
      clientName: body.clientName,
      normNotes: body.normNotes,
      rows: body.rows,
      fuentes: body.fuentes,
    });
    const safeName = (body.projectName || "Presupuesto_ObraHub").replace(/[^a-zA-Z0-9_-]+/g, "_");
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeName}_Presupuesto_5D.xlsx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error exportando presupuesto" }, { status: 500 });
  }
}
