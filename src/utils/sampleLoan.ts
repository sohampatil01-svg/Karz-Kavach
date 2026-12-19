/**
 * Generates a crisp, realistic illustrative loan offer screenshot (PNG File)
 * using HTML5 Canvas so "Try with a sample loan" sends a real image through
 * the full Gemini extraction, real-cost calculation, verdict, and lender check flow.
 */
export async function generateSampleLoanImageFile(): Promise<File> {
  const width = 1080;
  const height = 1480;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas context for sample loan image.');
  }

  // Wait briefly for web fonts if available
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]);
    } catch {
      // Proceed with fallback fonts
    }
  }

  const sans = '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif';
  const body = '"DM Sans", system-ui, -apple-system, sans-serif';
  const mono = '"IBM Plex Mono", ui-monospace, monospace';

  // Background
  ctx.fillStyle = '#F3F5F8';
  ctx.fillRect(0, 0, width, height);

  // Outer document card
  const cardX = 56;
  const cardY = 56;
  const cardW = width - 112;
  const cardH = height - 112;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.strokeStyle = '#DCE1E8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header banner (lender name is intentionally in the visual banner, not a labeled field)
  ctx.save();
  roundRectTop(ctx, cardX, cardY, cardW, 188, 24);
  ctx.clip();
  ctx.fillStyle = '#1B365D';
  ctx.fillRect(cardX, cardY, cardW, 188);
  ctx.fillStyle = '#264B7F';
  ctx.fillRect(cardX + cardW - 220, cardY - 40, 300, 300);
  ctx.restore();

  // Geometric logo mark in header
  ctx.fillStyle = '#F59E0B';
  roundRect(ctx, cardX + 48, cardY + 54, 72, 72, 16);
  ctx.fill();
  ctx.fillStyle = '#1B365D';
  ctx.font = `700 40px ${sans}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('₹', cardX + 71, cardY + 92);

  // Brand name in header banner
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 44px ${sans}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('FastRupee Instant Loan', cardX + 142, cardY + 88);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = `500 22px ${body}`;
  ctx.fillText('Quick Digital Personal Loan · Sanction & Repayment Summary', cardX + 142, cardY + 128);

  // Quiet specimen mark at top right
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = `600 16px ${mono}`;
  ctx.textAlign = 'right';
  ctx.fillText('SAMPLE DOCUMENT', cardX + cardW - 44, cardY + 42);
  ctx.textAlign = 'left';

  let y = cardY + 242;

  // Title & Borrower line
  ctx.fillStyle = '#111827';
  ctx.font = `700 30px ${sans}`;
  ctx.fillText('Loan Approval Summary', cardX + 48, y);

  ctx.fillStyle = '#4B5563';
  ctx.font = `400 22px ${body}`;
  ctx.fillText('Borrower: Rajesh Sharma   ·   Offer Ref: FR-2026-84192', cardX + 48, y + 38);

  y += 72;
  drawDivider(ctx, cardX + 48, y, cardW - 96);
  y += 38;

  // Highlighted Loan Amount & EMI row
  ctx.fillStyle = '#F7F9FC';
  roundRect(ctx, cardX + 48, y, cardW - 96, 138, 16);
  ctx.fill();
  ctx.strokeStyle = '#E2E7EF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left highlight: Sanctioned Loan Amount
  ctx.fillStyle = '#64748B';
  ctx.font = `500 19px ${body}`;
  ctx.fillText('Sanctioned Loan Amount', cardX + 80, y + 44);
  ctx.fillStyle = '#111827';
  ctx.font = `700 44px ${mono}`;
  ctx.fillText('₹50,000', cardX + 80, y + 102);

  // Vertical divider
  ctx.strokeStyle = '#DCE1E8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + cardW / 2, y + 26);
  ctx.lineTo(cardX + cardW / 2, y + 112);
  ctx.stroke();

  // Right highlight: Monthly EMI
  ctx.fillStyle = '#64748B';
  ctx.font = `500 19px ${body}`;
  ctx.fillText('Monthly EMI (6 months)', cardX + cardW / 2 + 40, y + 44);
  ctx.fillStyle = '#1B365D';
  ctx.font = `700 44px ${mono}`;
  ctx.fillText('₹9,583', cardX + cardW / 2 + 40, y + 102);

  y += 186;

  // Structured rows
  const rows: Array<{ label: string; value: string; sub?: string }> = [
    {
      label: 'Interest Rate',
      value: '2.5% per month (Flat)',
    },
    {
      label: 'Loan Tenure',
      value: '6 months',
    },
    {
      label: 'Processing Fee',
      value: '₹4,500 (9% deducted upfront)',
    },
    {
      label: 'GST on Processing Fee',
      value: '₹810 (18% GST)',
    },
    {
      label: 'Platform / Convenience Fee',
      value: '₹500 (deducted upfront)',
    },
    {
      label: 'Net Amount Transferred to Bank',
      value: '₹44,190',
    },
  ];

  for (const row of rows) {
    ctx.fillStyle = '#4B5563';
    ctx.font = `500 22px ${body}`;
    ctx.fillText(row.label, cardX + 48, y);

    ctx.fillStyle = '#111827';
    ctx.font = `600 23px ${mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, cardX + cardW - 48, y);
    ctx.textAlign = 'left';

    y += 22;
    drawDivider(ctx, cardX + 48, y, cardW - 96);
    y += 40;
  }

  // Charges & Penalty Clauses section
  y += 8;
  ctx.fillStyle = '#111827';
  ctx.font = `700 24px ${sans}`;
  ctx.fillText('Prepayment & Late Payment Terms', cardX + 48, y);
  y += 38;

  const clauses = [
    '• Lock-in Period & Foreclosure: Minimum lock-in period of 3 months.',
    '  Early repayment or foreclosure attracts a 5% fee on remaining principal.',
    '• Late Payment Penalty: ₹500 per overdue day plus 3% per month penal',
    '  interest on the unpaid installment amount.',
    '• Auto-Debit / NACH Bounce Charge: ₹750 per failed payment attempt.',
    '• Total Upfront Deductions: Processing fee, GST, and convenience fee',
    '  (₹5,810 total) are deducted directly before disbursal.',
  ];

  ctx.fillStyle = '#374151';
  ctx.font = `400 20px ${body}`;
  for (const line of clauses) {
    ctx.fillText(line, cardX + 48, y);
    y += 33;
  }

  // Signature block & footer fine print
  const footerTop = cardY + cardH - 178;
  drawDivider(ctx, cardX + 48, footerTop, cardW - 96);

  // Stamp/signature visual
  ctx.strokeStyle = '#1B365D';
  ctx.lineWidth = 1.5;
  roundRect(ctx, cardX + cardW - 298, footerTop + 22, 250, 68, 8);
  ctx.stroke();
  ctx.fillStyle = '#1B365D';
  ctx.font = `600 15px ${mono}`;
  ctx.textAlign = 'center';
  ctx.fillText('DIGITAL AUTHORIZATION', cardX + cardW - 173, footerTop + 49);
  ctx.font = `500 14px ${body}`;
  ctx.fillText('FastRupee Loan Services', cardX + cardW - 173, footerTop + 72);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#64748B';
  ctx.font = `400 16px ${body}`;
  ctx.fillText('App: FastRupee Instant Loan App · support@fastrupee-sample.example', cardX + 48, footerTop + 44);
  ctx.fillText('Illustrative sample specimen only (not a real bank or NBFC license).', cardX + 48, footerTop + 72);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `400 15px ${mono}`;
  ctx.fillText('Ref: Specimen KFS Demo · No RBI CoR number shown on this offer', cardX + 48, footerTop + 114);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to render sample loan image.'));
      },
      'image/png',
      1
    );
  });

  return new File([blob], 'sample-loan-offer.png', { type: 'image/png' });
}

function drawDivider(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.strokeStyle = '#E5E9F0';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function roundRectTop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
