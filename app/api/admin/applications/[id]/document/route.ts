import { NextResponse } from "next/server";
import {
  downloadOfficialDocumentBytes,
  sanitizeDocumentFileName,
} from "@/lib/organization-application/document-service";
import { prisma } from "@/lib/prisma";
import { ForbiddenError, requireSystemAdministrator, UnauthorizedError } from "@/lib/rbac";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleAdminApplicationDocumentDownload(
  applicationId: string,
  deps: {
    requireAdmin: () => Promise<unknown>;
    findApplicationDoc: (id: string) => Promise<{
      officialDocumentKey: string | null;
      officialDocumentFileName: string | null;
      officialDocumentMimeType: string | null;
    } | null>;
    downloadDoc: (
      key: string,
    ) => Promise<{ buffer: Buffer; contentType: string | null } | null>;
  },
): Promise<NextResponse> {
  try {
    await deps.requireAdmin();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!UUID_PATTERN.test(applicationId)) {
    return NextResponse.json(
      { error: "Invalid application ID" },
      { status: 400 },
    );
  }

  const application = await deps.findApplicationDoc(applicationId);
  if (!application || !application.officialDocumentKey) {
    return NextResponse.json(
      { error: "Official document not found" },
      { status: 404 },
    );
  }

  const downloaded = await deps.downloadDoc(application.officialDocumentKey);
  if (!downloaded) {
    return NextResponse.json(
      { error: "Unable to retrieve document from storage" },
      { status: 502 },
    );
  }

  const safeName = sanitizeDocumentFileName(
    application.officialDocumentFileName || "official-document",
  ).replace(/"/g, "");
  const contentType =
    application.officialDocumentMimeType ||
    downloaded.contentType ||
    "application/octet-stream";

  return new NextResponse(new Uint8Array(downloaded.buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;

  return handleAdminApplicationDocumentDownload(id, {
    requireAdmin: requireSystemAdministrator,
    findApplicationDoc: (appId) =>
      prisma.organizationApplication.findUnique({
        where: { id: appId },
        select: {
          officialDocumentKey: true,
          officialDocumentFileName: true,
          officialDocumentMimeType: true,
        },
      }),
    downloadDoc: downloadOfficialDocumentBytes,
  });
}
