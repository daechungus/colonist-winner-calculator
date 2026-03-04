// Injected into the page context (not the extension sandbox) so it can
// monkey-patch window.WebSocket before colonist.io connects.
//
// Output: every incoming WS message is logged to the console as
//   [CWP-WS] <decoded JSON>
// Filter in DevTools Console: [CWP-WS]

// ─── Minimal MessagePack decoder ─────────────────────────────────────────────

type MsgVal = null | boolean | number | string | MsgVal[] | { [k: string]: MsgVal };

function decode(buf: Uint8Array, off = 0): [MsgVal, number] {
  const b = buf[off++];

  if (b <= 0x7f) return [b, off];                     // positive fixint
  if (b >= 0xe0) return [b - 256, off];               // negative fixint

  if ((b & 0xe0) === 0xa0) {                           // fixstr
    const len = b & 0x1f;
    return [td.decode(buf.subarray(off, off + len)), off + len];
  }

  if ((b & 0xf0) === 0x90) {                           // fixarray
    const len = b & 0x0f; const arr: MsgVal[] = [];
    for (let i = 0; i < len; i++) { const [v, o] = decode(buf, off); arr.push(v); off = o; }
    return [arr, off];
  }

  if ((b & 0xf0) === 0x80) {                           // fixmap
    const len = b & 0x0f; const obj: Record<string, MsgVal> = {};
    for (let i = 0; i < len; i++) {
      const [k, ko] = decode(buf, off); off = ko;
      const [v, vo] = decode(buf, off); off = vo;
      obj[String(k)] = v;
    }
    return [obj, off];
  }

  const dv = () => new DataView(buf.buffer, buf.byteOffset + off);
  switch (b) {
    case 0xc0: return [null,  off];
    case 0xc2: return [false, off];
    case 0xc3: return [true,  off];
    case 0xca: return [dv().getFloat32(0, false), off + 4];
    case 0xcb: return [dv().getFloat64(0, false), off + 8];
    case 0xcc: return [buf[off], off + 1];
    case 0xcd: return [dv().getUint16(0, false), off + 2];
    case 0xce: return [dv().getUint32(0, false), off + 4];
    case 0xcf: { const h = dv().getUint32(0, false); const l = dv().getUint32(4, false); return [h * 0x1_0000_0000 + l, off + 8]; }
    case 0xd0: return [dv().getInt8(0),  off + 1];
    case 0xd1: return [dv().getInt16(0, false), off + 2];
    case 0xd2: return [dv().getInt32(0, false), off + 4];
    case 0xd9: { const len = buf[off++]; return [td.decode(buf.subarray(off, off + len)), off + len]; }
    case 0xda: { const len = dv().getUint16(0, false); off += 2; return [td.decode(buf.subarray(off, off + len)), off + len]; }
    case 0xdc: { const len = dv().getUint16(0, false); off += 2; const arr: MsgVal[] = []; for (let i=0;i<len;i++){const[v,o]=decode(buf,off);arr.push(v);off=o;} return [arr, off]; }
    case 0xde: { const len = dv().getUint16(0, false); off += 2; const obj: Record<string,MsgVal>={}; for(let i=0;i<len;i++){const[k,ko]=decode(buf,off);off=ko;const[v,vo]=decode(buf,off);off=vo;obj[String(k)]=v;} return [obj, off]; }
    default: return [`<0x${b.toString(16)}>`, off];
  }
}

const td = new TextDecoder();

function tryDecode(bytes: Uint8Array): MsgVal {
  // colonist.io frames have a 3-byte header before the msgpack payload
  // (observed: 04 XX XX). Try skipping it first; fall back to offset 0.
  for (const start of [3, 0]) {
    try { return decode(bytes, start)[0]; } catch { /* try next */ }
  }
  return { raw: Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ') };
}

// ─── WebSocket monkey-patch ───────────────────────────────────────────────────

const _WS = window.WebSocket;

// @ts-ignore – intentional prototype swap
window.WebSocket = function (url: string | URL, protocols?: string | string[]) {
  const ws = protocols !== undefined ? new _WS(url, protocols) : new _WS(url);
  ws.binaryType = 'arraybuffer';   // ensure we always get ArrayBuffer, not Blob

  ws.addEventListener('message', (e: MessageEvent) => {
    try {
      if (e.data instanceof ArrayBuffer) {
        const decoded = tryDecode(new Uint8Array(e.data));
        console.log('[CWP-WS]', JSON.stringify(decoded));
      } else {
        console.log('[CWP-WS text]', e.data);
      }
    } catch (err) {
      console.warn('[CWP-WS] decode error', err);
    }
  });

  return ws;
} as unknown as typeof WebSocket;

Object.assign(window.WebSocket, {
  prototype:   _WS.prototype,
  CONNECTING:  _WS.CONNECTING,
  OPEN:        _WS.OPEN,
  CLOSING:     _WS.CLOSING,
  CLOSED:      _WS.CLOSED,
});

console.log('[CWP] WebSocket diagnostic interceptor active');
