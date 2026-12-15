/* ToolDeck — Batch image resizer, compressor & EXIF stripper (100% local) */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var seq = 0;
  var settings = {
    mode: "fit",
    format: "keep",
    quality: 80,
    maxW: 1600,
    maxH: 1600,
    percent: 50,
    bg: "#ffffff",
    suffix: "-web",
    stripMeta: true,
    autoDownload: false
  };

  function bytes(n) {
    if (n === null || n === undefined) return "—";
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  }
  function extFor(mime) {
    return mime === "image/webp" ? "webp" : mime === "image/png" ? "png" : "jpg";
  }
  function baseName(name) {
    return name.replace(/\.[^.]+$/, "");
  }

  /* ---------------------------------------------------------------- state */
  function addFiles(fileList) {
    var added = 0;
    Array.prototype.forEach.call(fileList, function (file) {
      if (!file || !file.type || file.type.indexOf("image/") !== 0) return;
      items.push({
        id: ++seq,
        file: file,
        name: file.name || "image",
        size: file.size,
        type: file.type,
        w: null, h: null,
        outBlob: null, outSize: null, outName: null, outW: null, outH: null,
        status: "queued",
        thumb: null,
        error: null
      });
      added++;
    });
    if (added) {
      $("settings").hidden = false;
      $("list-wrap").hidden = false;
      $("list-cap").hidden = false;
      $("summary-card").hidden = false;
      render();
    }
  }

  function thumbUrl(item) {
    if (item.thumb) return item.thumb;
    try {
      item.thumb = URL.createObjectURL(item.outBlob || item.file);
    } catch (e) { item.thumb = ""; }
    return item.thumb;
  }

  function render() {
    var body = $("list-body");
    body.innerHTML = items.map(function (it) {
      var dims = it.w ? it.w + " × " + it.h : "reading…";
      var outDims = it.outW ? it.outW + " × " + it.outH : "—";
      var saved = it.outSize && it.size ? Math.round((1 - it.outSize / it.size) * 100) : null;
      var savedCell = saved === null ? "—" :
        '<span class="badge ' + (saved >= 0 ? "badge--good" : "badge--warn") + '">' + (saved > 0 ? "−" : "+") + Math.abs(saved) + "%</span>";
      var status = it.status === "done" ? '<span class="badge badge--accent">ready</span>' :
        it.status === "working" ? '<span class="badge badge--muted">working…</span>' :
        it.status === "error" ? '<span class="badge badge--bad">' + (it.error || "failed") + "</span>" :
        '<span class="badge badge--muted">queued</span>';
      var action = it.outBlob
        ? '<button type="button" class="btn btn--sm" data-download="' + it.id + '">Download</button>'
        : status;
      return '<tr><td><div style="display:flex;gap:10px;align-items:center;min-width:180px">' +
        '<img class="thumb" src="' + thumbUrl(it) + '" alt="" loading="lazy">' +
        '<div><div class="file-name">' + escapeHtml(it.outName || it.name) + '</div>' +
        '<div class="file-meta">' + dims + (it.outW ? " → " + outDims : "") + " · " + it.type.replace("image/", "") + "</div></div></div></td>" +
        "<td>" + outDims + "</td><td>" + bytes(it.size) + "</td><td>" + (it.outSize ? bytes(it.outSize) : "—") + "</td><td>" + savedCell + "</td><td>" + action + "</td></tr>";
    }).join("");

    var before = items.reduce(function (s, i) { return s + i.size; }, 0);
    var done = items.filter(function (i) { return i.outBlob; });
    var after = done.reduce(function (s, i) { return s + i.outSize; }, 0);
    $("sum-count").textContent = items.length + (done.length ? " (" + done.length + " ready)" : "");
    $("sum-before").textContent = bytes(before);
    $("sum-after").textContent = done.length ? bytes(after) : "—";
    var savedPct = before && done.length ? Math.round((1 - after / before) * 100) : null;
    $("sum-saved").textContent = savedPct === null ? "—" : (savedPct > 0 ? "−" : "+") + Math.abs(savedPct) + "%";
    $("sum-note").textContent = done.length
      ? done.length + " of " + items.length + " images converted · " + bytes(Math.max(0, before - after)) + " saved in total."
      : "Press “Convert all” to resize and encode the batch.";
    $("list-cap").textContent = "Output files are generated in this tab and never uploaded. Click Download on a row, or use “Download all as ZIP”.";
    $("zip-btn").disabled = !done.length;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  /* ---------------------------------------------------------------- geometry */
  function targetSize(w, h) {
    var outW = w, outH = h;
    if (settings.mode === "percent") {
      var p = settings.percent / 100;
      outW = Math.max(1, Math.round(w * p));
      outH = Math.max(1, Math.round(h * p));
    } else if (settings.mode === "fit") {
      var scale = Math.min(settings.maxW / w, settings.maxH / h, 1);
      outW = Math.max(1, Math.round(w * scale));
      outH = Math.max(1, Math.round(h * scale));
    } else {
      outW = Math.max(1, Math.round(settings.maxW));
      outH = Math.max(1, Math.round(settings.maxH));
    }
    return { w: outW, h: outH };
  }

  function pickFormat(item) {
    var src = item.type;
    var want = settings.format;
    if (want === "keep") {
      if (src === "image/png") return { mime: "image/png", lossy: false };
      if (src === "image/webp") return { mime: "image/webp", lossy: true };
      if (src === "image/jpeg") return { mime: "image/jpeg", lossy: true };
      return { mime: "image/png", lossy: false };
    }
    if (want === "webp") return { mime: "image/webp", lossy: true };
    if (want === "jpeg") return { mime: "image/jpeg", lossy: true };
    return { mime: "image/png", lossy: false };
  }

  function drawScaled(ctx, source, w, h) {
    var sw = source.width || source.naturalWidth;
    var sh = source.height || source.naturalHeight;
    /* halve repeatedly when shrinking a lot, to avoid aliasing from a one-step draw */
    var curW = sw, curH = sh;
    var bmp = source;
    while (curW / 2 >= w && curH / 2 >= h && curW > 2 && curH > 2) {
      curW = Math.round(curW / 2);
      curH = Math.round(curH / 2);
      var tmp = document.createElement("canvas");
      tmp.width = curW;
      tmp.height = curH;
      var tctx = tmp.getContext("2d");
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = "high";
      tctx.drawImage(bmp, 0, 0, curW, curH);
      bmp = tmp;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
  }

  async function processItem(item) {
    item.status = "working";
    render();
    try {
      var bmp;
      try {
        bmp = await createImageBitmap(item.file, { imageOrientation: "from-image" });
      } catch (e) {
        bmp = await createImageBitmap(item.file);
      }
      item.w = bmp.width;
      item.h = bmp.height;
      var size = targetSize(bmp.width, bmp.height);
      var fmt = pickFormat(item);
      var canvas = document.createElement("canvas");
      canvas.width = size.w;
      canvas.height = size.h;
      var ctx = canvas.getContext("2d");
      if (fmt.mime === "image/jpeg") {
        ctx.fillStyle = settings.bg || "#ffffff";
        ctx.fillRect(0, 0, size.w, size.h);
      }
      drawScaled(ctx, bmp, size.w, size.h);
      if (bmp.close) bmp.close();

      var quality = fmt.lossy ? settings.quality / 100 : undefined;
      var blob = await new Promise(function (resolve) {
        canvas.toBlob(function (b) { resolve(b); }, fmt.mime, quality);
      });
      if (!blob) throw new Error("encoder unavailable");

      item.outBlob = blob;
      item.outSize = blob.size;
      item.outW = size.w;
      item.outH = size.h;
      var ext = extFor(fmt.mime);
      item.outName = baseName(item.name) + (settings.suffix || "") + "." + ext;
      item.status = "done";
      if (settings.autoDownload) saveBlob(blob, item.outName);
    } catch (err) {
      item.status = "error";
      item.error = (err && err.message) ? String(err.message).slice(0, 40) : "cannot decode";
    }
    render();
  }

  async function processAll() {
    var btn = $("process-btn");
    btn.disabled = true;
    btn.textContent = "Converting…";
    for (var i = 0; i < items.length; i++) {
      await processItem(items[i]);
    }
    btn.disabled = false;
    btn.textContent = "Convert all";
    toast("Batch finished");
  }

  /* ---------------------------------------------------------------- download */
  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* ---- minimal ZIP writer (store only: images are already compressed) ---- */
  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytesArr) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytesArr.length; i++) c = CRC_TABLE[(c ^ bytesArr[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function makeZip(entries) {
    var enc = new TextEncoder();
    var chunks = [];
    var central = [];
    var offset = 0;
    var now = new Date();
    var dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() / 2 | 0)) & 0xFFFF;
    var dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    entries.forEach(function (entry) {
      var nameBytes = enc.encode(entry.name);
      var data = entry.data;
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    });

    var centralSize = central.reduce(function (s, c) { return s + c.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(chunks.concat(central, [end]), { type: "application/zip" });
  }

  async function downloadZip() {
    var done = items.filter(function (i) { return i.outBlob; });
    if (!done.length) return;
    var used = {};
    var entries = [];
    for (var i = 0; i < done.length; i++) {
      var it = done[i];
      var name = it.outName || (baseName(it.name) + ".bin");
      if (used[name]) {
        var dot = name.lastIndexOf(".");
        name = name.slice(0, dot) + "-" + used[it.outName || it.name] + name.slice(dot);
      }
      used[it.outName || it.name] = (used[it.outName || it.name] || 0) + 1;
      entries.push({ name: name, data: new Uint8Array(await it.outBlob.arrayBuffer()) });
    }
    var zip = makeZip(entries);
    saveBlob(zip, "images-" + new Date().toISOString().slice(0, 10) + ".zip");
    toast(done.length + " images zipped");
  }

  /* ---------------------------------------------------------------- wiring */
  var dz = $("dropzone");
  var input = $("file-input");

  dz.addEventListener("click", function () { input.click(); });
  dz.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
  });
  ["dragenter", "dragover"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("is-over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("is-over"); });
  });
  dz.addEventListener("drop", function (e) {
    if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
  });
  input.addEventListener("change", function () {
    addFiles(input.files);
    input.value = "";
  });
  document.addEventListener("paste", function (e) {
    if (!e.clipboardData) return;
    var files = e.clipboardData.files;
    if (files && files.length) addFiles(files);
  });

  function setMode(mode) {
    settings.mode = mode;
    ["fit", "exact", "percent"].forEach(function (m) {
      $("mode-" + m).setAttribute("aria-pressed", m === mode ? "true" : "false");
    });
    $("percent-row").hidden = mode !== "percent";
    $("pixel-row").hidden = mode === "percent";
  }
  $("mode-fit").addEventListener("click", function () { setMode("fit"); });
  $("mode-exact").addEventListener("click", function () { setMode("exact"); });
  $("mode-percent").addEventListener("click", function () { setMode("percent"); });

  function setFormat(fmt) {
    settings.format = fmt;
    ["keep", "webp", "jpeg", "png"].forEach(function (f) {
      $("fmt-" + f).setAttribute("aria-pressed", f === fmt ? "true" : "false");
    });
    var lossy = fmt === "jpeg" || fmt === "webp" || fmt === "keep";
    $("quality").disabled = !lossy;
    $("quality-hint").textContent = lossy
      ? "Applies to JPEG and WebP. 75–82 is the sweet spot for photos."
      : "PNG is lossless — quality has no effect and the file will usually be larger than a JPEG.";
  }
  $("fmt-keep").addEventListener("click", function () { setFormat("keep"); });
  $("fmt-webp").addEventListener("click", function () { setFormat("webp"); });
  $("fmt-jpeg").addEventListener("click", function () { setFormat("jpeg"); });
  $("fmt-png").addEventListener("click", function () { setFormat("png"); });

  $("max-w").addEventListener("input", function () { settings.maxW = Math.max(1, parseInt(this.value, 10) || 1); });
  $("max-h").addEventListener("input", function () { settings.maxH = Math.max(1, parseInt(this.value, 10) || 1); });
  $("percent").addEventListener("input", function () {
    settings.percent = parseInt(this.value, 10) || 50;
    $("percent-val").textContent = settings.percent + "%";
  });
  $("quality").addEventListener("input", function () {
    settings.quality = parseInt(this.value, 10) || 80;
    $("quality-val").textContent = settings.quality;
  });
  $("bg-color").addEventListener("input", function () { settings.bg = this.value; });
  $("suffix").addEventListener("input", function () { settings.suffix = this.value; });
  $("metadata").addEventListener("change", function () { settings.stripMeta = this.checked; });
  $("open-after").addEventListener("change", function () { settings.autoDownload = this.checked; });

  $("process-btn").addEventListener("click", processAll);
  $("zip-btn").addEventListener("click", downloadZip);
  $("clear-btn").addEventListener("click", function () {
    items.forEach(function (i) { if (i.thumb) URL.revokeObjectURL(i.thumb); });
    items = [];
    $("settings").hidden = true;
    $("list-wrap").hidden = true;
    $("summary-card").hidden = true;
    $("list-cap").hidden = true;
    render();
  });

  $("list-body").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-download]");
    if (!btn) return;
    var id = parseInt(btn.getAttribute("data-download"), 10);
    var item = items.filter(function (i) { return i.id === id; })[0];
    if (item && item.outBlob) saveBlob(item.outBlob, item.outName);
  });

  var toastEl;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove("is-on"); }, 1900);
  }

  /* expose a tiny hook so the batch can be exercised from tests */
  window.ImageTool = {
    addFiles: addFiles,
    processAll: processAll,
    makeZip: makeZip,
    crc32: crc32,
    getItems: function () { return items; },
    settings: settings,
    targetSize: targetSize
  };

  render();
})();
