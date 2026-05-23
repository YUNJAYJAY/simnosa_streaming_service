const audio = document.querySelector("#audio");
const trackList = document.querySelector("#trackList");
const emptyState = document.querySelector("#emptyState");
const nowTitle = document.querySelector("#nowTitle");
const nowMeta = document.querySelector("#nowMeta");
const trackCount = document.querySelector("#trackCount");
const searchInput = document.querySelector("#searchInput");
const refreshButton = document.querySelector("#refreshButton");

let tracks = [];
let activeId = "";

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

function render() {
  const keyword = searchInput.value.trim().toLowerCase();
  const filtered = tracks.filter((track) => {
    return `${track.title} ${track.folder} ${track.type}`.toLowerCase().includes(keyword);
  });

  trackCount.textContent = `${filtered.length} track${filtered.length === 1 ? "" : "s"}`;
  emptyState.classList.toggle("hidden", tracks.length > 0);
  trackList.innerHTML = "";

  filtered.forEach((track) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.className = `track${track.id === activeId ? " active" : ""}`;
    button.type = "button";
    button.innerHTML = `
      <div class="track-main">
        <span class="track-title"></span>
        <span class="badge">${track.type}</span>
      </div>
      <div class="track-meta">
        <span class="track-folder"></span>
        <span>${formatSize(track.size)}</span>
      </div>
    `;

    button.querySelector(".track-title").textContent = track.title;
    button.querySelector(".track-folder").textContent = track.folder || "music";
    button.addEventListener("click", () => playTrack(track));
    item.append(button);
    trackList.append(item);
  });
}

function playTrack(track) {
  activeId = track.id;
  audio.src = track.url;
  audio.play();
  nowTitle.textContent = track.title;
  nowMeta.textContent = `${track.folder || "music"} · ${track.type} · ${formatSize(track.size)} · ${formatDate(track.updatedAt)}`;
  render();
}

async function loadTracks() {
  refreshButton.disabled = true;
  try {
    const response = await fetch("/api/tracks", { cache: "no-store" });
    if (!response.ok) throw new Error("목록을 불러오지 못했습니다.");
    const data = await response.json();
    tracks = data.tracks;
    if (activeId && !tracks.some((track) => track.id === activeId)) {
      activeId = "";
      audio.removeAttribute("src");
      nowTitle.textContent = "곡을 선택하세요";
      nowMeta.textContent = "선택했던 파일이 폴더에서 사라졌습니다.";
    }
    render();
  } catch (error) {
    nowTitle.textContent = "오류가 발생했습니다";
    nowMeta.textContent = error.message;
  } finally {
    refreshButton.disabled = false;
  }
}

searchInput.addEventListener("input", render);
refreshButton.addEventListener("click", loadTracks);
loadTracks();
