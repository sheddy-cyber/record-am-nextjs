"use client";

// The phone's printed stock sheet (lib/reports.ts generateInventoryStockHTML),
// copied so the paper looks the same: A4, two columns, about 75 items a page.

const printedNow = () => {
  const d = new Date();
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(d);
  return `${date} - ${time}`;
};

// Record Am's document look, as the phone adds it to every printed page.
const DOC_THEME = `
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  body { font-family: 'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; -webkit-font-smoothing: antialiased; }
  * { text-transform: none !important; }
  .header { background: #FFFFFF !important; border-bottom: 1px solid #DDE5E7 !important; border-radius: 0 !important; box-shadow: none !important; }
  .header, .header * { color: #001219 !important; }
  .header p, .header small, .header [class*="sub"], .header [class*="meta"], .header [class*="date"], .header [class*="period"], .header [class*="lbl"] { color: #546B74 !important; }
  h1, .biz-name, .header .title { font-family: 'Geist', -apple-system, 'Segoe UI', Roboto, sans-serif !important; font-weight: 600 !important; letter-spacing: -0.5px !important; }
  table { font-variant-numeric: tabular-nums; }
  th, thead td { background: #FFFFFF !important; color: #3E5560 !important; font-weight: 600 !important; border-color: #DDE5E7 !important; }
  .report-badge { background: #E9EFEF !important; color: #001219 !important; border-color: #DDE5E7 !important; }
</style>`;

export interface InventoryPrintItem {
  name: string;
  quantity: number;
  unit: string;
  reorderLevel: number;
  category?: string;
}

