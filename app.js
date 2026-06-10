// =============================================
// BACKGROUND PARTICLES (Canvas-based)
// =============================================
(function initCanvas() {
  const canvas = document.getElementById('bgCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  const COLORS = [
    'rgba(201,168,76,',
    'rgba(232,201,122,',
    'rgba(160,128,50,',
  ];

  const particles = Array.from({ length: 35 }, () => ({
    x:    Math.random() * window.innerWidth,
    y:    Math.random() * window.innerHeight,
    r:    Math.random() * 2.5 + 1,
    speedY: -(Math.random() * 0.5 + 0.15),
    speedX: (Math.random() - 0.5) * 0.2,
    alpha: Math.random() * 0.35 + 0.05,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  }));

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color + p.alpha + ')';
      ctx.fill();

      p.x += p.speedX;
      p.y += p.speedY;

      if (p.y < -10) {
        p.y = canvas.height + 10;
        p.x = Math.random() * canvas.width;
      }
    }
    requestAnimationFrame(draw);
  }
  draw();
})();

// =============================================
// STATE
// =============================================
let selectedFile = null;
let processedPdfBytes = null;

// =============================================
// DOM REFERENCES
// =============================================
const uploadZone      = document.getElementById('uploadZone');
const pdfInput        = document.getElementById('pdfInput');
const btnSelectFile   = document.getElementById('btnSelectFile');
const fileInfo        = document.getElementById('fileInfo');
const fileName        = document.getElementById('fileName');
const fileSize        = document.getElementById('fileSize');
const btnRemoveFile   = document.getElementById('btnRemoveFile');
const btnProcess      = document.getElementById('btnProcess');
const processInfo     = document.getElementById('processInfo');
const progressWrapper = document.getElementById('progressWrapper');
const progressBar     = document.getElementById('progressBar');
const progressText    = document.getElementById('progressText');
const successCard     = document.getElementById('successCard');
const successMsg      = document.getElementById('successMsg');
const btnDownload     = document.getElementById('btnDownload');
const btnNew          = document.getElementById('btnNew');

// =============================================
// STAMP CONFIGURATION
// =============================================
const STAMP_CONFIGS = {
  top_secret: {
    arabicLabel:  'سري جداً',
    englishLabel: 'TOP SECRET',
    color: { r: 0.88, g: 0.08, b: 0.08 },
  },
  limited: {
    arabicLabel:  'محدود النشر',
    englishLabel: 'LIMITED',
    color: { r: 0.93, g: 0.44, b: 0.04 },
  },
  publishable: {
    arabicLabel:  'قابل للنشر',
    englishLabel: 'PUBLISHABLE',
    color: { r: 0.04, g: 0.62, b: 0.22 },
  }
};

// =============================================
// FILE UPLOAD HANDLING
// =============================================
btnSelectFile.addEventListener('click', (e) => {
  e.stopPropagation();
  pdfInput.click();
});

uploadZone.addEventListener('click', () => {
  if (!selectedFile) pdfInput.click();
});

pdfInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleFileSelected(file);
});

// Drag & Drop
uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', () => {
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file && file.type === 'application/pdf') {
    handleFileSelected(file);
  } else {
    showToast('الرجاء اختيار ملف PDF فقط', 'error');
  }
});

function handleFileSelected(file) {
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    showToast('الرجاء اختيار ملف PDF فقط', 'error');
    return;
  }
  selectedFile = file;
  fileName.textContent = file.name;
  fileSize.textContent = formatFileSize(file.size);
  uploadZone.style.display = 'none';
  fileInfo.style.display = 'flex';
  btnProcess.disabled = false;
  processInfo.innerHTML = `<div class="info-icon">✅</div><p>الملف جاهز – اختر نوع الختم وانقر على "تطبيق الختم"</p>`;
  successCard.style.display = 'none';
  progressWrapper.style.display = 'none';
  processedPdfBytes = null;
}

btnRemoveFile.addEventListener('click', resetFileUpload);

function resetFileUpload() {
  selectedFile = null;
  processedPdfBytes = null;
  pdfInput.value = '';
  uploadZone.style.display = '';
  fileInfo.style.display = 'none';
  successCard.style.display = 'none';
  progressWrapper.style.display = 'none';
  btnProcess.disabled = true;
  processInfo.innerHTML = `<div class="info-icon">ℹ️</div><p>قم برفع ملف PDF أولاً لتفعيل زر المعالجة</p>`;
}

