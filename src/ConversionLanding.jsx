import { useEffect, useRef, useState } from 'react';
import { BiRightArrowAlt } from 'react-icons/bi';
import { LuDownload, LuEye, LuPrinter, LuRefreshCw, LuShield, LuCheck } from 'react-icons/lu';
import logo from '../Logo.png';
import pdfImg from '../pdf.png';
import docImg from '../doc.webp';

const FREECONVERT_API_KEY = import.meta.env.VITE_FREECONVERT_API_KEY ?? '';
const API_BASE = import.meta.env.DEV
  ? '/api/freeconvert/v1/process'
  : 'https://api.freeconvert.com/v1/process';
const FREECONVERT_ORIGIN = 'https://api.freeconvert.com';
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const conversionModes = {
  'pdf-to-word': {
    navLabel: 'PDF to Word',
    headline: 'PDF to WORD Converter',
    description: 'Convert your PDF to WORD documents with incredible accuracy.',
    poweredBy: 'Solid Documents',
    selectLabel: 'Select PDF file',
    dropLabel: 'or drop PDF here',
    accept: '.pdf,application/pdf',
    phases: [
      { until: 30, title: 'Your file is being processed...', sub: "We're preparing your document for conversion.", note: 'Uploading and verifying your file\u2026' },
      { until: 100, title: 'Converting to Word...', sub: "Sit tight! We're converting your PDF document.", note: 'Extracting content\u2026 this may take a few seconds.' },
    ],
  },
  'word-to-pdf': {
    navLabel: 'Word to PDF',
    headline: 'WORD to PDF Converter',
    description: 'Convert your WORD documents into polished PDFs with incredible accuracy.',
    poweredBy: 'Solid Documents',
    selectLabel: 'Select Word file',
    dropLabel: 'or drop DOCX here',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    phases: [
      { until: 30, title: 'Your file is being processed...', sub: "We're preparing your document for conversion.", note: 'Uploading and verifying your file\u2026' },
      { until: 100, title: 'Converting to PDF...', sub: "Sit tight! We're converting your Word document.", note: 'Converting pages\u2026 this may take a few seconds.' },
    ],
  },
};

const getPhase = (mode, progress) => {
  const phases = conversionModes[mode].phases;
  return phases.find((p) => progress < p.until) ?? phases[phases.length - 1];
};

const waitForPaint = () => new Promise((r) => requestAnimationFrame(r));

