import {
  jsonNoStoreError,
  jsonNoStoreSuccess,
  readJsonObject,
} from "@/lib/mobile-auth/http";
import { createMobileSessionForLogin } from "@/lib/mobile-auth/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await readJsonObject(req);
    const result = await createMobileSessionForLogin({
      email: body.email,
      password: body.password,
      deviceName: body.deviceName,
      platform: body.platform,
      appVersion: body.appVersion,
    });
    return jsonNoStoreSuccess(result, 200);
  } catch (err) {
    return jsonNoStoreError(err);
  }
}
