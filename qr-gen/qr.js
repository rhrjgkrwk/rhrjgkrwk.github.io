/* ============================================================
   qr.js — 의존성 없는 QR 코드 인코더 (byte 모드, 버전 1~40, 오류정정 L/M/Q/H)
   - Reed-Solomon 오류정정, 블록 인터리빙, 마스크 8종 자동 선택(페널티 점수)
   - 외부 CDN·서버 없이 브라우저에서 전부 계산합니다.
   공개 API
     QRGen.encode(text, {ecl:'M', version:0, mask:-1})  → {version, ecl, mask, size, modules}
     QRGen.wifiPayload({ssid, password, security, hidden})
     QRGen.vcardPayload({name, org, title, phone, email, url, address})
     QRGen.utf8Bytes(text)
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------------------------------------------------------- GF(256) */
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d; // x^8 + x^4 + x^3 + x^2 + 1
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  /* ---------------------------------------------------------- 오류정정 표 */
  // [L, M, Q, H] × 버전(1~40), 인덱스 0은 사용하지 않음
  var ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  ];
  var NUM_ECC_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  ];
  var ECL = {
    L: { index: 0, bits: 1, label: 'L (복원 7%)' },
    M: { index: 1, bits: 0, label: 'M (복원 15%)' },
    Q: { index: 2, bits: 3, label: 'Q (복원 25%)' },
    H: { index: 3, bits: 2, label: 'H (복원 30%)' }
  };

  /* ---------------------------------------------------------- 데이터 용량 */
  function numRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function numDataCodewords(ver, eclIndex) {
    return Math.floor(numRawDataModules(ver) / 8) -
      ECC_CODEWORDS_PER_BLOCK[eclIndex][ver] * NUM_ECC_BLOCKS[eclIndex][ver];
  }

  /* ---------------------------------------------------------- UTF-8 */
  function utf8Bytes(text) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
        var c2 = text.charCodeAt(i + 1);
        if (c2 >= 0xdc00 && c2 <= 0xdfff) {
          var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
          out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
          i++;
          continue;
        }
        out.push(0xef, 0xbf, 0xbd); // 짝이 없는 서로게이트
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  /* ---------------------------------------------------------- 데이터 비트 */
  function buildDataCodewords(bytes, ver, eclIndex) {
    var bits = [];
    function push(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    push(0x4, 4); // byte 모드
    push(bytes.length, ver <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) push(bytes[i], 8);

    var capacity = numDataCodewords(ver, eclIndex) * 8;
    if (bits.length > capacity) return null;
    push(0, Math.min(4, capacity - bits.length)); // 종료자
    push(0, (8 - (bits.length % 8)) % 8);
    for (var pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);

    var codewords = [];
    for (var b = 0; b < bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[b + k];
      codewords.push(v);
    }
    return codewords;
  }

  /* ---------------------------------------------------------- Reed-Solomon */
  function computeDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (var r = 0; r < degree; r++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function computeRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ result.shift();
      result.push(0);
      for (var j = 0; j < divisor.length; j++) result[j] ^= gfMul(divisor[j], factor);
    }
    return result;
  }

  /* ---------------------------------------------------------- 코드워드 배치 */
  function interleave(dataCodewords, ver, eclIndex) {
    var numBlocks = NUM_ECC_BLOCKS[eclIndex][ver];
    var blockEccLen = ECC_CODEWORDS_PER_BLOCK[eclIndex][ver];
    var rawCodewords = Math.floor(numRawDataModules(ver) / 8);
    var numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    var shortBlockLen = Math.floor(rawCodewords / numBlocks);

    var divisor = computeDivisor(blockEccLen);
    var blocks = [];
    var k = 0;
    for (var i = 0; i < numBlocks; i++) {
      var len = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
      var dat = dataCodewords.slice(k, k + len);
      k += len;
      var ecc = computeRemainder(dat, divisor);
      if (i < numShortBlocks) dat.push(0); // 인터리빙용 자리 채우기
      blocks.push(dat.concat(ecc));
    }

    var out = [];
    for (var col = 0; col < blocks[0].length; col++) {
      for (var b = 0; b < blocks.length; b++) {
        if (col !== shortBlockLen - blockEccLen || b >= numShortBlocks) out.push(blocks[b][col]);
      }
    }
    return out;
  }

  /* ---------------------------------------------------------- 심볼 구성 */
  function Symbol(ver) {
    this.version = ver;
    this.size = ver * 4 + 17;
    this.modules = [];
    this.isFunction = [];
    for (var y = 0; y < this.size; y++) {
      var rowM = [], rowF = [];
      for (var x = 0; x < this.size; x++) { rowM.push(false); rowF.push(false); }
      this.modules.push(rowM);
      this.isFunction.push(rowF);
    }
  }
  Symbol.prototype.setFunction = function (x, y, dark) {
    this.modules[y][x] = dark;
    this.isFunction[y][x] = true;
  };
  Symbol.prototype.alignmentPositions = function () {
    if (this.version === 1) return [];
    var numAlign = Math.floor(this.version / 7) + 2;
    var step = this.version === 32 ? 26 : Math.ceil((this.version * 4 + 4) / (numAlign * 2 - 2)) * 2;
    var result = [6];
    for (var pos = this.size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  };
  Symbol.prototype.drawFunctionPatterns = function () {
    var size = this.size, i, j;
    // 타이밍 패턴
    for (i = 0; i < size; i++) {
      this.setFunction(6, i, i % 2 === 0);
      this.setFunction(i, 6, i % 2 === 0);
    }
    // 파인더 + 분리자
    this.drawFinder(3, 3);
    this.drawFinder(size - 4, 3);
    this.drawFinder(3, size - 4);
    // 얼라인먼트
    var pos = this.alignmentPositions();
    var n = pos.length;
    for (i = 0; i < n; i++) {
      for (j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        this.drawAlignment(pos[i], pos[j]);
      }
    }
    // 포맷 정보 자리 예약(마스크 확정 후 다시 그림)
    this.drawFormatBits(0);
    // 버전 정보
    if (this.version >= 7) {
      var rem = this.version;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      var bits = (this.version << 12) | rem;
      for (i = 0; i < 18; i++) {
        var bit = ((bits >>> i) & 1) !== 0;
        var a = size - 11 + (i % 3);
        var b = Math.floor(i / 3);
        this.setFunction(a, b, bit);
        this.setFunction(b, a, bit);
      }
    }
  };
  Symbol.prototype.drawFinder = function (cx, cy) {
    for (var dy = -4; dy <= 4; dy++) {
      for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        var x = cx + dx, y = cy + dy;
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) {
          this.setFunction(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
  };
  Symbol.prototype.drawAlignment = function (cx, cy) {
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        this.setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  };
  Symbol.prototype.drawFormatBits = function (mask) {
    var bits = formatBits(this.eclIndex, mask);
    var size = this.size, i;
    for (i = 0; i <= 5; i++) this.setFunction(8, i, ((bits >>> i) & 1) !== 0);
    this.setFunction(8, 7, ((bits >>> 6) & 1) !== 0);
    this.setFunction(8, 8, ((bits >>> 7) & 1) !== 0);
    this.setFunction(7, 8, ((bits >>> 8) & 1) !== 0);
    for (i = 9; i < 15; i++) this.setFunction(14 - i, 8, ((bits >>> i) & 1) !== 0);
    for (i = 0; i < 8; i++) this.setFunction(size - 1 - i, 8, ((bits >>> i) & 1) !== 0);
    for (i = 8; i < 15; i++) this.setFunction(8, size - 15 + i, ((bits >>> i) & 1) !== 0);
    this.setFunction(8, size - 8, true); // 다크 모듈
  };
  Symbol.prototype.drawCodewords = function (codewords) {
    var i = 0;
    var totalBits = codewords.length * 8;
    for (var right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < this.size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? this.size - 1 - vert : vert;
          if (!this.isFunction[y][x] && i < totalBits) {
            this.modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }
  };
  Symbol.prototype.applyMask = function (mask) {
    for (var y = 0; y < this.size; y++) {
      for (var x = 0; x < this.size; x++) {
        if (this.isFunction[y][x]) continue;
        if (maskBit(mask, x, y)) this.modules[y][x] = !this.modules[y][x];
      }
    }
  };
  Symbol.prototype.penalty = function () {
    var size = this.size, score = 0, x, y, i;
    var mods = this.modules;
    // 규칙 1: 같은 색 5개 이상 연속
    for (y = 0; y < size; y++) {
      var runColor = false, runLen = 0;
      for (x = 0; x < size; x++) {
        if (mods[y][x] === runColor) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else { runColor = mods[y][x]; runLen = 1; }
      }
    }
    for (x = 0; x < size; x++) {
      var runColor2 = false, runLen2 = 0;
      for (y = 0; y < size; y++) {
        if (mods[y][x] === runColor2) {
          runLen2++;
          if (runLen2 === 5) score += 3;
          else if (runLen2 > 5) score += 1;
        } else { runColor2 = mods[y][x]; runLen2 = 1; }
      }
    }
    // 규칙 2: 2×2 같은 색
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var c = mods[y][x];
        if (c === mods[y][x + 1] && c === mods[y + 1][x] && c === mods[y + 1][x + 1]) score += 3;
      }
    }
    // 규칙 3: 1:1:3:1:1 유사 패턴 (앞뒤 흰색 4칸 포함)
    var pattern = [true, false, true, true, true, false, true, false, false, false, false];
    for (y = 0; y < size; y++) {
      for (x = 0; x + 11 <= size; x++) {
        var matchA = true, matchB = true;
        for (i = 0; i < 11; i++) {
          if (mods[y][x + i] !== pattern[i]) matchA = false;
          if (mods[y][x + i] !== pattern[10 - i]) matchB = false;
        }
        if (matchA) score += 40;
        if (matchB) score += 40;
      }
    }
    for (x = 0; x < size; x++) {
      for (y = 0; y + 11 <= size; y++) {
        var matchC = true, matchD = true;
        for (i = 0; i < 11; i++) {
          if (mods[y + i][x] !== pattern[i]) matchC = false;
          if (mods[y + i][x] !== pattern[10 - i]) matchD = false;
        }
        if (matchC) score += 40;
        if (matchD) score += 40;
      }
    }
    // 규칙 4: 어두운 모듈 비율
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (mods[y][x]) dark++;
    var total = size * size;
    var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    score += Math.max(0, k) * 10;
    return score;
  };

  function formatBits(eclIndex, mask) {
    var data = (ECL_BITS[eclIndex] << 3) | mask;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  var ECL_BITS = [1, 0, 3, 2]; // L, M, Q, H

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      default: throw new Error('mask 0~7');
    }
  }

  /* ---------------------------------------------------------- 공개 API */
  function smallestVersion(byteLen, ecl) {
    // ecl: 'L'/'M'/'Q'/'H' 또는 0~3 인덱스
    var eclIndex = typeof ecl === 'string'
      ? (ECL[ecl.toUpperCase()] ? ECL[ecl.toUpperCase()].index : 1)
      : (ecl == null ? 1 : ecl);
    for (var ver = 1; ver <= 40; ver++) {
      var capacityBits = numDataCodewords(ver, eclIndex) * 8;
      var needed = 4 + (ver <= 9 ? 8 : 16) + byteLen * 8;
      if (needed <= capacityBits) return ver;
    }
    return 0;
  }

  function encode(text, opts) {
    opts = opts || {};
    var eclKey = (opts.ecl || 'M').toUpperCase();
    var eclIndex = ECL[eclKey] ? ECL[eclKey].index : 1;
    var bytes = typeof text === 'string' ? utf8Bytes(text) : text;
    var ver = opts.version ? Math.round(opts.version) : 0;
    if (!ver) ver = smallestVersion(bytes.length, eclIndex);
    if (!ver || ver < 1 || ver > 40) {
      throw new Error('TOO_LONG');
    }
    var dataCodewords = buildDataCodewords(bytes, ver, eclIndex);
    if (!dataCodewords) throw new Error('TOO_LONG');

    var allCodewords = interleave(dataCodewords, ver, eclIndex);
    var best = null;
    var masks = opts.mask != null && opts.mask >= 0 ? [opts.mask] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (var i = 0; i < masks.length; i++) {
      var sym = new Symbol(ver);
      sym.eclIndex = eclIndex;
      sym.drawFunctionPatterns();
      sym.drawCodewords(allCodewords);
      sym.applyMask(masks[i]);
      sym.drawFormatBits(masks[i]);
      var score = sym.penalty();
      if (!best || score < best.score) best = { score: score, symbol: sym, mask: masks[i] };
    }
    return {
      version: ver,
      ecl: eclKey,
      mask: best.mask,
      size: best.symbol.size,
      modules: best.symbol.modules,
      bytes: bytes.length
    };
  }

  /* ---------------------------------------------------------- 페이로드 도우미 */
  function escapeWifi(v) {
    return String(v == null ? '' : v).replace(/([\\;,:"])/g, '\\$1');
  }
  function wifiPayload(o) {
    var sec = (o.security || 'WPA').toUpperCase();
    var out = 'WIFI:';
    if (sec !== 'NOPASS') out += 'T:' + sec + ';';
    out += 'S:' + escapeWifi(o.ssid) + ';';
    if (sec !== 'NOPASS') out += 'P:' + escapeWifi(o.password) + ';';
    if (o.hidden) out += 'H:true;';
    return out + ';';
  }
  function vcardEscape(v) {
    return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  }
  function vcardPayload(o) {
    var lines = ['BEGIN:VCARD', 'VERSION:3.0'];
    var name = String(o.name || '').trim();
    lines.push('N:' + vcardEscape(name) + ';;;;');
    lines.push('FN:' + vcardEscape(name));
    if (o.org) lines.push('ORG:' + vcardEscape(o.org));
    if (o.title) lines.push('TITLE:' + vcardEscape(o.title));
    if (o.phone) lines.push('TEL;TYPE=CELL:' + vcardEscape(o.phone));
    if (o.email) lines.push('EMAIL;TYPE=INTERNET:' + vcardEscape(o.email));
    if (o.url) lines.push('URL:' + vcardEscape(o.url));
    if (o.address) lines.push('ADR;TYPE=WORK:;;' + vcardEscape(o.address) + ';;;;');
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  var QRGen = {
    encode: encode,
    wifiPayload: wifiPayload,
    vcardPayload: vcardPayload,
    utf8Bytes: utf8Bytes,
    ECL: ECL,
    smallestVersion: smallestVersion,
    capacity: function (ver, eclKey) {
      var idx = ECL[eclKey] ? ECL[eclKey].index : 1;
      return numDataCodewords(ver, idx);
    },
    /** 해당 오류정정 수준에서 byte 모드로 담을 수 있는 최대 바이트(버전 40) */
    maxBytes: function (eclKey) {
      var idx = ECL[eclKey] ? ECL[eclKey].index : 1;
      return Math.floor((numDataCodewords(40, idx) * 8 - (4 + 16)) / 8);
    },
    _internal: {
      computeDivisor: computeDivisor,
      computeRemainder: computeRemainder,
      numDataCodewords: numDataCodewords,
      numRawDataModules: numRawDataModules,
      buildDataCodewords: buildDataCodewords,
      interleave: interleave,
      maskBit: maskBit
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = QRGen;
  global.QRGen = QRGen;
})(typeof window !== 'undefined' ? window : this);
