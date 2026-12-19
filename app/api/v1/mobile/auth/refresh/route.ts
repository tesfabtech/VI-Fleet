import {
  jsonNoStoreError,
  jsonNoStoreSuccess,
  readJsonObject,
} from "@/lib/mobile-auth/http";
import { rotateMobileSession } from "@/lib/mobile-auth/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await readJsonObject(req);
    const result = await rotateMobileSession({
      refreshToken: body.refreshToken,
    });
    return jsonNoStoreSuccess(result, 200);
  } catch (err) {
    return jsonNoStoreError(err);
  }
}
