// The QR codes on the crew page, drawn at build time (vite.config.js puts the
// SVG into crew.html), so the page loads no QR code library and calls no
// outside service. Node only.

import QRCode from 'qrcode';

/** The site's canonical address, which the crew page's QR code opens. */
export const SITE_URL = 'https://festibuses.septa.mobi/';

/**
 * A QR code as an SVG: black modules on pure white, with the standard
 * four-module quiet zone, scaling to whatever width it is given.
 */
export async function qrSvg(url, { label = url } = {}) {
  const svg = await QRCode.toString(url, {
    type: 'svg',
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  return svg.replace('<svg ', `<svg role="img" aria-label="QR code for ${label}" `);
}
