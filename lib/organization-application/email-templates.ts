export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

export function buildApplicationSubmittedEmailContent(input: {
  organizationName: string;
  applicationNumber: string;
  trackingUrl: string;
}): EmailContent {
  const safeOrgName = escapeEmailHtml(input.organizationName);
  const safeRef = escapeEmailHtml(input.applicationNumber);
  const safeTrackingUrl = escapeEmailHtml(input.trackingUrl);

  return {
    subject: `VI-Fleet application received (${input.applicationNumber})`,
    text: [
      `We received the organization onboarding application for ${input.organizationName}.`,
      "",
      `Reference number: ${input.applicationNumber}`,
      "",
      "Submitting an application does not mean your organization has been approved yet.",
      "Our system administration team will review your organization details and official documentation before making a decision.",
      "",
      "Track your application status:",
      input.trackingUrl,
      "",
      "Keep your reference number safe. You will need this reference number and your contact email to view updates.",
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;max-width:600px;margin:auto;color:#142B45">
        <h2>Application Received</h2>
        <p>We received the organization onboarding application for <strong>${safeOrgName}</strong>.</p>
        <p>
          <strong>Reference Number:</strong>
          <code style="background:#f1f5f9;padding:4px 8px;border-radius:4px;font-weight:bold">${safeRef}</code>
        </p>
        <p>Please note that submitting an application does not mean it is approved yet. Our team will review your organization profile and official document before making a decision.</p>
        <p>
          <a href="${safeTrackingUrl}" style="display:inline-block;padding:12px 20px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold">
            Track Application Status
          </a>
        </p>
        <p style="font-size:13px;color:#475569">Keep your reference number safe. You will need it together with your registered contact email to check progress.</p>
      </div>
    `,
  };
}

export function buildApplicationUnderReviewEmailContent(input: {
  organizationName: string;
  applicationNumber: string;
  trackingUrl: string;
}): EmailContent {
  const safeOrgName = escapeEmailHtml(input.organizationName);
  const safeRef = escapeEmailHtml(input.applicationNumber);
  const safeTrackingUrl = escapeEmailHtml(input.trackingUrl);

  return {
    subject: `VI-Fleet application under review (${input.applicationNumber})`,
    text: [
      `Your VI-Fleet organization application for ${input.organizationName} is now under review.`,
      "",
      `Reference number: ${input.applicationNumber}`,
      "",
      "Our administration team has started reviewing your organization details and official documentation.",
      "",
      "Track your application status:",
      input.trackingUrl,
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;max-width:600px;margin:auto;color:#142B45">
        <h2>Application Under Review</h2>
        <p>Your organization onboarding application for <strong>${safeOrgName}</strong> is now under review.</p>
        <p>
          <strong>Reference Number:</strong>
          <code style="background:#f1f5f9;padding:4px 8px;border-radius:4px;font-weight:bold">${safeRef}</code>
        </p>
        <p>Our administration team is currently verifying your organization profile and documentation.</p>
        <p>
          <a href="${safeTrackingUrl}" style="display:inline-block;padding:12px 20px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold">
            Track Application Status
          </a>
        </p>
      </div>
    `,
  };
}

export function buildApplicationApprovedEmailContent(input: {
  organizationName: string;
  invitationUrl: string;
  applicationNumber?: string;
  trackingUrl?: string;
}): EmailContent {
  const safeOrgName = escapeEmailHtml(input.organizationName);
  const safeInvitationUrl = escapeEmailHtml(input.invitationUrl);
  const safeRef = input.applicationNumber
    ? escapeEmailHtml(input.applicationNumber)
    : null;
  const safeTrackingUrl = input.trackingUrl
    ? escapeEmailHtml(input.trackingUrl)
    : null;

  return {
    subject: input.applicationNumber
      ? `VI-Fleet application approved (${input.applicationNumber}) — Set up your administrator account`
      : "Set up your VI-Fleet administrator account",
    text: [
      `Your organization, ${input.organizationName}, has been approved for VI-Fleet.`,
      ...(input.applicationNumber
        ? [`Reference number: ${input.applicationNumber}`]
        : []),
      "",
      "Use this link to set up your administrator account:",
      input.invitationUrl,
      ...(input.trackingUrl
        ? ["", "View application status:", input.trackingUrl]
        : []),
      "",
      "This invitation expires in 48 hours and can only be used once.",
      "If you were not expecting this email, you can ignore it.",
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;max-width:600px;margin:auto;color:#142B45">
        <h2>Welcome to VI-Fleet</h2>
        <p>Your organization, <strong>${safeOrgName}</strong>, has been approved.</p>
        ${
          safeRef
            ? `<p><strong>Reference Number:</strong> <code style="background:#f1f5f9;padding:4px 8px;border-radius:4px;font-weight:bold">${safeRef}</code></p>`
            : ""
        }
        <p>Use the button below to set up your administrator account.</p>
        <p>
          <a
            href="${safeInvitationUrl}"
            style="display:inline-block;padding:12px 20px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold"
          >
            Set up administrator account
          </a>
        </p>
        ${
          safeTrackingUrl
            ? `<p style="font-size:13px"><a href="${safeTrackingUrl}" style="color:#1d4ed8">View application status</a></p>`
            : ""
        }
        <p>This invitation expires in 48 hours and can only be used once.</p>
        <p>If you were not expecting this email, you can ignore it.</p>
      </div>
    `,
  };
}

export function buildApplicationRejectedEmailContent(input: {
  organizationName: string;
  applicationNumber: string;
  rejectionReason?: string | null;
  trackingUrl: string;
}): EmailContent {
  const trimmedReason =
    typeof input.rejectionReason === "string"
      ? input.rejectionReason.replace(/\r\n/g, "\n").trim()
      : "";
  const effectiveReason =
    trimmedReason.length > 0 ? trimmedReason : "No specific reason provided.";

  const safeReason = escapeEmailHtml(effectiveReason);
  const safeTrackingUrl = escapeEmailHtml(input.trackingUrl);

  const text = [
    "Dear Applicant,",
    "",
    "We regret to inform you that your application has been reviewed and unfortunately cannot be approved at this time.",
    "",
    "The application was rejected for the following reason:",
    "",
    `Reason: ${effectiveReason}`,
    "",
    "We encourage you to review the stated reason and address the identified issues before submitting a new application, if resubmission is permitted.",
    "",
    "Thank you for your interest and understanding.",
    "",
    "Best regards,",
    "Application Review Team",
  ].join("\n");

  const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.6;max-width:600px;margin:auto;color:#142B45">
        <p>Dear Applicant,</p>
        <p>We regret to inform you that your application has been reviewed and unfortunately cannot be approved at this time.</p>
        <p>The application was rejected for the following reason:</p>
        <p style="margin:16px 0;padding:12px 16px;border-left:4px solid #dc2626;background:#fef2f2;color:#7f1d1d;white-space:pre-wrap"><strong>Reason:</strong> ${safeReason}</p>
        <p>We encourage you to review the stated reason and address the identified issues before submitting a new application, if resubmission is permitted.</p>
        <p>Thank you for your interest and understanding.</p>
        <p>Best regards,<br />Application Review Team</p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0" />
        <p style="font-size:12px;color:#64748b">
          Reference: <code>${escapeEmailHtml(input.applicationNumber)}</code> (${escapeEmailHtml(input.organizationName)}) &bull;
          <a href="${safeTrackingUrl}" style="color:#1d4ed8">View application status</a>
        </p>
      </div>
    `;

  return {
    subject: `Application Update: Rejected (${input.applicationNumber}) — ${input.organizationName}`,
    text,
    html,
  };
}

export function buildAdministratorInvitationReminderEmailContent(input: {
  organizationName: string;
  applicationNumber: string;
  trackingUrl: string;
}): EmailContent {
  const safeOrgName = escapeEmailHtml(input.organizationName);
  const safeRef = escapeEmailHtml(input.applicationNumber);
  const safeTrackingUrl = escapeEmailHtml(input.trackingUrl);

  return {
    subject: `Reminder: Complete your VI-Fleet administrator setup (${input.applicationNumber})`,
    text: [
      `This is a reminder that ${input.organizationName} has been approved for VI-Fleet.`,
      "",
      `Reference number: ${input.applicationNumber}`,
      "",
      "An active administrator account setup invitation was sent to this email address. Please locate your setup email and complete your password setup before the 48-hour invitation link expires.",
      "",
      "Track your application status:",
      input.trackingUrl,
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;max-width:600px;margin:auto;color:#142B45">
        <h2>Administrator Setup Reminder</h2>
        <p>Your organization, <strong>${safeOrgName}</strong>, has been approved for VI-Fleet.</p>
        <p>
          <strong>Reference Number:</strong>
          <code style="background:#f1f5f9;padding:4px 8px;border-radius:4px;font-weight:bold">${safeRef}</code>
        </p>
        <p>An administrator setup invitation is awaiting completion for your organization. Please use the setup link previously delivered to this email address before it expires.</p>
        <p>
          <a href="${safeTrackingUrl}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold">
            View Application Status
          </a>
        </p>
      </div>
    `,
  };
}
