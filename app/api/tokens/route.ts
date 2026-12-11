import { NextResponse } from "next/server";
import { getTokens } from "../../../lib/tokens";

export const revalidate = 600;

export async function GET() {
  const { tokens, source } = await getTokens();
  return NextResponse.json({ tokens, source, count: tokens.length });
}