// =============================================
// PROCESS BUTTON
// =============================================
btnProcess.addEventListener('click', processDocument);

async function processDocument() {
  if (!selectedFile) return;

  const stampType = document.querySelector('input[name="stampType"]:checked')?.value || 'top_secret';
  const position  = document.querySelector('input[name="stampPosition"]:checked')?.value || 'diagonal';
  const stampCfg  = STAMP_CONFIGS[stampType];

  btnProcess.disabled = true;
  successCard.style.display = 'none';
  progressWrapper.style.display = 'block';
  setProgress(5, 'جارٍ قراءة الملف...');

  try {
    const arrayBuffer = await selectedFile.arrayBuffer();
    setProgress(20, 'جارٍ تحليل المستند...');

    // Only rgb needed — no fonts required (text rendered via canvas)
    const { PDFDocument, rgb } = PDFLib;

    const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
    setProgress(40, 'جارٍ تحضير الختم...');

    const pages = pdfDoc.getPages();
    const total = pages.length;

    setProgress(55, `جارٍ تطبيق الختم على ${total} صفحة...`);

    // Pre-render stamp canvases once, reuse PNG bytes per page
    const stampImages = await preRenderStampImages(pdfDoc, stampCfg, position);

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();
      drawStampOnPage(page, stampImages, width, height, position, rgb, stampCfg.color);

      const pct = 55 + Math.round(((i + 1) / total) * 35);
      setProgress(pct, `تتم معالجة الصفحة ${i + 1} من ${total}...`);
    }

    setProgress(92, 'جارٍ حفظ الملف...');
    const pdfBytes = await pdfDoc.save();
    processedPdfBytes = pdfBytes;

    setProgress(100, 'اكتملت المعالجة!');
    await new Promise(r => setTimeout(r, 400));
    downloadPdf(pdfBytes, selectedFile.name, stampCfg.arabicLabel);

    progressWrapper.style.display = 'none';
    successCard.style.display = 'block';
    successMsg.textContent = `تم إضافة ختم "${stampCfg.arabicLabel}" على جميع الـ ${total} صفحة وبدأ التحميل تلقائياً`;
    btnProcess.disabled = false;

  } catch (err) {
    console.error(err);
    progressWrapper.style.display = 'none';
    btnProcess.disabled = false;
    showToast(`حدث خطأ: ${err.message || 'تعذر معالجة الملف'}`, 'error');
  }
}

// =============================================
// CANVAS UTILITIES
// =============================================

