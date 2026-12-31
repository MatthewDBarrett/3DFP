import type { APIRoute } from 'astro';
import { list } from '@vercel/blob';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;

interface TourMeta {
  slug?: string;
  title?: string;
  active?: boolean;
  publishedAt?: string;
  expiresAt?: string;
}

function brandedMessagePage(status: number, heading: string, body: string): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading} | 3DFloorPlans.com.au</title>
  <style>
    body { margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 480px; background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 36px; text-align: center; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06); }
    .brand { font-size: 13px; font-weight: 800; letter-spacing: -0.02em; color: #1e293b; margin-bottom: 18px; }
    .brand span { color: #2563eb; }
    h1 { font-size: 24px; margin: 0 0 10px; }
    p { font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 24px; }
    a { display: inline-block; background: #0f172a; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 11px 22px; border-radius: 10px; }
    a:hover { background: #1e293b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">3DFLOORPLANS<span>.COM.AU</span></div>
    <h1>${heading}</h1>
    <p>${body}</p>
    <a href="https://3dfloorplans.com.au">Back to 3DFloorPlans.com.au</a>
  </div>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

export const GET: APIRoute = async ({ params }) => {
  const slug = (params.slug ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return brandedMessagePage(
      404,
      'Tour not found',
      'We could not find a 3D property tour at this address. Please check the link and try again.'
    );
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN || import.meta.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return brandedMessagePage(
      503,
      'Tour hosting unavailable',
      'Our tour hosting service is temporarily unavailable. Please try again shortly.'
    );
  }

  try {
    const prefix = `tours/${slug}/`;
    const { blobs } = await list({ prefix, token });

    const indexBlob = blobs.find((b) => b.pathname === `${prefix}index.html`);
    const metaBlob = blobs.find((b) => b.pathname === `${prefix}meta.json`);

    if (!indexBlob) {
      return brandedMessagePage(
        404,
        'Tour not found',
        'We could not find a 3D property tour at this address. It may have been removed or the link may be incorrect.'
      );
    }

    if (metaBlob) {
      const metaRes = await fetch(metaBlob.url, { cache: 'no-store' });
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as TourMeta;
        const expired = Boolean(meta.expiresAt && Date.parse(meta.expiresAt) < Date.now());
        if (meta.active === false || expired) {
          return brandedMessagePage(
            410,
            'This 3D property tour has expired',
            'Hosting for this listing has ended or been deactivated by the agent. Contact the listing agent for updated property details.'
          );
        }
      }
    }

    const upstream = await fetch(indexBlob.url);
    if (!upstream.ok || !upstream.body) {
      return brandedMessagePage(
        502,
        'Unable to load tour',
        'Something went wrong while loading this 3D property tour. Please refresh the page and try again.'
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  } catch {
    return brandedMessagePage(
      502,
      'Unable to load tour',
      'Something went wrong while loading this 3D property tour. Please try again shortly.'
    );
  }
};
