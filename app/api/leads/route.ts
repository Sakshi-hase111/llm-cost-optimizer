
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

export const runtime = "nodejs";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const resendApiKey = process.env.RESEND_API_KEY;

const supabase =
  supabaseUrl && supabaseServiceKey
    ? createClient(supabaseUrl, supabaseServiceKey)
    : null;

const resend = resendApiKey ? new Resend(resendApiKey) : null;

// In-memory rate limiter
const rateLimitStore = new Map<
  string,
  { count: number; resetAt: number }
>();

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 5;

function checkRateLimit(ip: string) {
  const now = Date.now();
  const current = rateLimitStore.get(ip);

  if (current && now < current.resetAt) {
    if (current.count >= MAX_REQUESTS) {
      return {
        allowed: false,
        retryAfter: Math.ceil((current.resetAt - now) / 1000),
      };
    }

    current.count += 1;
    return { allowed: true, retryAfter: 0 };
  }

  rateLimitStore.set(ip, {
    count: 1,
    resetAt: now + WINDOW_MS,
  });

  // Remove expired entries
  for (const [key, value] of rateLimitStore.entries()) {
    if (now >= value.resetAt) {
      rateLimitStore.delete(key);
    }
  }

  return { allowed: true, retryAfter: 0 };
}

export async function POST(request: NextRequest) {
  try {
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing." },
        { status: 500 }
      );
    }

    if (!resend) {
      return NextResponse.json(
        { error: "Resend API key is missing." },
        { status: 500 }
      );
    }

    const body = await request.json();

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const shareId =
      typeof body.shareId === "string"
        ? body.shareId.trim()
        : "";

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email) || email.length > 254) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (!shareId) {
      return NextResponse.json(
        { error: "Share ID is required." },
        { status: 400 }
      );
    }

    // Get client IP
    const forwardedFor = request.headers.get("x-forwarded-for");
    const realIp = request.headers.get("x-real-ip");

    const ip =
      forwardedFor?.split(",")[0]?.trim() ||
      realIp ||
      "unknown";

    // Apply rate limit
    const rateLimit = checkRateLimit(ip);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "Too many email submissions. Please try again after 10 minutes.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfter),
          },
        }
      );
    }

    // Find report
    const { data: report, error: reportError } = await supabase
      .from("reports")
      .select("id")
      .eq("share_id", shareId)
      .single();

    if (reportError || !report) {
      return NextResponse.json(
        { error: "Report not found." },
        { status: 404 }
      );
    }

    // Save lead in Supabase
    const { data, error } = await supabase
      .from("leads")
      .insert({
        email,
        report_id: report.id,
      })
      .select("id, email, report_id, created_at")
      .single();

    if (error) {
      console.error("LEAD SAVE ERROR:", error);

      return NextResponse.json(
        { error: "Failed to save lead." },
        { status: 500 }
      );
    }

    // Create report link
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000";

    const reportUrl =
      `${baseUrl}/?share_id=${encodeURIComponent(shareId)}`;

    // Send confirmation email
    const { data: emailData, error: emailError } =
      await resend.emails.send({
        from: "TokenWise <onboarding@resend.dev>",
        to: [email],
        subject: "Your TokenWise LLM Cost Report",
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h2>Thank you for using TokenWise!</h2>
            <p>Your email has been successfully saved.</p>
            <p>Your LLM Cost Optimization report is ready.</p>
            <p>
              <a href="${reportUrl}"
                style="background:#6d28d9;color:white;padding:12px 20px;
                text-decoration:none;border-radius:6px;">
                View Your Report
              </a>
            </p>
            <p>Thank you,<br/>TokenWise Team</p>
          </div>
        `,
      });

    if (emailError) {
      console.error("RESEND EMAIL ERROR:", emailError);

      return NextResponse.json({
        success: true,
        message:
          "Email saved, but confirmation email could not be sent.",
        lead: data,
        emailSent: false,
      });
    }

    return NextResponse.json({
      success: true,
      message:
        "Lead saved and confirmation email sent successfully.",
      lead: data,
      emailSent: true,
      emailId: emailData?.id,
    });
  } catch (error) {
    console.error("LEAD API ERROR:", error);

    return NextResponse.json(
      {
        error: "Unable to save lead.",
        details:
          error instanceof Error
            ? error.message
            : "Something went wrong.",
      },
      { status: 500 }
    );
  }
}
