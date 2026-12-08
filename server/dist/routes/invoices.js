"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const invoices_1 = require("../lib/invoices");
const invoicePdf_1 = require("../lib/invoicePdf");
const router = (0, express_1.Router)();
router.get("/:kind/:id", auth_1.requireAuth, async (req, res) => {
    const kind = String(req.params.kind || "");
    const id = String(req.params.id || "");
    const invoice = await (0, invoices_1.loadInvoice)(kind, id, req.dbUserId, req.systemRole);
    if (!invoice) {
        res.status(404).json({ error: "NotFound", message: "That invoice is not available yet." });
        return;
    }
    if (String(req.query.format || "") === "pdf") {
        const pdf = (0, invoicePdf_1.invoiceToPdf)(invoice);
        const safeFilename = `${invoice.number.replace(/[^A-Za-z0-9._-]/g, "-")}.pdf`;
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
        res.send(pdf);
        return;
    }
    res.json({ invoice });
});
exports.default = router;
//# sourceMappingURL=invoices.js.map