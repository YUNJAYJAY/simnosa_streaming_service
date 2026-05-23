const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 4173);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const MUSIC_DIR = path.join(ROOT, "music");
const DATA_DIR = path.join(ROOT, "data");
const LIBRARY_FILE = path.join(DATA_DIR, "library.json");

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

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload, null, 2), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
}

function ensureStorage() {
  if (!fs.existsSync(MUSIC_DIR)) fs.mkdirSync(MUSIC_DIR, { recursive: true });
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(LIBRARY_FILE)) {
    fs.writeFileSync(LIBRARY_FILE, JSON.stringify({ tracks: {}, playlists: [] }, null, 2));
  }
}

function readLibrary() {
  ensureStorage();
  try {
    const parsed = JSON.parse(fs.readFileSync(LIBRARY_FILE, "utf8"));
    return {
      tracks: parsed.tracks && typeof parsed.tracks === "object" ? parsed.tracks : {},
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
    };
  } catch {
    return { tracks: {}, playlists: [] };
  }
}

function writeLibrary(library) {
  ensureStorage();
  fs.writeFileSync(LIBRARY_FILE, JSON.stringify(library, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body is too large"));
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function slugId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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

function getTracksWithMetadata() {
  const library = readLibrary();
  const tracks = walkAudio(MUSIC_DIR)
    .map((track) => {
      const metadata = library.tracks[track.id] || {};
      return {
        ...track,
        displayTitle: metadata.title || track.title,
        tags: Array.isArray(metadata.tags) ? metadata.tags : [],
        notes: metadata.notes || "",
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return { tracks, library };
}

function getAllTags(tracks) {
  return [...new Set(tracks.flatMap((track) => track.tags))].sort((a, b) => a.localeCompare(b));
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

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/tracks") {
    const { tracks } = getTracksWithMetadata();
    return sendJson(res, 200, { tracks });
  }

  if (req.method === "GET" && url.pathname === "/api/library") {
    const { tracks, library } = getTracksWithMetadata();
    return sendJson(res, 200, {
      tracks,
      playlists: library.playlists,
      tags: getAllTags(tracks),
    });
  }

  if (req.method === "PUT" && url.pathname.startsWith("/api/tracks/")) {
    const id = decodeURIComponent(url.pathname.replace("/api/tracks/", ""));
    const { tracks, library } = getTracksWithMetadata();
    if (!tracks.some((track) => track.id === id)) return sendJson(res, 404, { error: "Track not found" });

    const body = await readBody(req);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const tags = Array.isArray(body.tags)
      ? [...new Set(body.tags.map((tag) => String(tag).trim()).filter(Boolean))]
      : [];
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    library.tracks[id] = { title, tags, notes };
    writeLibrary(library);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/api/playlists") {
    const body = await readBody(req);
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "새 플레이리스트";
    const library = readLibrary();
    const playlist = { id: slugId("playlist"), name, trackIds: [] };
    library.playlists.push(playlist);
    writeLibrary(library);
    return sendJson(res, 201, { playlist });
  }

  if (url.pathname.startsWith("/api/playlists/")) {
    const id = decodeURIComponent(url.pathname.replace("/api/playlists/", ""));
    const library = readLibrary();
    const index = library.playlists.findIndex((playlist) => playlist.id === id);
    if (index === -1) return sendJson(res, 404, { error: "Playlist not found" });

    if (req.method === "PUT") {
      const body = await readBody(req);
      const existing = library.playlists[index];
      const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : existing.name;
      const trackIds = Array.isArray(body.trackIds)
        ? [...new Set(body.trackIds.map((trackId) => String(trackId)))]
        : existing.trackIds;
      library.playlists[index] = { ...existing, name, trackIds };
      writeLibrary(library);
      return sendJson(res, 200, { playlist: library.playlists[index] });
    }

    if (req.method === "DELETE") {
      const [playlist] = library.playlists.splice(index, 1);
      writeLibrary(library);
      return sendJson(res, 200, { playlist });
    }
  }

  return sendJson(res, 404, { error: "Not found" });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url).catch((error) => sendJson(res, 400, { error: error.message }));
    return;
  }

  if (url.pathname.startsWith("/audio/")) return serveAudio(req, res, url.pathname);

  return serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  ensureStorage();
  console.log(`Cover stream is running at http://localhost:${PORT}`);
  console.log(`Put MP3/WAV files in: ${MUSIC_DIR}`);
});
