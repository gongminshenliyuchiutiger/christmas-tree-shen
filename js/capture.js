/**
 * 攝影棚拍照與錄影模組
 * 支援：尺寸選擇、即時取景框範圍預覽、自訂是否顯示 FB 粉絲專頁與 Copyright 浮水印、PNG 拍照與 WebM/MP4 錄影下載
 */

import { audioEngine } from './audio.js';

const PRESETS = {
  square: { label: '1:1 (1080×1080)', width: 1080, height: 1080 },
  portrait: { label: '9:16 (1080×1920)', width: 1080, height: 1920 },
  landscape: { label: '16:9 (1920×1080)', width: 1920, height: 1080 },
  ig45: { label: '4:5 (1080×1350)', width: 1080, height: 1350 },
  full: { label: '全畫面', width: 0, height: 0 }
};

export function initCaptureStudio({ getCanvas, renderNow, showToast, adjustCameraZoom, resetCamera }) {
  const overlay = document.getElementById('capture-overlay');
  const frameEl = document.getElementById('capture-frame');
  const toolbarEl = overlay?.querySelector('.capture-toolbar');
  const sizeBadge = document.getElementById('capture-size-badge');
  const sizeSelect = document.getElementById('capture-size-select');
  const sizeLabel = document.getElementById('capture-size-label');
  const chkFb = document.getElementById('chk-wm-fb');
  const chkCopy = document.getElementById('chk-wm-copy');
  const wmPreviewFb = document.getElementById('wm-preview-fb');
  const wmPreviewCopy = document.getElementById('wm-preview-copy');

  const btnOpenStudio = document.getElementById('btn-studio');
  const btnCloseStudio = document.getElementById('btn-close-studio');
  const btnTakePhoto = document.getElementById('btn-take-photo');
  const btnToggleRecord = document.getElementById('btn-toggle-record');
  const btnZoomOut = document.getElementById('btn-cam-zoom-out');
  const btnZoomIn = document.getElementById('btn-cam-zoom-in');
  const btnFrameCenter = document.getElementById('btn-frame-center');
  const recIndicator = document.getElementById('recording-indicator');
  const recTimerEl = document.getElementById('recording-timer');

  if (!overlay || !frameEl) return;

  let isOpen = false;
  let isRecording = false;
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordRafId = null;
  let recordStartTime = 0;
  let recordTimerInterval = null;
  let currentFrameRect = { left: 0, top: 0, width: 300, height: 300 };
  let frameOffset = { x: 0, y: 0 };

  /** 取得目前選擇的輸出寬高 */
  function getTargetDimensions() {
    const key = sizeSelect.value;
    if (key === 'full') {
      const src = getCanvas();
      return {
        width: src.width || window.innerWidth,
        height: src.height || window.innerHeight,
        label: `全畫面 (${src.width}×${src.height})`
      };
    }
    const preset = PRESETS[key] || PRESETS.square;
    return { width: preset.width, height: preset.height, label: preset.label };
  }

  /** 依視窗大小計算取景預覽框位置與尺寸（永遠精準對齊畫面正中央，並避開下方工具列） */
  function updateFramePreview() {
    if (!isOpen) return;
    const { width: targetW, height: targetH, label } = getTargetDimensions();
    const aspect = targetW / targetH;

    const isMobile = window.innerWidth <= 768;
    const padTop = isMobile ? 64 : 76;
    const toolbarHeight = toolbarEl ? toolbarEl.offsetHeight : (isMobile ? 148 : 118);
    const padBottom = toolbarHeight + 24;
    const padX = isMobile ? 14 : 28;

    const availW = Math.max(180, window.innerWidth - padX * 2);
    const availH = Math.max(180, window.innerHeight - padTop - padBottom);

    let frameW = availW;
    let frameH = frameW / aspect;

    if (frameH > availH) {
      frameH = availH;
      frameW = frameH * aspect;
    }

    const baseLeft = (window.innerWidth - frameW) / 2;
    const baseTop = padTop + (availH - frameH) / 2;

    // 結合使用者手動拖曳偏移，並限制在畫面可視範圍內
    const left = Math.min(Math.max(4, baseLeft + frameOffset.x), Math.max(4, window.innerWidth - frameW - 4));
    const top = Math.min(Math.max(4, baseTop + frameOffset.y), Math.max(4, window.innerHeight - frameH - 4));

    currentFrameRect = { left, top, width: frameW, height: frameH };

    frameEl.style.left = `${left}px`;
    frameEl.style.top = `${top}px`;
    frameEl.style.width = `${frameW}px`;
    frameEl.style.height = `${frameH}px`;

    if (sizeLabel) sizeLabel.textContent = label;
  }

  /** 支援拖曳左上角尺寸標籤自由移動取景框位置 */
  if (sizeBadge) {
    let draggingFrame = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let startOffsetX = 0;
    let startOffsetY = 0;

    sizeBadge.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      draggingFrame = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      startOffsetX = frameOffset.x;
      startOffsetY = frameOffset.y;
      sizeBadge.setPointerCapture(e.pointerId);
      frameEl.classList.add('dragging-frame');
    });

    sizeBadge.addEventListener('pointermove', (e) => {
      if (!draggingFrame) return;
      frameOffset.x = startOffsetX + (e.clientX - dragStartX);
      frameOffset.y = startOffsetY + (e.clientY - dragStartY);
      updateFramePreview();
    });

    const stopFrameDrag = (e) => {
      if (!draggingFrame) return;
      draggingFrame = false;
      frameEl.classList.remove('dragging-frame');
      try {
        sizeBadge.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };

    sizeBadge.addEventListener('pointerup', stopFrameDrag);
    sizeBadge.addEventListener('pointercancel', stopFrameDrag);
  }

  /** 同步取景框內的浮水印預覽顯示 */
  function updateWatermarkPreview() {
    if (wmPreviewFb) wmPreviewFb.classList.toggle('hidden', !chkFb.checked);
    if (wmPreviewCopy) wmPreviewCopy.classList.toggle('hidden', !chkCopy.checked);
  }

  /** 在輸出 Canvas 上繪製取景範圍畫面與選擇的浮水印 */
  function drawCompositeFrame(destCtx, destW, destH) {
    renderNow();
    const srcCanvas = getCanvas();
    const srcRect = srcCanvas.getBoundingClientRect();
    const scaleX = srcCanvas.width / srcRect.width;
    const scaleY = srcCanvas.height / srcRect.height;

    const sx = Math.max(0, (currentFrameRect.left - srcRect.left) * scaleX);
    const sy = Math.max(0, (currentFrameRect.top - srcRect.top) * scaleY);
    const sw = Math.min(srcCanvas.width - sx, currentFrameRect.width * scaleX);
    const sh = Math.min(srcCanvas.height - sy, currentFrameRect.height * scaleY);

    destCtx.clearRect(0, 0, destW, destH);
    destCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, destW, destH);

    // 依使用者勾選繪製低調浮水印
    const showFb = chkFb.checked;
    const showCopy = chkCopy.checked;
    if (!showFb && !showCopy) return;

    const minDim = Math.min(destW, destH);
    const fbFontSize = Math.max(18, Math.round(minDim * 0.025));
    const copyFontSize = Math.max(14, Math.round(minDim * 0.019));
    const bottomMargin = Math.max(20, Math.round(destH * 0.028));

    destCtx.save();
    destCtx.textAlign = 'center';
    destCtx.textBaseline = 'middle';
    destCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    destCtx.shadowBlur = 8;
    destCtx.shadowOffsetY = 2;

    let cursorY = destH - bottomMargin;

    if (showCopy) {
      destCtx.font = `500 ${copyFontSize}px "Noto Sans TC", sans-serif`;
      destCtx.fillStyle = 'rgba(220, 232, 250, 0.78)';
      destCtx.fillText('Copyright © Liyuchiutiger Gongminshen', destW / 2, cursorY);
      cursorY -= Math.round(copyFontSize * 1.65);
    }

    if (showFb) {
      const label = '快樂鯉魚秋老虎';
      destCtx.font = `600 ${fbFontSize}px "Noto Sans TC", sans-serif`;
      const textWidth = destCtx.measureText(label).width;
      const iconRadius = fbFontSize * 0.56;
      const gap = fbFontSize * 0.36;
      const totalWidth = iconRadius * 2 + gap + textWidth;
      const startX = destW / 2 - totalWidth / 2;

      // 繪製圓形 Facebook ICON
      const cx = startX + iconRadius;
      const cy = cursorY;
      destCtx.beginPath();
      destCtx.arc(cx, cy, iconRadius, 0, Math.PI * 2);
      destCtx.fillStyle = '#1877f2';
      destCtx.fill();

      // 圓內白色 f 字樣
      destCtx.shadowBlur = 0;
      destCtx.font = `900 ${Math.round(fbFontSize * 0.92)}px Arial, sans-serif`;
      destCtx.fillStyle = '#ffffff';
      destCtx.fillText('f', cx + iconRadius * 0.04, cy + iconRadius * 0.14);

      // 粉絲專頁文字
      destCtx.shadowBlur = 8;
      destCtx.textAlign = 'left';
      destCtx.font = `600 ${fbFontSize}px "Noto Sans TC", sans-serif`;
      destCtx.fillStyle = 'rgba(244, 248, 255, 0.92)';
      destCtx.fillText(label, startX + iconRadius * 2 + gap, cursorY);
    }

    destCtx.restore();
  }

  /** 拍照下載 */
  function takePhoto() {
    const { width, height } = getTargetDimensions();
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const ctx = outCanvas.getContext('2d');

    drawCompositeFrame(ctx, width, height);

    const link = document.createElement('a');
    link.download = `ChristmasTreeShen-${sizeSelect.value}-${Date.now()}.png`;
    link.href = outCanvas.toDataURL('image/png');
    link.click();

    audioEngine.playPlaceOrnament();
    showToast(`已依 ${width}×${height} 範圍拍照並下載！`);
  }

  /** 格式化錄影時間 */
  function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const sec = String(totalSec % 60).padStart(2, '0');
    return `${min}:${sec}`;
  }

  /** 開始／停止錄影 */
  function toggleRecording() {
    if (isRecording) {
      stopRecording();
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      showToast('目前的瀏覽器不支援錄影功能，請改用拍照下載');
      return;
    }

    const { width, height } = getTargetDimensions();
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const ctx = outCanvas.getContext('2d');

    // 偵測最佳影片編碼格式
    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4'
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    try {
      const stream = outCanvas.captureStream(30);
      mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 }) : new MediaRecorder(stream);
    } catch (err) {
      showToast('啟動錄影失敗，請確認瀏覽器支援度');
      return;
    }

    recordedChunks = [];
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };

    mediaRecorder.onstop = () => {
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunks, { type: mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `ChristmasTreeShen-${sizeSelect.value}-${Date.now()}.${ext}`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(`錄影完成！已下載 ${width}×${height} 影片`);
    };

    isRecording = true;
    recordStartTime = Date.now();
    sizeSelect.disabled = true;
    btnToggleRecord.classList.add('recording');
    btnToggleRecord.innerHTML = '<i class="fa-solid fa-stop"></i> 停止錄影';
    recIndicator?.classList.remove('hidden');
    if (recTimerEl) recTimerEl.textContent = '00:00';

    mediaRecorder.start(200);
    showToast('錄影中！你可以旋轉聖誕樹或放煙火一起錄進去');

    recordTimerInterval = setInterval(() => {
      if (recTimerEl) recTimerEl.textContent = formatTime(Date.now() - recordStartTime);
    }, 250);

    const pumpFrame = () => {
      if (!isRecording) return;
      drawCompositeFrame(ctx, width, height);
      recordRafId = requestAnimationFrame(pumpFrame);
    };
    pumpFrame();
  }

  function stopRecording() {
    if (!isRecording) return;
    isRecording = false;
    cancelAnimationFrame(recordRafId);
    clearInterval(recordTimerInterval);
    sizeSelect.disabled = false;
    btnToggleRecord.classList.remove('recording');
    btnToggleRecord.innerHTML = '<i class="fa-solid fa-record-vinyl"></i> 開始錄影';
    recIndicator?.classList.add('hidden');

    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
  }

  function openStudio() {
    isOpen = true;
    frameOffset = { x: 0, y: 0 };
    overlay.classList.remove('hidden');
    document.body.classList.add('studio-mode');
    btnOpenStudio?.classList.add('active');
    requestAnimationFrame(() => {
      updateFramePreview();
      updateWatermarkPreview();
    });
    showToast('可滾輪／按鈕拉遠拉近、右鍵平移畫面，或拖曳左上標籤移動取景框！');
  }

  function closeStudio() {
    if (isRecording) stopRecording();
    isOpen = false;
    overlay.classList.add('hidden');
    document.body.classList.remove('studio-mode');
    btnOpenStudio?.classList.remove('active');
  }

  btnOpenStudio?.addEventListener('click', () => {
    if (isOpen) closeStudio();
    else openStudio();
  });
  btnCloseStudio?.addEventListener('click', closeStudio);
  btnTakePhoto?.addEventListener('click', takePhoto);
  btnToggleRecord?.addEventListener('click', toggleRecording);
  btnZoomOut?.addEventListener('click', () => adjustCameraZoom?.(1.18));
  btnZoomIn?.addEventListener('click', () => adjustCameraZoom?.(0.84));
  btnFrameCenter?.addEventListener('click', () => {
    frameOffset = { x: 0, y: 0 };
    resetCamera?.();
    updateFramePreview();
    showToast('已將鏡頭與取景框置中歸位');
  });

  sizeSelect?.addEventListener('change', () => {
    frameOffset = { x: 0, y: 0 };
    updateFramePreview();
  });
  chkFb?.addEventListener('change', updateWatermarkPreview);
  chkCopy?.addEventListener('change', updateWatermarkPreview);
  window.addEventListener('resize', updateFramePreview);

  return { closeStudio };
}
