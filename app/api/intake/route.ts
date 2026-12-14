

import { NextResponse } from "next/server";
import { z } from "zod";

// Basic in-memory rate limiter
const rateLimitStore = new Map<
  string,
  { count: number; resetAt: number }
>();

const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS = 5;
const MAX_BODY_SIZE = 10_000; // bytes

const schema = z.object({
  description: z.string().trim().min(1).max(4000),
});

const output = z.object({
  workloads: z.array(
    z.object({
      id: z.string(),
      provider: z.string(),
      model: z.string(),
      requests: z.number().nonnegative(),
      inputTokens: z.number().nonnegative(),
      outputTokens: z.number().nonnegative(),
      task: z.string(),
      quality: z.string(),
      cacheShare: z.number().min(0).max(100),
      batchShare: z.number().min(0).max(100),
    })
  ),
});

export async function POST(req: Request) {
  try {
    // Identify the requesting IP
    const forwardedFor = req.headers.get("x-forwarded-for");
    const realIp = req.headers.get("x-real-ip");

    const ip = forwardedFor?.split(",")[0]?.trim() || realIp || "unknown";

    // Rate limit: 5 requests per 10 minutes
    const now = Date.now();
    const current = rateLimitStore.get(ip);

    if (current && now < current.resetAt) {
      if (current.count >= MAX_REQUESTS) {
        return NextResponse.json(
          { error: "Too many requests. Please try again after 10 minutes." },
          {
            status: 429,
            headers: {
              "Retry-After": String(
                Math.ceil((current.resetAt - now) / 1000)
              ),
            },
          }
        );
      }

      current.count += 1;
    } else {
      rateLimitStore.set(ip, {
        count: 1,
        resetAt: now + WINDOW_MS,
      });
    }

    // Remove expired entries
    for (const [key, value] of rateLimitStore.entries()) {
      if (now >= value.resetAt) {
        rateLimitStore.delete(key);
      }
    }

    // Check request size
    const contentLength = Number(req.headers.get("content-length") || 0);

    if (contentLength > MAX_BODY_SIZE) {
      return NextResponse.json(
        { error: "Request body is too large." },
        { status: 413 }
      );
    }

    const rawBody = await req.text();

    if (new TextEncoder().encode(rawBody).length > MAX_BODY_SIZE) {
      return NextResponse.json(
        { error: "Request body is too large." },
        { status: 413 }
      );
    }

    let jsonBody: unknown;

    try {
      jsonBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request." },
        { status: 400 }
      );
    }

    const validation = schema.safeParse(jsonBody);

    if (!validation.success) {
      return NextResponse.json(
        {
          error: "Invalid description. Maximum length is 4000 characters.",
          details: validation.error.flatten(),
        },
        { status: 400 }
      );
    }

    const body = validation.data;
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "OpenAI API key is not configured." },
        { status: 503 }
      );
    }

    const response = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                'Extract LLM API workload details. Return JSON with a workloads array containing id, provider, model, requests, inputTokens, outputTokens, task, quality, cacheShare and batchShare. Use conservative defaults for missing numeric fields. Do not invent precision.',
            },
            {
              role: "user",
              content: body.description,
            },
          ],
          max_tokens: 700,
        }),
      }
    );

    if (!response.ok) {
      console.error("OpenAI API Error:", response.status);

      return NextResponse.json(
        { error: "The AI provider request failed. Please use Manual Intake." },
        { status: 502 }
      );
    }

    const json = await response.json();
    const content = json.choices?.[0]?.message?.content;

    if (!content) {
      return NextResponse.json(
        { error: "OpenAI returned an empty response." },
        { status: 502 }
      );
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(content);
    } catch {
      return NextResponse.json(
        { error: "OpenAI returned invalid JSON." },
        { status: 502 }
      );
    }

    const parsed = output.safeParse(parsedJson);

    if (!parsed.success) {
      console.error("AI output validation failed.");

      return NextResponse.json(
        { error: "AI response did not match the required format." },
        { status: 422 }
      );
    }

    return NextResponse.json(parsed.data);
  } catch (error) {
    console.error("AI Intake Route Error:", error);

    return NextResponse.json(
      { error: "Something went wrong while processing the request." },
      { status: 500 }
    );
  }
}
