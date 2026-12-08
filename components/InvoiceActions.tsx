import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import { apiFetch, API_URL } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";

const GREEN = "#166534";

type InvoiceLine = { label: string; detail: string; amountLabel: string };
type InvoiceTaxBreakdown = {
  sac?: string;
  taxableLabel: string;
  cgstLabel?: string;
  sgstLabel?: string;
  igstLabel?: string;
  totalTaxLabel: string;
  rateLabel?: string;
  note?: string;
};
type InvoiceAllocation = { label: string; amountLabel: string };
type InvoiceReconciliationRow = {
  label: string;
  grossLabel: string;
  taxableLabel: string;
  cgstLabel?: string;
  sgstLabel?: string;
  igstLabel?: string;
  taxLabel: string;
};
type InvoiceTableItem = {
  index: number;
  title: string;
  subtitle?: string;
  sac: string;
  qty: number;
  priceInclLabel: string;
  creditAdjLabel: string;
  payableLabel: string;
};
type RenewalCreditBox = {
  heading: string;
  previousInvoiceLabel: string;
  leftoverLabel: string;
  deductionLabel: string;
  carriedForwardLabel: string;
  note: string;
};
type Invoice = {
  number: string;
  title?: string;
  subtitle?: string;
  isSample?: boolean;
  status: string;
  issuedOn: string;
  placeOfSupply?: string;
  reverseCharge?: string;
  paymentRef?: string;
  linkedDocLabel?: string;
  offerCode?: string;
  isB2B?: boolean;
  recipientGstin?: string;
  irn?: string;
  fromLabel?: string;
  fromName: string;
  fromLines: string[];
  serviceLocationName?: string;
  serviceLocationLines?: string[];
  generatedByName?: string;
  generatedByLines?: string[];
  toLabel?: string;
  toName: string;
  toLines: string[];
  items?: InvoiceTableItem[];
  lines: InvoiceLine[];
  taxSectionHeading?: string;
  taxSummary?: InvoiceTaxBreakdown;
  amountInWords?: string;
  bottomBanner?: string;
  renewalCreditBox?: RenewalCreditBox;
  footerLeft?: string[];
  footerRight?: string[];
  allocations?: InvoiceAllocation[];
  reconciliation?: InvoiceReconciliationRow[];
  totalLabel: string;
  note: string;
};

type Props = {
  kind: "payment" | "wallet" | "shop" | "payout" | "credit-note" | "tax-invoice";
  id: string;
  compact?: boolean;
};

