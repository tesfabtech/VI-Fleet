import { NextRequest } from "next/server";
import { resolveAuthContext } from "@/lib/driver-trip/auth-context";
import { uploadTripEvidence } from "@/lib/driver-trip/evidence-service";
import { jsonSuccess, jsonError } from "@/lib/driver-trip/api-response";
import { isUuid } from "@/lib/department-auth";
import {
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  MAX_EVIDENCE_FILE_SIZE_MB,
  MAX_EVIDENCE_MULTIPART_OVERHEAD_BYTES,
  ServiceError,
  ValidationError,
  type TripEvidenceType,
} from "@/lib/driver-trip/types";

type RouteProps = {
  params: Promise<{ tripId: string }>;
};

export async function POST(req: NextRequest, { params }: RouteProps) {
  try {
    const authContext = await resolveAuthContext(req);
    const { tripId } = await params;
    if (!isUuid(tripId)) {
      throw new ValidationError("Invalid trip ID format.");
    }

    // Reject obviously oversized multipart requests before buffering the body in memory.
    const rawContentLength = req.headers.get("content-length");
    if (rawContentLength) {
      const contentLength = Number(rawContentLength);
      const maxRequestBytes =
        MAX_EVIDENCE_FILE_SIZE_BYTES + MAX_EVIDENCE_MULTIPART_OVERHEAD_BYTES;
      if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
        throw new ServiceError(
          `Request payload exceeds maximum allowed evidence upload size of ${MAX_EVIDENCE_FILE_SIZE_MB} MB.`,
          413,
          "PAYLOAD_TOO_LARGE",
          {
            maxFileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES,
            contentLengthBytes: contentLength,
          },
        );
      }
    }

    const formData = await req.formData();
    const rawFile = formData.get("file");
    const evidenceType = (formData.get("evidenceType") as TripEvidenceType) || "START_ODOMETER_PHOTO";
    const rawOdo = formData.get("odometerReading");
    const odometerReading = rawOdo ? Number(rawOdo) : null;

    if (!rawFile || typeof rawFile === "string") {
      throw new ValidationError("No file attached in multipart form data ('file' key).");
    }

    const file = rawFile as File;
    if (file.size === 0) {
      throw new ValidationError("Uploaded file is empty.");
    }

    if (file.size > MAX_EVIDENCE_FILE_SIZE_BYTES) {
      throw new ServiceError(
        `Image size (${(file.size / 1024 / 1024).toFixed(2)} MB) exceeds maximum allowed size of ${MAX_EVIDENCE_FILE_SIZE_MB} MB.`,
        413,
        "PAYLOAD_TOO_LARGE",
        {
          maxFileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES,
          actualFileSizeBytes: file.size,
        },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuffer);

    const evidence = await uploadTripEvidence(
      {
        tripId,
        evidenceType,
        fileName: file.name || "evidence.jpg",
        mimeType: file.type,
        fileBuffer,
        odometerReading,
      },
      authContext,
    );

    return jsonSuccess(evidence, "Photo evidence uploaded successfully.", 201);
  } catch (err) {
    return jsonError(err);
  }
}
