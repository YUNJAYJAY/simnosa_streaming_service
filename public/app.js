const audio = document.querySelector("#audio");
const trackList = document.querySelector("#trackList");
const emptyState = document.querySelector("#emptyState");
const nowTitle = document.querySelector("#nowTitle");
const nowMeta = document.querySelector("#nowMeta");
const nowTags = document.querySelector("#nowTags");
const trackCount = document.querySelector("#trackCount");
const searchInput = document.querySelector("#searchInput");
const refreshButton = document.querySelector("#refreshButton");
const repeatButton = document.querySelector("#repeatButton");
const playlistSelect = document.querySelector("#playlistSelect");
const playlistForm = document.querySelector("#playlistForm");
const playlistNameInput = document.querySelector("#playlistNameInput");
const playPlaylistButton = document.querySelector("#playPlaylistButton");

let tracks = [];
let playlists = [];
let activeId = "";
let repeatOne = false;
let queue = [];

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function currentPlaylist() {
  return playlists.find((playlist) => playlist.id === playlistSelect.value);
}

function visibleTracks() {
  const keyword = searchInput.value.trim().toLowerCase();

  return tracks.filter((track) => {
    const haystack = `${track.displayTitle} ${track.title} ${track.folder} ${track.type} ${track.tags.join(" ")}`.toLowerCase();
    return haystack.includes(keyword);
  });
}

function playableTracks() {
  const selectedPlaylist = currentPlaylist();
  const filtered = visibleTracks();
  if (!selectedPlaylist) return filtered;
  const selectedIds = new Set(selectedPlaylist.trackIds);
  return filtered.filter((track) => selectedIds.has(track.id));
}

function renderTags(container, tags) {
  container.innerHTML = "";
  tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "tag";
    chip.textContent = tag;
    container.append(chip);
  });
}

function renderPlaylists() {
  const selected = playlistSelect.value;
  playlistSelect.innerHTML = '<option value="">전체 곡</option>';
  playlists.forEach((playlist) => {
    const option = document.createElement("option");
    option.value = playlist.id;
    option.textContent = `${playlist.name} (${playlist.trackIds.length})`;
    playlistSelect.append(option);
  });
  playlistSelect.value = playlists.some((playlist) => playlist.id === selected) ? selected : "";
}

function render() {
  const filtered = visibleTracks();
  const selectedPlaylist = currentPlaylist();

  trackCount.textContent = `${filtered.length} track${filtered.length === 1 ? "" : "s"}`;
  emptyState.classList.toggle("hidden", tracks.length > 0);
  playPlaylistButton.textContent = selectedPlaylist ? "플레이리스트 재생" : "선택 목록 재생";
  playPlaylistButton.disabled = playableTracks().length === 0;
  trackList.innerHTML = "";

  filtered.forEach((track) => {
    const inPlaylist = selectedPlaylist ? selectedPlaylist.trackIds.includes(track.id) : false;
    const item = document.createElement("li");
    const row = document.createElement("article");
    row.className = `track${track.id === activeId ? " active" : ""}`;
    row.innerHTML = `
      <button class="track-play" type="button">
        <div class="track-main">
          <span class="track-title"></span>
          <span class="badge">${track.type}</span>
        </div>
        <div class="track-meta">
          <span class="track-folder"></span>
          <span>${formatSize(track.size)}</span>
        </div>
        <div class="tag-row"></div>
      </button>
      <div class="track-actions"></div>
    `;

    row.querySelector(".track-title").textContent = track.displayTitle;
    row.querySelector(".track-folder").textContent = track.folder || "music";
    renderTags(row.querySelector(".tag-row"), track.tags);
    row.querySelector(".track-play").addEventListener("click", () => playTrack(track, filtered));

    const actions = row.querySelector(".track-actions");
    if (selectedPlaylist) {
      const removeButton = document.createElement("button");
      removeButton.className = "ghost-button";
      removeButton.type = "button";
      removeButton.textContent = inPlaylist ? "목록에서 빼기" : "목록에 추가";
      removeButton.addEventListener("click", () => togglePlaylistTrack(selectedPlaylist, track.id));
      actions.append(removeButton);
    }

    item.append(row);
    trackList.append(item);
  });
}

function playTrack(track, nextQueue = visibleTracks()) {
  activeId = track.id;
  queue = nextQueue.map((item) => item.id);
  audio.src = track.url;
  audio.play();
  nowTitle.textContent = track.displayTitle;
  nowMeta.textContent = `${track.folder || "music"} · ${track.type} · ${formatSize(track.size)} · ${formatDate(track.updatedAt)}`;
  renderTags(nowTags, track.tags);
  render();
}

function playNext() {
  if (repeatOne && activeId) {
    audio.currentTime = 0;
    audio.play();
    return;
  }

  const currentIndex = queue.indexOf(activeId);
  const nextId = queue[currentIndex + 1];
  const nextTrack = tracks.find((track) => track.id === nextId);
  if (nextTrack) playTrack(nextTrack, tracks.filter((track) => queue.includes(track.id)));
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "요청을 처리하지 못했습니다.");
  }
  return response.json();
}

async function loadLibrary() {
  refreshButton.disabled = true;
  try {
    const data = await requestJson("/api/library", { cache: "no-store" });
    tracks = data.tracks;
    playlists = data.playlists;
    renderPlaylists();
    render();
  } catch (error) {
    nowTitle.textContent = "오류가 발생했습니다";
    nowMeta.textContent = error.message;
  } finally {
    refreshButton.disabled = false;
  }
}

async function createPlaylist(event) {
  event.preventDefault();
  const name = playlistNameInput.value.trim();
  if (!name) return;
  const data = await requestJson("/api/playlists", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  playlistNameInput.value = "";
  await loadLibrary();
  playlistSelect.value = data.playlist.id;
  render();
}

async function togglePlaylistTrack(playlist, trackId) {
  const hasTrack = playlist.trackIds.includes(trackId);
  const trackIds = hasTrack
    ? playlist.trackIds.filter((id) => id !== trackId)
    : [...playlist.trackIds, trackId];
  await requestJson(`/api/playlists/${encodeURIComponent(playlist.id)}`, {
    method: "PUT",
    body: JSON.stringify({ trackIds }),
  });
  await loadLibrary();
}

repeatButton.addEventListener("click", () => {
  repeatOne = !repeatOne;
  repeatButton.textContent = repeatOne ? "곡 반복 켜짐" : "곡 반복 끄기";
  repeatButton.setAttribute("aria-pressed", String(repeatOne));
});

playPlaylistButton.addEventListener("click", () => {
  const list = playableTracks();
  if (list.length) playTrack(list[0], list);
});

audio.addEventListener("ended", playNext);
searchInput.addEventListener("input", render);
playlistSelect.addEventListener("change", render);
playlistForm.addEventListener("submit", createPlaylist);
refreshButton.addEventListener("click", loadLibrary);
loadLibrary();
