

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase =
  supabaseUrl && supabaseServiceKey
    ? createClient(supabaseUrl, supabaseServiceKey)
    : null;

// POST: Save a new report
export async function POST(request: NextRequest) {
  try {
    if (!supabase) {
      return NextResponse.json(
        {
          error: "Supabase environment variables are missing.",
          details: "Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local",
        },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { workload, results } = body;

    if (!workload || !results) {
      return NextResponse.json(
        { error: "Workload and results are required." },
        { status: 400 }
      );
    }

    const shareId = crypto.randomUUID();

    const { data, error } = await supabase
      .from("reports")
      .insert({
        share_id: shareId,
        workload,
        results,
      })
      .select("id, share_id, created_at")
      .single();

    if (error) {
      console.error("SUPABASE INSERT ERROR:", error);

      return NextResponse.json(
        {
          error: "Failed to save report in Supabase.",
          details: error.message,
          code: error.code,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Report saved successfully.",
      report: data,
    });
  } catch (error) {
    console.error("REPORT SAVE ERROR:", error);

    return NextResponse.json(
      {
        error: "Unable to save report.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// GET: Fetch a public report using share ID
export async function GET(request: NextRequest) {
  try {
    if (!supabase) {
      return NextResponse.json(
        {
          error: "Supabase environment variables are missing.",
        },
        { status: 500 }
      );
    }

    const shareId = request.nextUrl.searchParams.get("share_id");

    if (!shareId) {
      return NextResponse.json(
        { error: "Share ID is required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("reports")
      .select("share_id, workload, results, created_at")
      .eq("share_id", shareId)
      .single();

    if (error) {
      console.error("SUPABASE FETCH ERROR:", error);

      return NextResponse.json(
        {
          error: "Report not found or database query failed.",
          details: error.message,
          code: error.code,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      report: data,
    });
  } catch (error) {
    console.error("REPORT FETCH ERROR:", error);

    return NextResponse.json(
      {
        error: "Unable to fetch report.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
