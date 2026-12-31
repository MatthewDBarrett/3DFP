import type { APIRoute } from 'astro';
import { Resend } from 'resend';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const apiKey = import.meta.env.RESEND_API_KEY;
    if (!apiKey) {
      return jsonResponse(
        { error: 'Email service is not configured yet. Please email matt@3dfloorplans.com.au directly.' },
        500
      );
    }

    const data = await request.formData();

    const name = getString(data, 'name');
    const agency = getString(data, 'agency');
    const email = getString(data, 'email');
    const phone = getString(data, 'phone');
    const property = getString(data, 'property');
    const tier = getString(data, 'tier');
    const photosUrl = getString(data, 'photosUrl');
    const message = getString(data, 'message');
    const rightsConfirmed = getString(data, 'rightsConfirmed') === 'yes';
    const portfolioConsent = getString(data, 'portfolioConsent') === 'yes';
    const addons = data
      .getAll('addons')
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());

    const blueprintEntry = data.get('blueprint');
    const blueprint = blueprintEntry instanceof File && blueprintEntry.size > 0 ? blueprintEntry : null;

    if (!name || !email) {
      return jsonResponse({ error: 'Please provide your name and email address.' }, 400);
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
    }

    if (!rightsConfirmed) {
      return jsonResponse(
        { error: 'Please confirm you hold permission to supply this floor plan and any linked photos.' },
        400
      );
    }

    if (!blueprint) {
      return jsonResponse({ error: 'Please attach a 2D floor plan file (PDF, JPG, or PNG).' }, 400);
    }

    const ext = getExtension(blueprint.name);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return jsonResponse({ error: 'Unsupported file type. Please upload a PDF, JPG, or PNG floor plan.' }, 400);
    }

    if (blueprint.size > MAX_FILE_BYTES) {
      return jsonResponse({ error: 'Floor plan file must be 10 MB or smaller.' }, 400);
    }

    const buffer = Buffer.from(await blueprint.arrayBuffer());
    const resend = new Resend(apiKey);

    const safeAddons = addons.length > 0 ? addons.map(escapeHtml).join(', ') : 'None selected';
    const safePhotosLink =
      photosUrl && /^https?:\/\//i.test(photosUrl)
        ? `<a href="${escapeHtml(photosUrl)}">${escapeHtml(photosUrl)}</a>`
        : photosUrl
          ? escapeHtml(photosUrl)
          : 'Not provided';

    const subjectLabel = agency ? `${name} (${agency})` : name;

    const { error } = await resend.emails.send({
      from: '3D Floor Plans <quotes@3dfloorplans.com.au>',
      to: 'matt@3dfloorplans.com.au',
      replyTo: email,
      subject: `New 3D Walkthrough Request: ${subjectLabel}`,
      html: `
        <h2>New 3D Walkthrough Request</h2>
        <table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:sans-serif;font-size:14px;">
          <tr><td><strong>Client:</strong></td><td>${escapeHtml(name)}</td></tr>
          <tr><td><strong>Agency:</strong></td><td>${escapeHtml(agency || 'Not provided')}</td></tr>
          <tr><td><strong>Email:</strong></td><td>${escapeHtml(email)}</td></tr>
          <tr><td><strong>Mobile:</strong></td><td>${escapeHtml(phone || 'Not provided')}</td></tr>
          <tr><td><strong>Property:</strong></td><td>${escapeHtml(property || 'Not provided')}</td></tr>
          <tr><td><strong>Package:</strong></td><td>${escapeHtml(tier || 'Not specified')}</td></tr>
          <tr><td><strong>Add-Ons:</strong></td><td>${safeAddons}</td></tr>
          <tr><td><strong>Photos Link:</strong></td><td>${safePhotosLink}</td></tr>
          <tr><td><strong>Rights Confirmed:</strong></td><td>Yes</td></tr>
          <tr><td><strong>Portfolio Consent:</strong></td><td>${portfolioConsent ? 'Yes' : 'No'}</td></tr>
          <tr><td><strong>Attachment:</strong></td><td>${escapeHtml(blueprint.name)} (${Math.round(blueprint.size / 1024)} KB)</td></tr>
        </table>
        <p style="font-family:sans-serif;font-size:14px;margin-top:16px;"><strong>Notes:</strong><br/>${escapeHtml(message || 'None').replace(/\n/g, '<br/>')}</p>
      `,
      attachments: [
        {
          filename: blueprint.name,
          content: buffer,
        },
      ],
    });

    if (error) {
      return jsonResponse({ error: 'Failed to send request. Please try again shortly.' }, 502);
    }

    return jsonResponse({ message: 'Success' }, 200);
  } catch {
    return jsonResponse({ error: 'Server error while processing your request.' }, 500);
  }
};
