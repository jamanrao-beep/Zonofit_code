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
type Invoice = {
  number: string;
  status: string;
  issuedOn: string;
  fromName: string;
  fromLines: string[];
  toName: string;
  toLines: string[];
  lines: InvoiceLine[];
  totalLabel: string;
  note: string;
};

type Props = {
  kind: "payment" | "wallet" | "shop" | "payout";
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
      const filename = `${invoice?.number || "ZonoFit-invoice"}.pdf`;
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
            <Text style={styles.number}>{invoice?.number}</Text>
            <Text style={styles.meta}>{invoice?.status} · {invoice?.issuedOn}</Text>
            <Text style={styles.blockLabel}>From</Text>
            <Text style={styles.blockName}>{invoice?.fromName}</Text>
            {invoice?.fromLines.map((line) => <Text key={line} style={styles.blockLine}>{line}</Text>)}
            <Text style={styles.blockLabel}>Billed to</Text>
            <Text style={styles.blockName}>{invoice?.toName}</Text>
            {invoice?.toLines.map((line) => <Text key={line} style={styles.blockLine}>{line}</Text>)}
            {(invoice?.lines || []).map((line) => (
              <View key={`${line.label}-${line.amountLabel}`} style={styles.line}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lineLabel}>{line.label}</Text>
                  {line.detail ? <Text style={styles.blockLine}>{line.detail}</Text> : null}
                </View>
                <Text style={styles.lineAmount}>{line.amountLabel}</Text>
              </View>
            ))}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{invoice?.totalLabel}</Text>
            </View>
            <Text style={styles.note}>{invoice?.note}</Text>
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
  meta: { marginTop: 4, color: "#6B7280", fontWeight: "600" },
  blockLabel: { marginTop: 18, color: "#6B7280", fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  blockName: { marginTop: 4, fontSize: 16, fontWeight: "800", color: "#111827" },
  blockLine: { color: "#4B5563", marginTop: 2 },
  line: { flexDirection: "row", gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#E5E7EB" },
  lineLabel: { fontWeight: "700", color: "#111827" },
  lineAmount: { fontWeight: "800", color: "#111827" },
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
