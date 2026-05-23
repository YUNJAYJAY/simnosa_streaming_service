const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const MUSIC_DIR = path.join(ROOT, "music");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function safeJoin(base, target) {
  const decoded = decodeURIComponent(target);
  const fullPath = path.normalize(path.join(base, decoded));
  const relative = path.relative(base, fullPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return fullPath;
}

function walkAudio(dir, relativeBase = "") {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(dir, entry.name);
    const relative = path.join(relativeBase, entry.name);

    if (entry.isDirectory()) return walkAudio(absolute, relative);

    const ext = path.extname(entry.name).toLowerCase();
    if (![".mp3", ".wav"].includes(ext)) return [];

    const stat = fs.statSync(absolute);
    return [{
      id: relative.replaceAll(path.sep, "/"),
      title: path.basename(entry.name, ext),
      folder: path.dirname(relative).replaceAll(path.sep, "/").replace(".", ""),
      type: ext.slice(1).toUpperCase(),
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      url: `/audio/${relative.replaceAll(path.sep, "/").split("/").map(encodeURIComponent).join("/")}`,
    }];
  });
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = safeJoin(PUBLIC_DIR, requested);
  if (!filePath) return send(res, 403, "Forbidden");

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, "Not found");

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });
}

function serveAudio(req, res, pathname) {
  const relative = pathname.replace(/^\/audio\/?/, "");
  const filePath = safeJoin(MUSIC_DIR, relative);
  if (!filePath) return send(res, 403, "Forbidden");

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, "Audio not found");

    const ext = path.extname(filePath).toLowerCase();
    const range = req.headers.range;
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    };

    if (!range) {
      res.writeHead(200, { ...headers, "Content-Length": stat.size });
      return fs.createReadStream(filePath).pipe(res);
    }

    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (!match) return send(res, 416, "Invalid range");

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : stat.size - 1;
    if (start >= stat.size || end >= stat.size || start > end) {
      return send(res, 416, "Range not satisfiable", { "Content-Range": `bytes */${stat.size}` });
    }

    res.writeHead(206, {
      ...headers,
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/tracks") {
    const tracks = walkAudio(MUSIC_DIR).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return send(res, 200, JSON.stringify({ tracks }, null, 2), {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
  }

  if (url.pathname.startsWith("/audio/")) return serveAudio(req, res, url.pathname);

  return serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  if (!fs.existsSync(MUSIC_DIR)) fs.mkdirSync(MUSIC_DIR, { recursive: true });
  console.log(`Cover stream is running at http://localhost:${PORT}`);
  console.log(`Put MP3/WAV files in: ${MUSIC_DIR}`);
});