export interface InventoryPrintData {
  business: { name: string; address?: string | null; phone?: string | null };
  branch: { name: string };
  filterType: 'all' | 'low_and_out';
  items: InventoryPrintItem[];
  totalProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function generateInventoryStockHTML(data: InventoryPrintData): string {
  const isAll = data.filterType === 'all';
  const filterLabel = isAll ? 'All stock' : 'Low and out of stock';
  const printedAt = printedNow();

  const rowsHTML: string[] = [];
  const total = data.items.length;

  for (let i = 0; i < total; i += 2) {
    const leftItem = data.items[i];
    const leftNum = i + 1;
    const rightItem = i + 1 < total ? data.items[i + 1] : null;
    const rightNum = i + 2;

    const formatItemQty = (item: InventoryPrintItem) => {
      const formattedCount = Number.isInteger(item.quantity)
        ? `${item.quantity}`
        : item.quantity.toFixed(2).replace(/\.00$/, '');

      let badge = '';
      let qtyColor = '#001219';
      if (item.quantity <= 0) {
        badge = '<span class="badge-out">Out</span>';
        qtyColor = '#AE2012';
      } else if (item.quantity <= item.reorderLevel) {
        badge = '<span class="badge-low">Low</span>';
        qtyColor = '#CA6702';
      }

      return `<span style="color:${qtyColor};font-weight:700;">${formattedCount}</span> <span style="font-size:9.5px;font-weight:400;color:#546B74;">${escapeHtml(item.unit || '')}</span> ${badge}`;
    };

    const leftTDs = `
      <td class="col-num">${leftNum}</td>
      <td class="col-name">${escapeHtml(leftItem.name)}</td>
      <td class="col-qty">${formatItemQty(leftItem)}</td>
    `;

    const rightTDs = rightItem
      ? `
      <td class="col-num">${rightNum}</td>
      <td class="col-name">${escapeHtml(rightItem.name)}</td>
      <td class="col-qty">${formatItemQty(rightItem)}</td>
      `
      : `
      <td class="col-num"></td>
      <td class="col-name"></td>
      <td class="col-qty"></td>
      `;

    rowsHTML.push(`
      <tr>
        ${leftTDs}
        <td class="col-divider"></td>
        ${rightTDs}
      </tr>
    `);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Inventory Stock Sheet - ${filterLabel}</title>
<style>
  @page {
    size: A4 portrait;
    margin: 8mm 8mm 10mm 8mm;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #0B2A33;
    background: #ffffff;
    padding: 0;
    font-size: 11px;
    line-height: 1.25;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #001219;
    padding-bottom: 8px;
    margin-bottom: 8px;
  }
  .biz-info h1 {
    font-size: 17px;
    font-weight: 800;
    color: #001219;
    letter-spacing: -0.2px;
  }
  .biz-info p {
    font-size: 11px;
    color: #3E5560;
    margin-top: 1px;
  }
  .report-meta {
    text-align: right;
  }
  .report-badge {
    display: inline-block;
    font-size: 10.5px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 3px 8px;
    border-radius: 4px;
    background: #001219;
    color: #ffffff;
    margin-bottom: 3px;
  }
  .report-date {
    font-size: 10px;
    color: #546B74;
  }
  .summary-bar {
    display: flex;
    justify-content: space-between;
    background: #FFFFFF;
    border: 1px solid #DDE5E7;
    border-radius: 4px;
    padding: 5px 12px;
    margin-bottom: 10px;
    font-size: 11px;
  }
  .summary-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .summary-item .label { color: #546B74; }
  .summary-item .value { font-weight: 700; color: #001219; }
  .summary-item .value.low { color: #CA6702; }
  .summary-item .value.out { color: #AE2012; }

  table.stock-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  thead {
    display: table-header-group;
  }
  tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  th {
    background: #001219;
    color: #ffffff;
    font-weight: 700;
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 4px 6px;
    border: 1px solid #001219;
  }
  td {
    padding: 3.5px 6px;
    font-size: 10px;
    border-bottom: 1px solid #DDE5E7;
    vertical-align: middle;
  }
  tr:nth-child(even) td {
    background-color: #FFFFFF;
  }
  .col-num {
    width: 24px;
    text-align: center;
    font-weight: 700;
    color: #546B74;
    font-size: 9px;
  }
  .col-name {
    text-align: left;
    font-weight: 500;
    color: #001219;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .col-qty {
    width: 82px;
    text-align: right;
    white-space: nowrap;
  }
  .col-divider {
    width: 10px;
    border-top: none;
    border-bottom: none;
    background: transparent !important;
    padding: 0;
    border-right: 1.5px solid #C9D5D8;
  }
  th.col-divider {
    border: none;
    background: transparent !important;
  }
  .badge-low {
    display: inline-block;
    font-size: 8px;
    color: #9A4E02;
    background: #FBEBD6;
    padding: 0.5px 3px;
    border-radius: 2px;
    margin-left: 2px;
    font-weight: 700;
  }
  .badge-out {
    display: inline-block;
    font-size: 8px;
    color: #9B2226;
    background: #F5DAD4;
    padding: 0.5px 3px;
    border-radius: 2px;
    margin-left: 2px;
    font-weight: 800;
  }
  .footer {
    margin-top: 10px;
    padding-top: 6px;
    border-top: 1px dashed #C9D5D8;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: #7A8F96;
  }
</style>
${DOC_THEME}</head>
<body>
  <div class="header">
    <div class="biz-info">
      <h1>${escapeHtml(data.business.name)}</h1>
      <p>${escapeHtml(data.branch.name)}${data.business.address ? ' &bull; ' + escapeHtml(data.business.address) : ''}${data.business.phone ? ' &bull; ' + escapeHtml(data.business.phone) : ''}</p>
    </div>
    <div class="report-meta">
      <div class="report-badge">${filterLabel}</div>
      <div class="report-date">${printedAt}</div>
    </div>
  </div>

  <div class="summary-bar">
    <div class="summary-item">
      <span class="label">Items Listed:</span>
      <span class="value">${data.items.length}</span>
    </div>
    <div class="summary-item">
      <span class="label">Low Stock:</span>
      <span class="value low">${data.lowStockCount}</span>
    </div>
    <div class="summary-item">
      <span class="label">Out of Stock:</span>
      <span class="value out">${data.outOfStockCount}</span>
    </div>
    <div class="summary-item">
      <span class="label">Total Catalog:</span>
      <span class="value">${data.totalProducts}</span>
    </div>
  </div>

  <table class="stock-table">
    <thead>
      <tr>
        <th class="col-num">#</th>
        <th class="col-name" style="text-align:left;">Item Name</th>
        <th class="col-qty" style="text-align:right;">Available Qty</th>
        <th class="col-divider"></th>
        <th class="col-num">#</th>
        <th class="col-name" style="text-align:left;">Item Name</th>
        <th class="col-qty" style="text-align:right;">Available Qty</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHTML.join('')}
    </tbody>
  </table>

  <div class="footer">
    <span>Record Am &bull; Physical Stock Take Sheet</span>
    <span>Printed on ${printedAt}</span>
  </div>
</body>
</html>`;
}


/** Prints a whole HTML page from a hidden frame (the print dialog also saves it as PDF). */
export function printHtml(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) return;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  if (doc.readyState === "complete") setTimeout(go, 50);
  else frame.onload = go;
}