/** Convert a canvas to PNG bytes (Uint8Array) */
function canvasToPngBytes(canvas) {
  const dataUrl = canvas.toDataURL('image/png');
  const base64  = dataUrl.split(',')[1];
  const binary  = atob(base64);
  const bytes   = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Build a stamp canvas image.
 * Uses the browser's own font rendering, so Arabic/Unicode text works perfectly.
 *
 * @returns {{ canvas, naturalW, naturalH }}
 *   naturalW/naturalH are the PDF-space dimensions (canvas pixels / SCALE)
 */
function buildStampCanvas(arabicText, englishText, r, g, b, fontSize, angleDeg, opacity) {
  const SCALE = 3; // high-DPI factor for crisp output

  const canvas = document.createElement('canvas');
  const ctx    = canvas.getContext('2d');

  const arabFontSize = Math.round(fontSize * SCALE);
  const engFontSize  = Math.round(fontSize * 0.46 * SCALE);

  // Measure text widths
  ctx.font = `900 ${arabFontSize}px Tajawal, Cairo, Arial, sans-serif`;
  const arabW = ctx.measureText(arabicText).width;

  ctx.font = `bold ${engFontSize}px Arial, Helvetica, sans-serif`;
  const engW = ctx.measureText(englishText).width;

  const innerW = Math.max(arabW, engW);
  const padX   = fontSize * 0.9  * SCALE;
  const padY   = fontSize * 0.42 * SCALE;
  const boxW   = innerW + padX * 2;
  const boxH   = arabFontSize + engFontSize + padY * 2.6;

  // Canvas must be large enough for the rotated stamp + margin
  const rad    = (angleDeg * Math.PI) / 180;
  const rotW   = Math.abs(boxW * Math.cos(rad)) + Math.abs(boxH * Math.sin(rad));
  const rotH   = Math.abs(boxW * Math.sin(rad)) + Math.abs(boxH * Math.cos(rad));
  const margin = 18 * SCALE;

  canvas.width  = Math.ceil(rotW + margin * 2);
  canvas.height = Math.ceil(rotH + margin * 2);

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const rInt = Math.round(r * 255);
  const gInt = Math.round(g * 255);
  const bInt = Math.round(b * 255);

  const colorStr = `rgba(${rInt}, ${gInt}, ${bInt}, ${opacity})`;
  const bgStr    = `rgba(${rInt}, ${gInt}, ${bInt}, ${(opacity * 0.1).toFixed(3)})`;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);

  // ── Outer box ──────────────────────────────
  const lw = Math.max(3, fontSize * 0.065) * SCALE;
  ctx.lineWidth   = lw;
  ctx.strokeStyle = colorStr;
  ctx.fillStyle   = bgStr;
  ctx.fillRect  (-boxW / 2, -boxH / 2, boxW, boxH);
  ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);

  // ── Inner border ───────────────────────────
  const inset = lw * 1.6;
  ctx.lineWidth   = lw * 0.5;
  ctx.globalAlpha = 0.6;
  ctx.strokeRect(
    -boxW / 2 + inset,
    -boxH / 2 + inset,
    boxW - inset * 2,
    boxH - inset * 2
  );
  ctx.globalAlpha = 1;

  // ── Arabic text ────────────────────────────
  ctx.font         = `900 ${arabFontSize}px Tajawal, Cairo, Arial, sans-serif`;
  ctx.fillStyle    = colorStr;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  // Place Arabic text in the upper half of the box
  ctx.fillText(arabicText, 0, -engFontSize * 0.55);

  // ── English text ───────────────────────────
  ctx.font         = `bold ${engFontSize}px Arial, Helvetica, sans-serif`;
  ctx.globalAlpha  = 0.85;
  ctx.fillText(englishText, 0, arabFontSize * 0.5);
  ctx.globalAlpha  = 1;

  ctx.restore();

  return {
    canvas,
    naturalW: canvas.width  / SCALE,
    naturalH: canvas.height / SCALE,
  };
}

// =============================================
// PRE-RENDER STAMPS  (done once, reused per page)
// =============================================

async function preRenderStampImages(pdfDoc, cfg, position) {
  const { r, g, b } = cfg.color;
  const { arabicLabel: arabicText, englishLabel: englishText } = cfg;

  // We use a fixed "reference" font size; placement logic scales this per page
  // Main stamp
  const isRotated    = position === 'diagonal';
  const angleDeg     = isRotated ? -35 : 0;
  const mainFontSize = 52; // reference; scaled in drawStampOnPage
  const mainOpacity  = isRotated ? 0.60 : 0.68;

  const mainResult = buildStampCanvas(arabicText, englishText, r, g, b, mainFontSize, angleDeg, mainOpacity);
  const mainPng    = await pdfDoc.embedPng(canvasToPngBytes(mainResult.canvas));

  // Watermark (diagonal only, lower opacity, smaller)
  let wmPng = null, wmResult = null;
  if (isRotated) {
    wmResult = buildStampCanvas(arabicText, englishText, r, g, b, mainFontSize * 0.62, angleDeg, 0.14);
    wmPng    = await pdfDoc.embedPng(canvasToPngBytes(wmResult.canvas));
  }

  return {
    mainImage:  mainPng,
    mainW:      mainResult.naturalW,
    mainH:      mainResult.naturalH,
    refFontSize: mainFontSize,
    wmImage:    wmPng,
    wmW:        wmResult ? wmResult.naturalW : 0,
    wmH:        wmResult ? wmResult.naturalH : 0,
  };
}

// =============================================
// DRAW STAMP ON PAGE  (uses pre-embedded images)
// =============================================

