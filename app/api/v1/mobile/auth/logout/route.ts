import {
  extractBearerToken,
  jsonNoStoreError,
  jsonNoStoreSuccess,
  readJsonObject,
} from "@/lib/mobile-auth/http";
import { revokeMobileSession } from "@/lib/mobile-auth/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await readJsonObject(req);
    const accessToken = extractBearerToken(req);
    const refreshToken =
      typeof body.refreshToken === "string" ? body.refreshToken : null;

    const result = await revokeMobileSession({
      accessToken,
      refreshToken,
    });

    return jsonNoStoreSuccess(result, 200);
  } catch (err) {
    return jsonNoStoreError(err);
  }
}
