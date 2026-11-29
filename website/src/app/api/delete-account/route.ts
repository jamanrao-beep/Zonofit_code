import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { fullName, phone, email, reason, comments, ticketId } = body;

    if (!phone || !fullName) {
      return NextResponse.json(
        { error: "Full Name and Phone Number are required." },
        { status: 400 }
      );
    }

    const timestamp = new Date().toISOString();
    console.log(`[Account Deletion Request] ${ticketId || "NEW"}:`, {
      fullName,
      phone,
      email: email || "Not provided",
      reason: reason || "General request",
      comments: comments || "",
      timestamp,
    });

    // In a production environment, this can trigger an email via Resend, Sendgrid, or save to DB.
    return NextResponse.json({
      success: true,
      ticketId: ticketId || `ZONO-DEL-${Date.now().toString().slice(-6)}`,
      message: "Deletion request successfully logged.",
    });
  } catch (error) {
    console.error("[Account Deletion Error]:", error);
    return NextResponse.json(
      { error: "Failed to process request." },
      { status: 500 }
    );
  }
}