function drawStampOnPage(page, imgs, pageW, pageH, position, rgb, colorCfg) {
  const { r, g, b } = colorCfg;
  const { mainImage, mainW, mainH, wmImage, wmW, wmH, refFontSize } = imgs;

  if (position === 'diagonal') {
    // ── Scaled main stamp centered on page ──
    const scale = Math.min(pageW, pageH) * 0.09 / refFontSize;
    const sw    = mainW * scale;
    const sh    = mainH * scale;
    page.drawImage(mainImage, {
      x: pageW / 2 - sw / 2,
      y: pageH / 2 - sh / 2,
      width:  sw,
      height: sh,
    });

    // ── Corner watermarks ──
    const ws  = Math.min(pageW, pageH) * 0.062 / refFontSize;
    const ww  = wmW * ws;
    const wh  = wmH * ws;
    const corners = [
      { x: pageW * 0.20, y: pageH * 0.20 },
      { x: pageW * 0.70, y: pageH * 0.70 },
      { x: pageW * 0.20, y: pageH * 0.70 },
      { x: pageW * 0.70, y: pageH * 0.20 },
    ];
    for (const c of corners) {
      page.drawImage(wmImage, {
        x: c.x - ww / 2,
        y: c.y - wh / 2,
        width:  ww,
        height: wh,
      });
    }

  } else if (position === 'center') {
    const scale = Math.min(pageW, pageH) * 0.085 / refFontSize;
    const sw    = mainW * scale;
    const sh    = mainH * scale;
    page.drawImage(mainImage, {
      x: pageW / 2 - sw / 2,
      y: pageH / 2 - sh / 2,
      width:  sw,
      height: sh,
    });

  } else if (position === 'top') {
    const scale = Math.min(pageW * 0.055, 28) / refFontSize;
    const sw    = mainW * scale;
    const sh    = mainH * scale;
    const bandY = pageH - sh - 8;

    // Light band background
    page.drawRectangle({
      x: 0, y: bandY - 4,
      width: pageW, height: sh + 8,
      color: rgb(r, g, b), opacity: 0.06,
      borderColor: rgb(r, g, b), borderWidth: 0.5, borderOpacity: 0.35,
    });

    page.drawImage(mainImage, {
      x: pageW / 2 - sw / 2,
      y: bandY,
      width: sw, height: sh,
    });

  } else if (position === 'bottom') {
    const scale = Math.min(pageW * 0.055, 28) / refFontSize;
    const sw    = mainW * scale;
    const sh    = mainH * scale;

    page.drawRectangle({
      x: 0, y: 4,
      width: pageW, height: sh + 8,
      color: rgb(r, g, b), opacity: 0.06,
      borderColor: rgb(r, g, b), borderWidth: 0.5, borderOpacity: 0.35,
    });

    page.drawImage(mainImage, {
      x: pageW / 2 - sw / 2,
      y: 8,
      width: sw, height: sh,
    });
  }
}

// =============================================
// DOWNLOAD
// =============================================
function downloadPdf(bytes, originalName, stampLabel) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  const base = originalName.replace(/\.pdf$/i, '');
  a.download = `${base}_${stampLabel}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

btnDownload.addEventListener('click', () => {
  if (processedPdfBytes && selectedFile) {
    const stampType = document.querySelector('input[name="stampType"]:checked')?.value || 'top_secret';
    downloadPdf(processedPdfBytes, selectedFile.name, STAMP_CONFIGS[stampType].arabicLabel);
  }
});

btnNew.addEventListener('click', () => {
  resetFileUpload();
  successCard.style.display = 'none';
});

// =============================================
// UTILITY: PROGRESS
// =============================================
function setProgress(pct, text) {
  progressBar.style.width = pct + '%';
  progressText.textContent = text;
}

// =============================================
// UTILITY: FORMAT SIZE
// =============================================
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// =============================================
// UTILITY: TOAST NOTIFICATION
// =============================================
function showToast(message, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;

  const bgMap = {
    error:   'rgba(239,68,68,0.95)',
    success: 'rgba(34,197,94,0.95)',
    info:    'rgba(59,130,246,0.95)',
  };

  toast.style.cssText = `
    position: fixed;
    bottom: 30px;
    left: 50%;
    transform: translateX(-50%) translateY(20px);
    background: ${bgMap[type] || bgMap.info};
    color: white;
    padding: 14px 24px;
    border-radius: 12px;
    font-size: 14px;
    font-family: 'Amiri', serif;
    font-weight: 600;
    z-index: 9999;
    box-shadow: 0 8px 32px rgba(0,0,0,0.4);
    transition: all 0.3s cubic-bezier(0.4,0,0.2,1);
    opacity: 0;
    white-space: nowrap;
    max-width: 90vw;
    text-align: center;
  `;

  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(10px)';
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}