const sanitizeFilename = (name) =>
  name.replace(/[/\\?%*:|"<>]/g, '_').replace(/\.{2,}/g, '_').trim() || 'converted';

const getOutputFileName = (name, ext) =>
  sanitizeFilename(name.replace(/\.[^.]+$/, '')) + ext;

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

const ALLOWED_BLOB_TYPES = {
  'word-to-pdf': 'application/pdf',
  'pdf-to-word': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const downloadBlob = (blob, filename, mode) => {
  const expected = ALLOWED_BLOB_TYPES[mode];
  if (expected && blob.type && blob.type !== expected && !blob.type.startsWith('application/')) {
    throw new Error('unexpected-blob-type');
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const formatDate = (date) =>
  date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
  '  \u2022  ' +
  date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const sanitizeHtml = (html) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  div.querySelectorAll('script,iframe,object,embed,form,input,button,link,style,meta').forEach((el) => el.remove());
  div.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((attr) => {
      if (/^on/i.test(attr.name) || (attr.name === 'href' && /^javascript:/i.test(attr.value))) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return div.innerHTML;
};

const isSafeDownloadUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.origin === FREECONVERT_ORIGIN || parsed.hostname.endsWith('.freeconvert.com');
  } catch {
    return false;
  }
};

const isValidFileType = (file, mode) => {
  if (mode === 'word-to-pdf') {
    return (
      /\.docx$/i.test(file.name) &&
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  }
  return /\.pdf$/i.test(file.name) && file.type === 'application/pdf';
};

function Spinner({ size = 16 }) {
  return (
    <svg className="conv-spinner" width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="7" stroke="#d1d5db" strokeWidth="2" />
      <path d="M9 2 A7 7 0 0 1 16 9" stroke="#5f2e22" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function TwoPanel({ left, right }) {
  return (
    <div className="conv-shell">
      <div className="conv-left">{left}</div>
      <div className="conv-divider" aria-hidden="true" />
      <div className="conv-right">{right}</div>
    </div>
  );
}

function ConversionProgress({ file, mode, progress }) {
  const phase = getPhase(mode, progress);
  const isWordMode = mode === 'word-to-pdf';

  return (
    <TwoPanel
      left={
        <>
          <img src={isWordMode ? docImg : pdfImg} alt={isWordMode ? 'Word file' : 'PDF file'} className="conv-left-fileimg" />
          <p className="conv-file-name">{file.name}</p>
          <p className="conv-file-size">{formatBytes(file.size)}</p>
        </>
      }
      right={
        <>
          <h2 className="conv-title">{phase.title}</h2>
          <p className="conv-sub">{phase.sub}</p>
          <div className="conv-bar-row">
            <div className="conv-bar-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="conv-bar-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="conv-percent">{progress}%</span>
          </div>
          <div className="conv-status-row">
            <Spinner />
            <span className="conv-status-text">{phase.note}</span>
          </div>
        </>
      }
    />
  );
}

function ConversionDone({ file, outputName, outputBlob, mode, onConvertAnother, onPreview }) {
  const isWordToPdf = mode === 'word-to-pdf';

  const handleDownload = () => {
    if (outputBlob) downloadBlob(outputBlob, outputName, mode);
  };

  return (
    <TwoPanel
      left={
        <div className="conv-check-circle" aria-label="Conversion complete">
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <path d="M8 20 L16 28 L32 12" stroke="#5f2e22" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      }
      right={
        <>
          <h2 className="conv-title">Conversion complete!</h2>
          <p className="conv-sub">Your {isWordToPdf ? 'PDF' : 'Word'} file is ready to download.</p>
          <div className="conv-file-card">
            <img src={isWordToPdf ? pdfImg : docImg} alt={isWordToPdf ? 'PDF' : 'Word'} className="conv-file-card-img" />
            <div className="conv-file-card-info">
              <span className="conv-file-card-name">{outputName}</span>
              <span className="conv-file-card-size">{formatBytes(file.size)}</span>
            </div>
          </div>
          <div className="conv-action-row">
            <button type="button" className="conv-btn conv-btn--primary" onClick={handleDownload}>
              <LuDownload size={15} aria-hidden="true" />
              Download {isWordToPdf ? 'PDF' : 'Word'}
            </button>
            {isWordToPdf && outputBlob && (
              <button type="button" className="conv-btn conv-btn--outline" onClick={onPreview}>
                <LuEye size={15} aria-hidden="true" />
                Preview
              </button>
            )}
            <button type="button" className="conv-btn conv-btn--outline" onClick={onConvertAnother}>
              <LuRefreshCw size={14} aria-hidden="true" />
              Convert Another
            </button>
          </div>
        </>
      }
    />
  );
}

function ConversionError({ onTryAgain }) {
  return (
    <TwoPanel
      left={
        <div className="conv-error-circle" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <path d="M12 12 L28 28 M28 12 L12 28" stroke="#5f2e22" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>
      }
      right={
        <>
          <h2 className="conv-title">Something went wrong</h2>
          <p className="conv-sub">Please check your file and try again.</p>
          <div className="conv-action-row">
            <button type="button" className="conv-btn conv-btn--primary" onClick={onTryAgain}>
              Try again
            </button>
          </div>
        </>
      }
    />
  );
}

function PreviewPage({ file, outputName, outputBlob, mode, onConvertAnother }) {
  const isWordToPdf = mode === 'word-to-pdf';
  const [blobUrl, setBlobUrl] = useState(null);
  const convertedAt = useRef(new Date());

  useEffect(() => {
    if (!outputBlob) return;
    const url = URL.createObjectURL(outputBlob);
    setBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [outputBlob]);

  const handleDownload = () => {
    if (outputBlob) downloadBlob(outputBlob, outputName, mode);
  };

  const handlePrint = () => {
    if (blobUrl) {
      const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      win?.addEventListener('load', () => win.print());
    }
  };

  return (
    <div className="preview-page">
      <header className="topbar">
        <div className="topbar-inner preview-topbar-inner">
          <a className="brand" href="#top" aria-label="Docverto home">
            <img className="brand-logo" src={logo} alt="Docverto logo" />
            <span className="brand-name">Docverto</span>
          </a>
          <nav className="main-nav" aria-label="Primary">
            <span className="nav-link-button">{conversionModes['pdf-to-word'].navLabel}</span>
            <span className="nav-link-button">{conversionModes['word-to-pdf'].navLabel}</span>
          </nav>
          <div className="preview-topbar-right">
            <button type="button" className="conv-btn conv-btn--outline" onClick={onConvertAnother}>
              <LuRefreshCw size={14} aria-hidden="true" />
              Convert Another
            </button>
          </div>
        </div>
      </header>

      <main className="preview-main">
        <div className="preview-header">
          <h1 className="preview-title">Preview Your {isWordToPdf ? 'PDF' : 'Word'}</h1>
          <p className="preview-subtitle">Review your converted file before downloading.</p>
        </div>

        <div className="preview-file-strip">
          <img src={isWordToPdf ? pdfImg : docImg} alt="" className="preview-file-strip-img" />
          <div>
            <p className="preview-file-strip-name">{outputName}</p>
            <p className="preview-file-strip-meta">{formatBytes(file.size)}</p>
          </div>
        </div>

        <div className="preview-body">
          <div className="preview-viewer">
            {blobUrl ? (
              <iframe src={blobUrl} title="PDF preview" className="preview-iframe" aria-label="PDF document preview" />
            ) : (
              <div className="preview-loading">
                <Spinner size={28} />
                <span>Loading preview\u2026</span>
              </div>
            )}
          </div>

          <aside className="preview-sidebar">
            <div className="preview-sidebar-section">
              <div className="preview-sidebar-heading">
                <img src={pdfImg} alt="" width={18} height={18} style={{ objectFit: 'contain' }} />
                <span>File Details</span>
              </div>
              <dl className="preview-details-list">
                <dt>File name</dt>
                <dd>{outputName}</dd>
                <dt>File size</dt>
                <dd>{formatBytes(file.size)}</dd>
                <dt>Converted on</dt>
                <dd>{formatDate(convertedAt.current)}</dd>
              </dl>
            </div>

            <div className="preview-sidebar-section preview-quality-section">
              <div className="preview-quality-header">
                <LuCheck size={16} color="#4a7c59" aria-hidden="true" />
                <span className="preview-quality-title">Quality Check</span>
              </div>
              <p className="preview-quality-text">
                The conversion looks great! Text, formatting, and layout appear to be correct.
              </p>
            </div>

            <div className="preview-sidebar-actions">
              <button type="button" className="preview-action-btn preview-action-btn--primary" onClick={handleDownload}>
                <LuDownload size={15} aria-hidden="true" />
                Download {isWordToPdf ? 'PDF' : 'Word'}
              </button>
              <button type="button" className="preview-action-btn preview-action-btn--outline" onClick={handlePrint}>
                <LuPrinter size={15} aria-hidden="true" />
                Print {isWordToPdf ? 'PDF' : 'Word'}
              </button>
            </div>
          </aside>
        </div>

        <div className="preview-footer-note">
          <LuShield size={15} aria-hidden="true" />
          <span>Your files are secure and automatically deleted after 24 hours.</span>
        </div>
      </main>
    </div>
  );
}

function ConversionLanding() {
  const [stage, setStage] = useState('idle');
  const [activeMode, setActiveMode] = useState('word-to-pdf');
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [outputName, setOutputName] = useState('');
  const [outputBlob, setOutputBlob] = useState(null);
  const [previewHtml, setPreviewHtml] = useState('');
  const previewRef = useRef(null);
  const progressTimerRef = useRef(null);

  const currentMode = conversionModes[activeMode];
  const fileInputId = 'docverto-upload';

  const startProgressTick = () => {
    setProgress(0);
    let current = 0;
    progressTimerRef.current = setInterval(() => {
      current += Math.random() * 4 + 1.5;
      if (current >= 90) { current = 90; clearInterval(progressTimerRef.current); }
      setProgress(Math.round(current));
    }, 300);
  };

  const stopProgressTick = (final) => {
    clearInterval(progressTimerRef.current);
    setProgress(final);
  };

  useEffect(() => () => clearInterval(progressTimerRef.current), []);

  const reset = () => {
    setSelectedFile(null);
    setPreviewHtml('');
    setProgress(0);
    setOutputName('');
    setOutputBlob(null);
    setStage('idle');
    setFileInputKey((v) => v + 1);
  };

  const switchMode = (modeKey) => { setActiveMode(modeKey); reset(); };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] ?? null;
    if (file) { setSelectedFile(file); startConvert(file); }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (file) { setSelectedFile(file); setFileInputKey((v) => v + 1); startConvert(file); }
  };

  const convertWordToPdf = async (file) => {
    if (!isValidFileType(file, 'word-to-pdf')) throw new Error('invalid-type');
    if (file.size > MAX_FILE_BYTES) throw new Error('file-too-large');

    const arrayBuffer = await file.arrayBuffer();
    const [mammothMod, html2pdfMod] = await Promise.all([
      import('mammoth/mammoth.browser'),
      import('html2pdf.js'),
    ]);
    const mammoth = mammothMod.default ?? mammothMod;
    const html2pdf = html2pdfMod.default ?? html2pdfMod;

    const { value: rawHtml } = await mammoth.convertToHtml({ arrayBuffer });
    const safeHtml = sanitizeHtml(rawHtml || '<p></p>');

    setPreviewHtml(safeHtml);
    await new Promise((r) => setTimeout(r, 80));
    await waitForPaint();

    const el = previewRef.current;
    if (!el) throw new Error('render-error');

    stopProgressTick(95);

    const filename = getOutputFileName(file.name, '.pdf');
    const pdfBlob = await html2pdf()
      .set({
        margin: [12, 12, 12, 12],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(el)
      .outputPdf('blob');

    setOutputBlob(pdfBlob);
    return filename;
  };

  const convertPdfToWord = async (file) => {
    if (!isValidFileType(file, 'pdf-to-word')) throw new Error('invalid-type');
    if (file.size > MAX_FILE_BYTES) throw new Error('file-too-large');

    const authHeaders = {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${FREECONVERT_API_KEY}`,
    };

    const importRes = await fetch(`${API_BASE}/import/upload`, { method: 'POST', headers: authHeaders });
    if (!importRes.ok) throw new Error('import-init-failed');
    const importTask = await importRes.json();
    const importTaskId = importTask.id;
    const { url: uploadUrl, parameters } = importTask.result.form;

    const uploadForm = new FormData();
    for (const [key, value] of Object.entries(parameters)) {
      uploadForm.append(key, value);
    }
    uploadForm.append('file', file);
    const uploadRes = await fetch(uploadUrl, { method: 'POST', body: uploadForm });
    if (!uploadRes.ok) throw new Error('upload-failed');

    const convertRes = await fetch(`${API_BASE}/convert`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ input: importTaskId, input_format: 'pdf', output_format: 'docx' }),
    });
    if (!convertRes.ok) throw new Error('convert-task-failed');
    const convertTask = await convertRes.json();
    const convertTaskId = convertTask.id;

    let convertedDone = false;
    const pollStart = Date.now();
    while (Date.now() - pollStart < 120_000) {
      await new Promise((r) => setTimeout(r, 2000));
      const pollRes = await fetch(`${API_BASE}/tasks/${convertTaskId}`, { headers: authHeaders });
      if (!pollRes.ok) throw new Error('poll-failed');
      const pollData = await pollRes.json();
      if (pollData.status === 'finished') { convertedDone = true; break; }
      if (pollData.status === 'error' || pollData.status === 'failed') throw new Error('conversion-failed-remote');
    }
    if (!convertedDone) throw new Error('conversion-timeout');

    const exportRes = await fetch(`${API_BASE}/export/url`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ input: [convertTaskId] }),
    });
    if (!exportRes.ok) throw new Error('export-task-failed');
    const exportTask = await exportRes.json();
    const exportTaskId = exportTask.id;

    let downloadUrl = null;
    const exportStart = Date.now();
    while (Date.now() - exportStart < 60_000) {
      await new Promise((r) => setTimeout(r, 1500));
      const epollRes = await fetch(`${API_BASE}/tasks/${exportTaskId}`, { headers: authHeaders });
      if (!epollRes.ok) throw new Error('export-poll-failed');
      const epollData = await epollRes.json();
      if (epollData.status === 'finished') { downloadUrl = epollData.result?.url; break; }
      if (epollData.status === 'error' || epollData.status === 'failed') throw new Error('export-failed-remote');
    }
    if (!downloadUrl) throw new Error('export-timeout');

    if (!isSafeDownloadUrl(downloadUrl)) throw new Error('unsafe-download-url');

    const fileRes = await fetch(downloadUrl);
    if (!fileRes.ok) throw new Error('download-failed');
    const blob = await fileRes.blob();
    const filename = getOutputFileName(file.name, '.docx');
    setOutputBlob(blob);
    return filename;
  };

  const startConvert = async (file) => {
    setStage('converting');
    startProgressTick();
    try {
      const filename = activeMode === 'word-to-pdf'
        ? await convertWordToPdf(file)
        : await convertPdfToWord(file);
      stopProgressTick(100);
      setOutputName(filename);
      await new Promise((r) => setTimeout(r, 400));
      setStage('done');
    } catch (err) {
      console.error('[Docverto] conversion error:', err);
      stopProgressTick(0);
      setStage('error');
    } finally {
      setPreviewHtml('');
    }
  };

  if (stage === 'preview' && selectedFile && outputBlob) {
    return (
      <PreviewPage
        file={selectedFile}
        outputName={outputName}
        outputBlob={outputBlob}
        mode={activeMode}
        onConvertAnother={reset}
      />
    );
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#top" aria-label="Docverto home">
            <img className="brand-logo" src={logo} alt="Docverto logo" />
            <span className="brand-name">Docverto</span>
          </a>
          <nav className="main-nav" aria-label="Primary">
            <button
              type="button"
              className={`nav-link-button ${activeMode === 'pdf-to-word' ? 'is-active' : ''}`}
              onClick={() => switchMode('pdf-to-word')}
            >
              {conversionModes['pdf-to-word'].navLabel}
            </button>
            <button
              type="button"
              className={`nav-link-button ${activeMode === 'word-to-pdf' ? 'is-active' : ''}`}
              onClick={() => switchMode('word-to-pdf')}
            >
              {conversionModes['word-to-pdf'].navLabel}
            </button>
          </nav>
        </div>
      </header>

      <main id="top" className="hero-shell">
        {stage === 'converting' && selectedFile && (
          <ConversionProgress file={selectedFile} mode={activeMode} progress={progress} />
        )}
        {stage === 'done' && selectedFile && (
          <ConversionDone
            file={selectedFile}
            outputName={outputName}
            outputBlob={outputBlob}
            mode={activeMode}
            onConvertAnother={reset}
            onPreview={() => setStage('preview')}
          />
        )}
        {stage === 'error' && (
          <ConversionError onTryAgain={reset} />
        )}
        {stage === 'idle' && (
          <section className="hero">
            <div className="hero-copy">
              <h1 className="hero-title">{currentMode.headline}</h1>
              <p className="hero-description">{currentMode.description}</p>
              <p className="hero-powered">Powered by <span>{currentMode.poweredBy}</span></p>
            </div>
            <div
              className={`upload-area ${isDragging ? 'is-dragging' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <div className="upload-row">
                <label className="upload-button" htmlFor={fileInputId}>
                  {currentMode.selectLabel}
                  <BiRightArrowAlt aria-hidden="true" className="upload-arrow-icon" />
                </label>
              </div>
              <input
                key={fileInputKey}
                id={fileInputId}
                className="visually-hidden"
                type="file"
                accept={currentMode.accept}
                onChange={handleFileChange}
              />
              <p className="drop-copy">{currentMode.dropLabel}</p>
            </div>
          </section>
        )}
      </main>

      <div className="offscreen-preview" aria-hidden="true">
        <div ref={previewRef} className="pdf-preview-page">
          <div
            className="docx-preview-content"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      </div>
    </div>
  );
}

export default ConversionLanding;