export default function InvoiceActions({ kind, id, compact }: Props) {
  const token = useAuthStore((state) => state.token);
  const [open, setOpen] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState<"view" | "download" | null>(null);

  if (!token || token.startsWith("mock_") || !id) return null;

  const viewInvoice = async () => {
    if (busy) return;
    setBusy("view");
    try {
      const data = await apiFetch(`/api/invoices/${kind}/${encodeURIComponent(id)}`, { token });
      setInvoice(data?.invoice || null);
      setOpen(true);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "That invoice is not available yet.";
      Alert.alert("Invoice", message);
    } finally {
      setBusy(null);
    }
  };

  const downloadInvoice = async () => {
    if (busy) return;
    setBusy("download");
    try {
      const rawNumber = invoice?.number || "ZonoFit-invoice";
      const filename = `${rawNumber.replace(/[^A-Za-z0-9._-]/g, "-")}.pdf`;
      const destination = `${FileSystem.cacheDirectory}${filename}`;
      const result = await FileSystem.downloadAsync(
        `${API_URL}/api/invoices/${kind}/${encodeURIComponent(id)}?format=pdf`,
        destination,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (result.status !== 200) {
        throw new Error("That invoice is not available yet.");
      }
      if (Platform.OS === "android" && FileSystem.StorageAccessFramework) {
        const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permission.granted) {
          const saved = await FileSystem.StorageAccessFramework.createFileAsync(
            permission.directoryUri,
            filename,
            "application/pdf"
          );
          const base64 = await FileSystem.readAsStringAsync(result.uri, { encoding: FileSystem.EncodingType.Base64 });
          await FileSystem.writeAsStringAsync(saved, base64, { encoding: FileSystem.EncodingType.Base64 });
          Alert.alert("Invoice saved", "The PDF is in the folder you chose.");
          return;
        }
      }
      await Share.share({ url: result.uri, title: filename, message: filename });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not download the invoice.";
      Alert.alert("Invoice", message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <View style={[styles.row, compact && styles.rowCompact]}>
        <Pressable onPress={viewInvoice} style={[styles.viewBtn, compact && styles.btnCompact]} disabled={busy !== null}>
          {busy === "view" ? <ActivityIndicator color={GREEN} size="small" /> : <Text style={[styles.viewText, compact && styles.textCompact]}>View invoice</Text>}
        </Pressable>
        <Pressable onPress={downloadInvoice} style={[styles.downloadBtn, compact && styles.btnCompact]} disabled={busy !== null}>
          {busy === "download" ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={[styles.downloadText, compact && styles.textCompact]}>Download</Text>}
        </Pressable>
      </View>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <Text style={styles.brand}>ZonoFit</Text>
            {invoice?.isSample ? (
              <Text style={[styles.subtitle, { color: "#B45309", marginTop: 4 }]}>
                SAMPLE — Pending CA approval (not for live billing)
              </Text>
            ) : null}
            <Text style={styles.number}>
              {invoice?.title ? `${invoice.title} · ` : ""}
              {invoice?.number}
            </Text>
            {invoice?.subtitle ? <Text style={styles.subtitle}>{invoice.subtitle}</Text> : null}
            <Text style={styles.meta}>{invoice?.status} · {invoice?.issuedOn}</Text>
            {invoice?.placeOfSupply ? (
              <Text style={styles.blockLine}>
                Place of supply: {invoice.placeOfSupply} · Reverse charge: {invoice.reverseCharge || "No"}
              </Text>
            ) : null}
            {invoice?.paymentRef ? <Text style={styles.blockLine}>Payment ref: {invoice.paymentRef}</Text> : null}
            {invoice?.linkedDocLabel ? <Text style={styles.blockLine}>Linked: {invoice.linkedDocLabel}</Text> : null}
            {invoice?.offerCode ? <Text style={styles.blockLine}>Offer: {invoice.offerCode}</Text> : null}
            <Text style={styles.blockLabel}>{invoice?.fromLabel || "Supplier"}</Text>
            <Text style={styles.blockName}>{invoice?.fromName}</Text>
            {invoice?.fromLines.map((line) => <Text key={line} style={styles.blockLine}>{line}</Text>)}
            <Text style={styles.blockLabel}>{invoice?.toLabel || "Customer"}</Text>
            <Text style={styles.blockName}>{invoice?.toName}</Text>
            {invoice?.recipientGstin ? <Text style={styles.blockLine}>GSTIN: {invoice.recipientGstin}</Text> : null}
            {invoice?.toLines.map((line) => <Text key={line} style={styles.blockLine}>{line}</Text>)}
            {invoice?.items && invoice.items.length > 0 ? (
              invoice.items.map((item) => (
                <View key={`${item.index}-${item.title}`} style={styles.box}>
                  <Text style={styles.lineLabel}>{item.index}. {item.title}</Text>
                  {item.subtitle ? <Text style={styles.boxNote}>{item.subtitle}</Text> : null}
                  <View style={[styles.kvRow, { marginTop: 6 }]}>
                    <Text style={styles.kvLabel}>SAC {item.sac} · Qty {item.qty}</Text>
                    <Text style={styles.kvValue}>Price {item.priceInclLabel}</Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Credit adj.</Text>
                    <Text style={styles.kvValue}>{item.creditAdjLabel}</Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabelBold}>Payable</Text>
                    <Text style={styles.kvValueBold}>{item.payableLabel}</Text>
                  </View>
                </View>
              ))
            ) : (
              (invoice?.lines || []).map((line) => (
                <View key={`${line.label}-${line.amountLabel}`} style={styles.line}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.lineLabel}>{line.label}</Text>
                    {line.detail ? <Text style={styles.blockLine}>{line.detail}</Text> : null}
                  </View>
                  <Text style={styles.lineAmount}>{line.amountLabel}</Text>
                </View>
              ))
            )}
            {invoice?.taxSummary ? (
              <View style={styles.box}>
                <Text style={styles.boxTitle}>{invoice.taxSectionHeading || "Tax Details"}</Text>
                {invoice.taxSummary.sac ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>SAC / Rate</Text>
                    <Text style={styles.kvValue}>
                      {invoice.taxSummary.sac} · {invoice.taxSummary.rateLabel || "5%"}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Taxable value</Text>
                  <Text style={styles.kvValue}>{invoice.taxSummary.taxableLabel}</Text>
                </View>
                {invoice.taxSummary.cgstLabel ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>CGST (2.5%)</Text>
                    <Text style={styles.kvValue}>{invoice.taxSummary.cgstLabel}</Text>
                  </View>
                ) : null}
                {invoice.taxSummary.sgstLabel ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>SGST (2.5%)</Text>
                    <Text style={styles.kvValue}>{invoice.taxSummary.sgstLabel}</Text>
                  </View>
                ) : null}
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabelBold}>Total tax (5%)</Text>
                  <Text style={styles.kvValueBold}>{invoice.taxSummary.totalTaxLabel}</Text>
                </View>
                {invoice.taxSummary.note ? <Text style={styles.boxNote}>{invoice.taxSummary.note}</Text> : null}
              </View>
            ) : null}
            {invoice?.amountInWords ? (
              <Text style={[styles.blockLine, { marginTop: 10, fontWeight: "700", color: "#111827" }]}>
                Amount in words: {invoice.amountInWords}
              </Text>
            ) : null}
            {invoice?.bottomBanner ? (
              <View style={[styles.box, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
                <Text style={styles.kvLabelBold}>{invoice.bottomBanner}</Text>
              </View>
            ) : null}
            {invoice?.renewalCreditBox ? (
              <View style={[styles.box, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}>
                <Text style={[styles.boxTitle, { color: "#92400E" }]}>{invoice.renewalCreditBox.heading}</Text>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>{invoice.renewalCreditBox.previousInvoiceLabel}</Text>
                  <Text style={styles.kvValue}>{invoice.renewalCreditBox.leftoverLabel}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Less: 20% expiry deduction</Text>
                  <Text style={styles.kvValue}>{invoice.renewalCreditBox.deductionLabel}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabelBold}>Credit carried forward / adjusted on this invoice</Text>
                  <Text style={styles.kvValueBold}>{invoice.renewalCreditBox.carriedForwardLabel}</Text>
                </View>
                <Text style={styles.boxNote}>{invoice.renewalCreditBox.note}</Text>
              </View>
            ) : null}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{invoice?.totalLabel}</Text>
            </View>
            <Text style={styles.note}>{invoice?.note}</Text>
            {invoice?.footerRight?.map((line) => (
              <Text key={line} style={styles.boxNote}>{line}</Text>
            ))}
            <Pressable onPress={downloadInvoice} style={styles.downloadBtn}>
              {busy === "download" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.downloadText}>Download</Text>}
            </Pressable>
            <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
              <Text style={styles.viewText}>Close</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, marginTop: 12 },
  rowCompact: { marginTop: 8 },
  viewBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    backgroundColor: "#FFFFFF",
  },
  downloadBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  btnCompact: { minHeight: 34, borderRadius: 10 },
  viewText: { color: GREEN, fontWeight: "800", fontSize: 13 },
  downloadText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  textCompact: { fontSize: 12 },
  sheet: { flex: 1, backgroundColor: "#F6F8F5" },
  sheetBody: { padding: 22 },
  brand: { color: GREEN, fontSize: 22, fontWeight: "900" },
  number: { marginTop: 8, fontSize: 16, fontWeight: "800", color: "#111827" },
  subtitle: { marginTop: 2, fontSize: 12, fontWeight: "700", color: "#374151" },
  meta: { marginTop: 4, color: "#6B7280", fontWeight: "600" },
  blockLabel: { marginTop: 18, color: "#6B7280", fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  blockName: { marginTop: 4, fontSize: 16, fontWeight: "800", color: "#111827" },
  blockLine: { color: "#4B5563", marginTop: 2 },
  line: { flexDirection: "row", gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#E5E7EB" },
  lineLabel: { fontWeight: "700", color: "#111827" },
  lineAmount: { fontWeight: "800", color: "#111827" },
  box: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    gap: 4,
  },
  boxTitle: { fontSize: 11, fontWeight: "800", color: "#6B7280", textTransform: "uppercase", marginBottom: 4 },
  kvRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  kvLabel: { fontSize: 12, color: "#4B5563", flex: 1 },
  kvValue: { fontSize: 12, fontWeight: "700", color: "#111827" },
  kvLabelBold: { fontSize: 12, fontWeight: "800", color: "#111827", flex: 1 },
  kvValueBold: { fontSize: 12, fontWeight: "800", color: "#111827" },
  boxNote: { marginTop: 4, fontSize: 11, color: "#6B7280", lineHeight: 16 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  totalLabel: { fontSize: 18, fontWeight: "900", color: "#111827" },
  totalValue: { fontSize: 18, fontWeight: "900", color: GREEN },
  note: { marginTop: 12, color: "#6B7280", lineHeight: 18 },
  closeBtn: {
    marginTop: 10,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
});
