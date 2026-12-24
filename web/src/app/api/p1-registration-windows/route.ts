import type { NextRequest } from "next/server";
import { forwardPublicData } from "@/lib/public-proxy";

export const GET = (request: NextRequest) => forwardPublicData(request, "/api/v1/p1-registration-windows");
