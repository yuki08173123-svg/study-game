#!/usr/bin/env python3
"""ヘッドレス Chrome でスマホの画面を撮る（外部ライブラリなし・CDP を自前の WebSocket で話す）。
    python3 cdp_shot.py 出力.jpg URL [JSのステップ ...]
ステップは順に実行し、それぞれのあと 1.5 秒待つ。最後に 390×844・2倍で撮り、600×1298 に縮める（販売ページの画像と同じ大きさ）。
"""
import base64, json, os, socket, struct, subprocess, sys, tempfile, time, urllib.request

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

class WS:
    def __init__(self, url):
        host, rest = url[5:].split("/", 1); h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(f"GET /{rest} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf: buf += self.s.recv(4096)
        self.buf = buf.split(b"\r\n\r\n", 1)[1]; self.n = 0
    def _read(self, n):
        while len(self.buf) < n: self.buf += self.s.recv(1 << 20)
        d, self.buf = self.buf[:n], self.buf[n:]; return d
    def send(self, obj):
        data = json.dumps(obj).encode(); mask = os.urandom(4); L = len(data)
        hdr = bytes([0x81]) + (bytes([0x80 | L]) if L < 126 else bytes([0x80 | 126]) + struct.pack(">H", L) if L < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", L))
        self.s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))
    def recv(self):
        msg = b""
        while True:
            b1, b2 = self._read(2); L = b2 & 127
            if L == 126: L = struct.unpack(">H", self._read(2))[0]
            elif L == 127: L = struct.unpack(">Q", self._read(8))[0]
            msg += self._read(L)
            if b1 & 0x80: return json.loads(msg)
    def call(self, method, **params):
        self.n += 1; i = self.n; self.send({"id": i, "method": method, "params": params})
        while True:
            r = self.recv()
            if r.get("id") == i:
                if "error" in r: raise RuntimeError(r["error"])
                return r.get("result", {})

def main():
    out, url, steps = sys.argv[1], sys.argv[2], sys.argv[3:]
    prof = tempfile.mkdtemp(); port = 9333 + (os.getpid() % 500)
    pr = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={port}", f"--user-data-dir={prof}", "--no-first-run", "--hide-scrollbars", "--mute-audio", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try: tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json")); break
            except Exception: time.sleep(0.2)
        ws = WS([t for t in tabs if t["type"] == "page"][0]["webSocketDebuggerUrl"])
        ws.call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=2, mobile=True)
        ws.call("Emulation.setTouchEmulationEnabled", enabled=True)
        ws.call("Page.enable"); ws.call("Page.navigate", url=url); time.sleep(3)
        for st in steps:
            r = ws.call("Runtime.evaluate", expression=st, awaitPromise=True, returnByValue=True)
            if r.get("exceptionDetails"): print("JSエラー:", st[:60], r["exceptionDetails"].get("exception", {}).get("description", "")[:200])
            time.sleep(1.5)
        png = base64.b64decode(ws.call("Page.captureScreenshot", format="png")["data"])
        tmp = out + ".png"; open(tmp, "wb").write(png)
        subprocess.run(["sips", "-z", "1298", "600", "-s", "format", "jpeg", "-s", "formatOptions", "82", tmp, "--out", out], stdout=subprocess.DEVNULL)
        os.remove(tmp)
    finally:
        pr.kill()

if __name__ == "__main__":
    main()
