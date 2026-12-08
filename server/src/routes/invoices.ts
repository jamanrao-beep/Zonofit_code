import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth";
import { loadInvoice } from "../lib/invoices";
import { invoiceToPdf } from "../lib/invoicePdf";

const router = Router();

router.get("/:kind/:id", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const kind = String(req.params.kind || "");
  const id = String(req.params.id || "");
  const invoice = await loadInvoice(kind, id, req.dbUserId!, req.systemRole);
  if (!invoice) {
    res.status(404).json({ error: "NotFound", message: "That invoice is not available yet." });
    return;
  }
  if (String(req.query.format || "") === "pdf") {
    const pdf = invoiceToPdf(invoice);
    const safeFilename = `${invoice.number.replace(/[^A-Za-z0-9._-]/g, "-")}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
    res.send(pdf);
    return;
  }
  res.json({ invoice });
});

export default router;
